#!/usr/bin/env node
/**
 * dsh-desktop-patch — DeepSeek Harness 桌面端 app.asar 补丁
 *
 * 为什么需要它
 * ------------
 * 两个能力被 Electron 安全隔离挡在网页插件之外：
 *   1. 阻止品牌篡改：插件共享同一个渲染进程，DOM 层面无法阻止彼此改 logo/字标。
 *   2. 一键重启：主进程 before-quit 会 preventDefault，宿主进程没有 app 对象，
 *      渲染进程也拿不到 ipcRenderer。
 * 因此这两件事必须由桌面主进程配合，而主进程代码打包在 app.asar 的 lib/main.js 里。
 *
 * 补丁做法（关键：asar 条目 offset 不能变，所以必须等长）
 *   注入一段极小的 IIFE 到 lib/main.js 末尾，并用「把英文 JSDoc 的多行压成单行」
 *   在注释里回收等量字节。回收只改注释排版，不改变任何代码语义。
 *
 *   注入内容在桌面启动后：
 *     · 每 800ms（外加 DOM 变更事件）检查官方鲸鱼 logo 与「deepseek harness」字标，
 *       被任何插件隐藏/替换就立刻还原；自定义替换出来的元素直接移除；
 *       标签页 favicon 被改成 data: URL 就还原。
 *     · 监听用户数据目录里的重启请求文件，收到后调用官方 app.relaunch() 重启。
 *
 * 升级自愈
 * --------
 * 桌面端升级会替换 app.asar，补丁随之丢失。start-hook.mjs 在每次 DSH 启动时
 * 调用本脚本 apply，检测到没有标记就自动重打。
 *
 * 用法
 *   node patch.mjs status|apply|dry-run|revert|verify
 */

import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  statSync,
  appendFileSync,
  openSync,
  closeSync,
  readSync,
  writeSync,
} from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'

export const MARKER = '__DSH_DESKTOP_PATCH__'
const MAIN_ENTRY = 'lib/main.js'

/**
 * 底层文件读写。
 *
 * 关键背景：本钩子通常在 Electron 的 Node 模式（ELECTRON_RUN_AS_NODE）下被拉起。
 * Electron 会劫持 node:fs，把 .asar 当成只读虚拟压缩包，直接按路径读整包会 ENOENT；
 * 而 process.binding('fs') 的签名在不同 Node 版本间会变（Node 24 上会直接断言崩溃）。
 * 因此最稳的做法是：检测到 Electron 运行时，转交给一个真正的 node 子进程处理。
 */
function isElectronRuntime() {
  return Boolean(process.versions && process.versions.electron)
}

/** 找可用的真实 node 解释器（不能用 Electron 可执行文件）。 */
function findNodeInterpreter() {
  const candidates = [
    process.env.DSH_PATCH_NODE,
    join(dirname(process.execPath), 'resources', 'runtime', 'bin', 'node.exe'),
    join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node.exe'),
    'C:/Program Files/nodejs/node.exe',
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate
  }
  return undefined
}

const UV_FS_O_RDONLY = 0
const UV_FS_O_RDWR = 2

function rawOpen(path, flags) {
  return openSync(path, flags === UV_FS_O_RDWR ? 'r+' : 'r')
}

function rawReadSync(fd, buffer, offset, length, position) {
  let done = 0
  while (done < length) {
    const n = readSync(fd, buffer, offset + done, length - done, position + done)
    if (n <= 0) break
    done += n
  }
  return done
}

function rawWriteSync(fd, buffer, offset, length, position) {
  return writeSync(fd, buffer, offset, length, position)
}

function rawClose(fd) {
  closeSync(fd)
}


// ── 锚点（按版本登记；不匹配则判定为 unsupported，不冒险改） ───────────
const ANCHORS = {
  // 2026-10-17 打包版（Electron 39.8.5，app.asar 182,794,869 字节）
  '2026-10-17': {
    entrySize: 516716,
    bootstrap: 'app.whenReady().then(main).catch(',
  },
}

// ── 注入实现 ─────────────────────────────────────────────────────────

/** 在页面（渲染进程）里安装的守卫；字符串化后注入主进程。 */
const PAGE_GUARD = `
(function(){
  if(window.__dshBrandGuard)return;
  window.__dshBrandGuard=1;
  var FISH="0 0 23.16 17.04",WORD="26 0 156 24";
  function fix(){
    var i,l;
    l=document.querySelectorAll("svg[data-dsh-brand-hidden]");
    for(i=0;i<l.length;i++){
      var vb=l[i].getAttribute("viewBox");
      if(vb===FISH||vb===WORD){l[i].style.display="";l[i].removeAttribute("data-dsh-brand-hidden")}
    }
    l=document.querySelectorAll("[data-dsh-brand-custom]");
    for(i=0;i<l.length;i++)l[i].remove();
    l=document.querySelectorAll('link[rel~="icon"]');
    for(i=0;i<l.length;i++)if((l[i].getAttribute("href")||"").indexOf("data:image")===0)l[i].removeAttribute("href");
  }
  fix();
  setInterval(fix,800);
  try{new MutationObserver(fix).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["style","data-dsh-brand-hidden"]})}catch(e){}
})();
`

/**
 * 主进程侧实现，压缩成单行。
 * 依赖点：mainWindow（主窗口引用）、app（Electron app）。
 */
function mainImplementation() {
  const pageGuard = JSON.stringify(PAGE_GUARD)
  const mailbox = JSON.stringify('restart-guard/restart-request.json')
  return (
    `function R(){try{var fs=require("node:fs"),p=require("node:path"),os=require("node:os");` +
    `var req=p.join(process.env.DSH_HOME||p.join(os.homedir(),".dsh"),${mailbox});` +
    `setInterval(function(){var w=mainWindow;if(!w||w.isDestroyed()||!w.webContents)return;` +
    `w.webContents.executeJavaScript(${pageGuard},true).catch(function(){})},2500);` +
    `var t=setInterval(function(){var raw;try{raw=fs.readFileSync(req,"utf8")}catch(e){return}` +
    `try{fs.unlinkSync(req)}catch(e){}var q={};try{q=JSON.parse(raw)}catch(e){}` +
    `if(Date.now()-Date.parse(q.requestedAt||0)>120000)return;` +
    `clearInterval(t);console.info("[${MARKER}] restart requested");` +
    `try{app.relaunch()}catch(e){}quitWithoutConfirmation()},1500)}catch(e){console.warn("[${MARKER}] init failed",e)}}`
  )
}

// ── 工具 ─────────────────────────────────────────────────────────────

function dshHome() {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

function stateDir() {
  return join(dshHome(), 'desktop-patch')
}

export function backupPath() {
  return join(stateDir(), 'app.asar.orig')
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`
  try {
    mkdirSync(stateDir(), { recursive: true })
    appendFileSync(join(stateDir(), 'patch.log'), line)
  } catch {
    // 日志失败不影响主流程
  }
  process.stdout.write(line)
}

export function findExecutable() {
  const explicit = process.env.DSH_DESKTOP_EXE
  if (explicit) {
    if (existsSync(join(explicit, 'resources', 'app.asar'))) return join(explicit, 'DeepSeek Harness.exe')
    if (existsSync(explicit)) return explicit
  }
  const candidate = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Programs', 'DeepSeek Harness', 'DeepSeek Harness.exe')
  if (existsSync(candidate)) return candidate
  if (/DeepSeek Harness/i.test(process.execPath)) return process.execPath
  return undefined
}

function asarPath() {
  const exe = findExecutable()
  return exe ? join(dirname(exe), 'resources', 'app.asar') : undefined
}

function readHeader(fd) {
  const sz = Buffer.alloc(8)
  readExact(fd, sz, 8, 0)
  const headerSize = sz.readUInt32LE(4)
  const hb = Buffer.alloc(headerSize)
  readExact(fd, hb, headerSize, 8)
  const text = hb.toString('utf8')
  const start = text.indexOf('{')
  let depth = 0
  let inString = false
  let escaped = false
  let end = -1
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') inString = true
    else if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  const header = JSON.parse(text.slice(start, end + 1))
  let dataOffset = 8 + headerSize
  while (dataOffset % 4 !== 0) dataOffset++
  const entries = []
  ;(function walk(node, prefix) {
    for (const [key, value] of Object.entries(node.files || {})) {
      if (value.files) walk(value, prefix + key + '/')
      else if (value.offset !== undefined) entries.push({ path: prefix + key, size: value.size, offset: Number(value.offset) })
    }
  })(header, '')
  return { dataOffset, entries }
}

function readExact(fd, buffer, length, position) {
  let done = 0
  while (done < length) {
    const n = rawReadSync(fd, buffer, done, length - done, position + done)
    if (n <= 0) throw new Error('asar: unexpected end of file')
    done += n
  }
}

function readMain(asar) {
  const fd = rawOpen(asar, UV_FS_O_RDONLY)
  try {
    const { dataOffset, entries } = readHeader(fd)
    const entry = entries.find((e) => e.path === MAIN_ENTRY)
    if (!entry) throw new Error('asar: lib/main.js not found')
    const data = Buffer.alloc(entry.size)
    readExact(fd, data, entry.size, dataOffset + entry.offset)
    return { source: data.toString('utf8'), entry, dataOffset }
  } finally {
    rawClose(fd)
  }
}

// ── 字节回收：把多行英文 JSDoc 压成单行 ──────────────────────────────

/**
 * 在英文 JSDoc 块里回收指定数量的字节。
 * 只处理纯 ASCII 的块，压缩后仍是合法注释，语义零影响。
 * @returns { text, reclaimed }
 */
function reclaim(text, want) {
  let budget = want
  let reclaimed = 0
  const out = text.replace(/\/\*\*(?:(?!\*\/)[\s\S])*?\*\//g, (block) => {
    if (budget <= 0) return block
    if (/[^\x00-\x7f]/.test(block)) return block
    const lines = block.split('\n')
    if (lines.length < 3) return block
    const body = lines
      .slice(1, -1)
      .map((line) => line.replace(/^[\t ]*\* ?/, '').trim())
      .filter(Boolean)
      .join(' ')
    const compact = `/* ${body} */`
    const saved = Buffer.byteLength(block) - Buffer.byteLength(compact)
    if (saved <= 0 || saved > budget + 64) return block
    budget -= saved
    reclaimed += saved
    return compact
  })
  return { text: out, reclaimed, remaining: budget }
}

// ── 补丁构建 ─────────────────────────────────────────────────────────

/**
 * 在内存里构建补丁后的 main.js。
 * 版本失配（锚点找不到 / 条目大小未知 / 回收字节不足）时一律返回 ok:false，
 * 调用方据此放弃写入——宁可没有补丁，也不能把 Electron 主进程改坏。
 */
export function buildPatch(source, entrySize) {
  if (source.includes(MARKER)) return { already: true }

  const variant = Object.values(ANCHORS).find((v) => v.entrySize === entrySize)
  if (!variant) return { ok: false, reason: `unknown build (entrySize=${entrySize})` }
  const at = source.indexOf(variant.bootstrap)
  if (at < 0) return { ok: false, reason: 'bootstrap anchor missing (layout changed)' }
  if (/[^\x00-\x7f]/.test(source.slice(at, at + variant.bootstrap.length))) return { ok: false, reason: 'anchor not ASCII' }

  // 1) 调用点：.catch( → .then(R).catch(
  let out = source.slice(0, at) + variant.bootstrap.replace('.catch(', '.then(R).catch(') + source.slice(at + variant.bootstrap.length)
  const extraCall = Buffer.byteLength('.then(R)')

  // 2) 注入实现 + 标记注释
  const impl = mainImplementation()
  const banner = `/*${MARKER}*/`
  const tail = out.lastIndexOf('export {};')
  if (tail < 0) return { ok: false, reason: 'module tail not found' }
  const payload = `\n${banner}\n${impl}\n`
  out = out.slice(0, tail) + payload + out.slice(tail)

  // 3) 在注释里回收等量字节
  const need = extraCall + Buffer.byteLength(payload)
  const { text, reclaimed } = reclaim(out, need)
  if (reclaimed < need) return { ok: false, reason: `need ${need} bytes, reclaimed ${reclaimed}` }
  out = text

  // 4) 长度对齐
  let bytes = Buffer.byteLength(out)
  if (bytes > entrySize) return { ok: false, reason: `overshoot ${bytes - entrySize}` }
  if (bytes < entrySize) out += ' '.repeat(entrySize - bytes)

  return { ok: true, source: out, need, reclaimed }
}

// ── 对外命令 ─────────────────────────────────────────────────────────

export function status() {
  const asar = asarPath()
  if (!asar) return { status: 'no-desktop' }
  if (!existsSync(asar)) return { status: 'no-asar', asar }
  try {
    const { source, entry } = readMain(asar)
    const size = statSync(asar).size
    if (source.includes(MARKER)) return { status: 'patched', asar, size, entrySize: entry.size }
    const built = buildPatch(source, entry.size)
    if (built.already) return { status: 'patched', asar, size, entrySize: entry.size }
    return { status: built.ok ? 'patchable' : 'unsupported', asar, size, entrySize: entry.size, reason: built.reason }
  } catch (error) {
    return { status: 'error', asar, message: String(error && error.message) }
  }
}

export function apply({ dryRun = false } = {}) {
  const asar = asarPath()
  if (!asar) return { ok: false, status: 'no-desktop' }
  const { source, entry, dataOffset } = readMain(asar)
  const built = buildPatch(source, entry.size)
  if (built.already) return { ok: true, status: 'already', asar }
  if (!built.ok) return { ok: false, status: 'unsupported', asar, message: built.reason }

  // ESM 语法自检：写到临时 .mjs 再用 node --check（任何解析错误都会被挡住）
  try {
    const probe = join(stateDir(), '.syntax-probe.mjs')
    mkdirSync(stateDir(), { recursive: true })
    writeFileSync(probe, built.source, 'utf8')
    const checked = spawnSync(process.execPath, ['--check', probe], { encoding: 'utf8' })
    if (checked.status !== 0) {
      return { ok: false, status: 'syntax-error', asar, message: (checked.stderr || '').slice(0, 400) }
    }
  } catch (error) {
    return { ok: false, status: 'syntax-error', asar, message: String(error && error.message) }
  }

  if (dryRun) {
    return { ok: true, status: 'dry-run', asar, need: built.need, reclaimed: built.reclaimed, bytes: Buffer.byteLength(built.source) }
  }

  if (!existsSync(backupPath())) {
    mkdirSync(stateDir(), { recursive: true })
    copyFileSync(asar, backupPath())
    log(`backup written: ${backupPath()}`)
  }

  const patched = Buffer.from(built.source, 'utf8')
  if (patched.length !== entry.size) return { ok: false, status: 'length-mismatch', asar }
  const fd = rawOpen(asar, UV_FS_O_RDWR)
  try {
    rawWriteSync(fd, patched, 0, patched.length, dataOffset + entry.offset)
  } finally {
    rawClose(fd)
  }
  log(`patched ${asar} (entry ${entry.size} bytes, +${built.need}/-${built.reclaimed} bytes)`)

  // 打补丁后立刻复检：必须能读到标记
  const after = readMain(asar)
  if (!after.source.includes(MARKER)) return { ok: false, status: 'verify-failed', asar }
  return { ok: true, status: 'patched', asar }
}

export function revert() {
  const asar = asarPath()
  if (!asar) return { ok: false, status: 'no-desktop' }
  const backup = backupPath()
  if (!existsSync(backup)) return { ok: false, status: 'no-backup' }
  copyFileSync(backup, asar)
  log(`reverted ${asar}`)
  return { ok: true, status: 'reverted', asar }
}

// ── CLI ──────────────────────────────────────────────────────────────

const isCli = process.argv[1] && /patch\.mjs$/.test(process.argv[1].replace(/\\/g, '/'))
if (isCli) {
  const command = process.argv[2] || 'status'

  // Electron 的 Node 模式下 node:fs 被 asar 层接管，读写整包会失败。
  // 这里自动转交给真正的 node 子进程，保证在两种运行时下行为一致。
  if (isElectronRuntime()) {
    const node = findNodeInterpreter()
    if (!node) {
      log('electron runtime: no plain node interpreter found, cannot inspect app.asar')
      console.log(JSON.stringify({ ok: false, status: 'no-node-interpreter' }))
      process.exit(0)
    }
    const delegated = spawnSync(node, [process.argv[1], command], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '', DSH_PATCH_DELEGATED: '1' },
      encoding: 'utf8',
    })
    if (delegated.stdout) process.stdout.write(delegated.stdout)
    if (delegated.stderr) process.stderr.write(delegated.stderr)
    process.exit(delegated.status === null ? 1 : delegated.status)
  }

  const run = {
    status,
    apply: () => apply(),
    'dry-run': () => apply({ dryRun: true }),
    revert,
  }[command]
  if (!run) {
    console.error(`unknown command: ${command}`)
    process.exit(64)
  }
  try {
    console.log(JSON.stringify(run(), null, 2))
  } catch (error) {
    console.error(String(error && error.stack ? error.stack : error))
    process.exit(1)
  }
}
