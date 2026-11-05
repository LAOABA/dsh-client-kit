/**
 * dsh-client-kit
 *
 * DSH 桌面端客户端工具箱。当前核心能力是 Cookie 维护：
 * 桌面端每次启动都会监听一个新的随机端口，并写入一个按
 * `127.0.0.1:<端口>` 命名的 `dsh-auth-*` Cookie。旧端口的 Cookie
 * 不会被删除；累计到一定数量后，浏览器发出的 Cookie 请求头会超过
 * Node 默认的 16 KB，Host 直接返回 431，桌面端报
 * “desktop welcome: Web authentication failed”。
 *
 * 这个插件在 Host 进程启动时做两件事：
 *   1. 把本机 HTTP 服务的 maxHeaderSize 提高到 1 MB，保证即使
 *      Cookie 已经很多，欢迎页请求也能被正常处理；
 *   2. 在“正在写入新 dsh-auth-* Cookie”的响应里，为请求携带的
 *      其它 dsh-auth-* Cookie 追加过期 Set-Cookie，让浏览器真正删掉
 *      旧端口的 Cookie，避免继续累积。
 *
 * 只处理 dsh-auth-* 这一种 Cookie，不触碰其他站点或账号的 Cookie；
 * 任何异常都只写日志，不影响启动。
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import http from 'node:http'

export const name = 'client-kit'
export const inject = ['webServer']

const COOKIE_PREFIX = 'dsh-auth-'
const MAX_HEADER_SIZE = 1024 * 1024
const MAX_EXPIRY_PER_RESPONSE = 200
const MAX_LOGGED_NAMES = 3

function dshHome() {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

function logPath() {
  return join(dshHome(), 'logs', 'client-kit.log')
}

function settingsPath() {
  return join(dshHome(), 'client-kit', 'settings.json')
}

/** 1.x 版本使用 cookie-guard 目录；首次启动时把旧设置迁移过来。 */
function legacySettingsPath() {
  return join(dshHome(), 'cookie-guard', 'settings.json')
}

const ENTRY_KEYS = ['pluginsTab', 'sidebarEntry']

/**
 * 规范化设置：自动清理默认开启；标签页入口默认开启；侧栏入口默认关闭。
 * 两个入口不能同时关闭，否则插件页里就没有可以操作的地方了。
 */
function normalizeSettings(raw) {
  const autoClean = !(raw && raw.autoClean === false)
  let pluginsTab = !(raw && raw.pluginsTab === false)
  let sidebarEntry = Boolean(raw && raw.sidebarEntry === true)
  if (!pluginsTab && !sidebarEntry) pluginsTab = true
  return { autoClean, pluginsTab, sidebarEntry }
}

/** 旧目录存在而新目录还没有设置时，复制一份规范化后的设置。 */
function migrateLegacySettings() {
  try {
    if (existsSync(settingsPath()) || !existsSync(legacySettingsPath())) return
    const legacy = JSON.parse(readFileSync(legacySettingsPath(), 'utf8'))
    if (saveSettings(normalizeSettings(legacy))) log('settings migrated from cookie-guard')
  } catch (error) {
    log(`settings migration failed: ${error && error.message}`)
  }
}

/** 文件缺失或损坏时按默认值处理。 */
function loadSettings() {
  migrateLegacySettings()
  try {
    return normalizeSettings(JSON.parse(readFileSync(settingsPath(), 'utf8')))
  } catch {
    return normalizeSettings(null)
  }
}

function saveSettings(settings) {
  const file = settingsPath()
  // 先写同目录临时文件再原子替换，避免进程在写一半时退出留下损坏的 JSON。
  const temp = `${file}.${process.pid}.tmp`
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
    renameSync(temp, file)
    return true
  } catch (error) {
    try {
      unlinkSync(temp)
    } catch {
      // 临时文件可能尚未创建，忽略清理失败
    }
    log(`saving settings failed: ${error && error.message}`)
    return false
  }
}

function log(message) {
  try {
    mkdirSync(dirname(logPath()), { recursive: true })
    appendFileSync(logPath(), `[${new Date().toISOString()}] ${message}\n`)
  } catch {
    // 日志失败不影响启动
  }
}

function asList(value) {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value.flatMap(asList) : [value]
}

/** 从 writeHead 的 headers 参数里取出所有 Set-Cookie 值（对象或扁平数组）。 */
function setCookieValues(headers) {
  if (headers === undefined || headers === null || typeof headers !== 'object') return []
  const values = []
  if (Array.isArray(headers)) {
    // Node 的数组形式是 [key, value, key, value]，不是二元组列表。
    for (let index = 0; index + 1 < headers.length; index += 2) {
      if (String(headers[index]).toLowerCase() !== 'set-cookie') continue
      values.push(...asList(headers[index + 1]))
    }
    return values
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'set-cookie') values.push(...asList(value))
  }
  return values
}

/**
 * 保持调用方原来的 headers 形式，把过期 Cookie 追加进去。
 *
 * writeHead 的 headers 参数可能没有 set-cookie，而响应对象上已经通过
 * `res.setHeader('set-cookie', ...)` 设置了认证 Cookie（某些包装层会这样
 * 做）。此时必须把已有的 set-cookie 一起写回，否则只用过期 Cookie 覆盖，
 * 会把欢迎页 303 的认证 Cookie 弄丢，启动时报
 * “desktop welcome: Web authentication failed”。
 */
function appendSetCookies(headers, values, stored) {
  const incoming = setCookieValues(headers)
  const base = incoming.length > 0 ? incoming : asList(stored)
  const merged = [...base, ...values]
  if (Array.isArray(headers)) {
    // 扁平数组里再追加一对，最后一次 setHeader 会用完整列表覆盖旧值。
    return [...headers, 'set-cookie', merged]
  }
  if (headers !== null && typeof headers === 'object') {
    const result = {}
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() !== 'set-cookie') result[key] = value
    }
    result['set-cookie'] = merged
    return result
  }
  return { 'set-cookie': merged }
}

/** 从 Set-Cookie 头里取出正在写入的 dsh-auth-* 名字。 */
function mintedNames(value) {
  const names = new Set()
  for (const item of asList(value)) {
    const text = String(item)
    const at = text.indexOf('=')
    if (at <= 0) continue
    const name = text.slice(0, at).trim()
    if (name.startsWith(COOKIE_PREFIX)) names.add(name)
  }
  return names
}

/** 请求携带的、需要删除的旧 Cookie 名（排除本次正在写入的名字）。 */
function staleNames(req, minted) {
  const raw = req && req.headers ? req.headers.cookie : undefined
  if (typeof raw !== 'string' || !raw.includes(COOKIE_PREFIX)) return []

  const current = authCookieName(requestAuthority(req))
  const names = new Set()
  for (const segment of raw.split(';')) {
    const at = segment.indexOf('=')
    const name = (at === -1 ? segment : segment.slice(0, at)).trim()
    if (!name.startsWith(COOKIE_PREFIX) || name === current || minted.has(name)) continue
    names.add(name)
    if (names.size >= MAX_EXPIRY_PER_RESPONSE) break
  }
  return [...names]
}

function expiryCookie(name, secure = false) {
  return `${name}=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
}

const ROUTE_PREFIX = '/dsh-client-kit'
const REQUEST_HEADER = 'x-dsh-client-kit'
const SELF_ENTRY_ID = 'dsh-client-kit'

/**
 * HMR 会换掉本插件的模块：旧模块作用域里的 writeHead 包装仍然挂在
 * http.ServerResponse 上，所以「是否已经装过守卫」和「自动清理开关」
 * 必须放在 globalThis 上，让新旧两份模块共用同一份状态，避免重复包装
 * 或开关失效。
 */
const RUNTIME_KEY = Symbol.for('dsh-client-kit.runtime')
function runtime() {
  let value = globalThis[RUNTIME_KEY]
  if (value === undefined || value === null || typeof value !== 'object') {
    value = { settings: normalizeSettings(null), guard: null }
    globalThis[RUNTIME_KEY] = value
  }
  return value
}

let activeServer = null

function requestAuthority(req) {
  const host = req && req.headers ? req.headers.host : undefined
  if (typeof host !== 'string' || host.length === 0) return ''
  try {
    return new URL(`http://${host}`).host
  } catch {
    return host
  }
}

function authCookieName(authority) {
  return COOKIE_PREFIX + createHash('sha256').update(authority).digest('base64url')
}

function authCookieNames(req) {
  const raw = req && req.headers ? req.headers.cookie : undefined
  if (typeof raw !== 'string' || raw.length === 0) return []
  const names = []
  const seen = new Set()
  for (const segment of raw.split(';')) {
    const at = segment.indexOf('=')
    const name = (at === -1 ? segment : segment.slice(0, at)).trim()
    if (!name.startsWith(COOKIE_PREFIX) || seen.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

function cookieState(req) {
  const raw = req && req.headers ? req.headers.cookie : undefined
  const names = authCookieNames(req)
  const authority = requestAuthority(req)
  const current = authority === '' ? '' : authCookieName(authority)
  let stale = 0
  for (const name of names) if (name !== current) stale += 1
  return {
    host: authority,
    total: names.length,
    stale,
    currentCookie: current !== '' && names.includes(current),
    headerBytes: typeof raw === 'string' ? Buffer.byteLength(raw) : 0,
    maxHeaderSize: activeServer && typeof activeServer.maxHeaderSize === 'number' ? activeServer.maxHeaderSize : null,
  }
}

function isLoopbackHostname(hostname) {
  const value = hostname.toLowerCase()
  if (value === 'localhost' || value === '[::1]' || value === '::1') return true
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value)
}

/** Windows 上 127.0.0.1 常以 IPv4-mapped IPv6（::ffff:127.0.0.1）出现。 */
function isLoopbackAddress(address) {
  if (typeof address !== 'string' || address.length === 0) return false
  const value = address.toLowerCase()
  if (value === '::1' || value === '0:0:0:0:0:0:0:1') return true
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value.replace(/^::ffff:/, ''))
}

function isTrustedRequest(req) {
  const host = req && req.headers ? req.headers.host : undefined
  if (typeof host !== 'string' || host.length === 0) return false
  let hostUrl
  try {
    hostUrl = new URL(`http://${host}`)
  } catch {
    return false
  }
  // 插件路由绕过应用鉴权，因此只信任本机回环访问：Host 和 TCP 对端
  // 都必须是回环地址，避免 DSH 绑定到 0.0.0.0 时被局域网直接调用。
  if (!isLoopbackHostname(hostUrl.hostname)) return false
  const socket = req.socket || req.connection
  if (!socket || !isLoopbackAddress(socket.remoteAddress)) return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  if (typeof origin === 'string') {
    if (origin === 'null') return false
    try {
      if (new URL(origin).host !== hostUrl.host) return false
    } catch {
      return false
    }
  }
  return true
}

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

/** 读取 JSON 请求体；只接受很小的设置载荷。 */
function readJsonBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text === '') {
        resolve({})
        return
      }
      try {
        const value = JSON.parse(text)
        resolve(value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {})
      } catch {
        reject(new Error('invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}


/** HMR 服务由 HMR 插件提供；未启用时返回 null，按钮会退回「重启」。 */
function hmrOf(ctx) {
  try {
    const hmr = typeof ctx?.get === 'function' ? ctx.get('hmr') : undefined
    if (hmr === null || typeof hmr !== 'object') return null
    if (typeof hmr.reconcileProfile !== 'function' || typeof hmr.runExclusive !== 'function') return null
    return hmr
  } catch {
    return null
  }
}

/** 当前正在运行的 Loader 条目；排除本插件，因为热重载本来就会替换自己。 */
function activeEntryIds(ctx) {
  try {
    const loader = typeof ctx?.get === 'function' ? ctx.get('loader') : undefined
    if (!loader || typeof loader.entries !== 'function') return []
    const ids = []
    // Cordis FiberState: 2 = ACTIVE。热重载只需要当前真正在运行的条目。
    const activeState = 2
    for (const entry of loader.entries()) {
      if (entry?.fiber?.state !== activeState) continue
      const id = entry?.options?.id
      if (typeof id === 'string' && id !== '' && id !== SELF_ENTRY_ID) ids.push(id)
    }
    return ids
  } catch {
    return []
  }
}

async function hotReload(ctx) {
  const hmr = hmrOf(ctx)
  if (hmr === null) throw new Error('HMR 未启用，无法热替换插件代码，请改用重启')
  const required = activeEntryIds(ctx)
  const result = await hmr.runExclusive(async () => hmr.reconcileProfile(required))
  return { required, result }
}

/**
 * 生成重启 helper 的 VBScript 内容。
 * 独立成纯函数，便于测试直接检查引号处理，不必真的杀进程。
 */
export function buildRestartScript({ helperLog, exe, image }) {
  const q = (value) => `"${String(value).replace(/"/g, '""')}"`
  return [
    'Option Explicit',
    'Dim sh, fso, logPath, exePath, imageName',
    'Set sh = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    `logPath = ${q(helperLog)}`,
    `exePath = ${q(exe)}`,
    `imageName = ${q(image)}`,
    'Sub Log(message)',
    '  On Error Resume Next',
    '  Dim file',
    '  Set file = fso.OpenTextFile(logPath, 8, True)',
    '  file.WriteLine Now & " " & message',
    '  file.Close',
    'End Sub',
    'Log "helper start"',
    // 0 = 隐藏窗口，True = 等待 taskkill 完成。
    'sh.Run "taskkill /IM """ & imageName & """ /F", 0, True',
    'Log "taskkill returned"',
    'WScript.Sleep 1200',
    // VBScript 的 Run 用命令行方式启动进程：路径含空格时必须再包一层引号，
    // 否则 "Program Files" 这类路径会被 CreateProcess 截断并报 0x80070002。
    'sh.Run """" & exePath & """", 1, False',
    'Log "start issued"',
    '',
  ]
}

function restartApp() {
  if (process.platform !== 'win32') throw new Error('当前系统不支持自动重启，请手动重启客户端')
  // Host 进程是 Electron 的 Node 模式子进程，import('electron') 里没有 app，
  // 直接 spawn(process.execPath, process.argv.slice(1)) 也只会再起一个 Host。
  // 这里写一个独立的 VBScript：WScript 本身没有控制台窗口，因此重启过程中
  // 不会弹出黑色终端；等响应发完，杀掉整个应用进程，再用原 exe 重新启动。
  const exe = process.execPath
  const image = basename(exe)
  const dir = join(dshHome(), 'client-kit', 'restart')
  mkdirSync(dir, { recursive: true })
  const script = join(dir, `restart-${process.pid}.vbs`)
  const helperLog = join(dir, 'restart-events.log')
  const lines = buildRestartScript({ helperLog, exe, image })
  // 每次重启都会生成新脚本，顺手清掉旧的，避免长期累积。
  // 正在被 wscript 读取的脚本会因文件占用而删除失败，忽略即可。
  try {
    for (const entry of readdirSync(dir)) {
      if (!/^restart-\d+\.vbs$/i.test(entry)) continue
      try {
        unlinkSync(join(dir, entry))
      } catch {}
    }
  } catch {}
  // 使用 UTF-16LE + BOM：WSH 能正确识别，用户名或安装路径含中文时也不会被写成问号。
  writeFileSync(script, `\uFEFF${lines.join('\r\n')}`, 'utf16le')
  const env = { ...process.env }
  // Host 带着 ELECTRON_RUN_AS_NODE=1 运行；继承这个变量会让重开的 exe
  // 以纯 Node 模式启动并立刻退出（没有窗口）。
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_NO_ATTACH_CONSOLE
  const child = spawn('wscript.exe', [script], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env,
  })
  child.on('error', (error) => log(`restart helper failed: ${error && error.message}`))
  child.unref()
  log(`restart helper scheduled: ${script} (exe ${exe})`)
}

function registerRoutes(webServer, ctx) {
  const disposers = []
  const register = (path, handler) => {
    try {
      const dispose = webServer.register({ kind: 'exact', path, handler })
      if (typeof dispose === 'function') disposers.push(dispose)
    } catch (error) {
      log(`route ${path} registration failed: ${error && error.message}`)
    }
  }

  register(`${ROUTE_PREFIX}/status`, async (req, res) => {
    if (!isTrustedRequest(req)) {
      sendJson(res, 403, { ok: false, error: 'forbidden' })
      return
    }
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'method not allowed' })
      return
    }
    sendJson(res, 200, {
      ok: true,
      ...cookieState(req),
      autoClean: runtime().settings.autoClean,
      pluginsTab: runtime().settings.pluginsTab,
      sidebarEntry: runtime().settings.sidebarEntry,
      hotReload: hmrOf(ctx) !== null,
    })
  })

  register(`${ROUTE_PREFIX}/settings`, async (req, res) => {
    if (!isTrustedRequest(req)) {
      sendJson(res, 403, { ok: false, error: 'forbidden' })
      return
    }
    if (req.method === 'GET') {
      const { autoClean, pluginsTab, sidebarEntry } = runtime().settings
      sendJson(res, 200, { ok: true, autoClean, pluginsTab, sidebarEntry })
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method not allowed' })
      return
    }
    if (req.headers[REQUEST_HEADER] !== '1') {
      sendJson(res, 400, { ok: false, error: 'missing request header' })
      return
    }

    let payload = {}
    try {
      const type = String(req.headers['content-type'] || '')
      if (type.includes('application/json')) payload = await readJsonBody(req)
    } catch (error) {
      sendJson(res, 400, { ok: false, error: error && error.message ? error.message : 'invalid request body' })
      return
    }

    // 兼容旧版客户端：autoClean 可以直接放在查询串里。
    try {
      const params = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`).searchParams
      for (const key of ['autoClean', ...ENTRY_KEYS]) {
        const value = params.get(key)
        if (value === '0' || value === '1') payload[key] = value === '1'
      }
    } catch {
      // 查询串解析失败时只使用 JSON 载荷
    }

    const next = { ...runtime().settings }
    let changed = false
    for (const key of ['autoClean', ...ENTRY_KEYS]) {
      if (typeof payload[key] !== 'boolean') continue
      if (next[key] !== payload[key]) changed = true
      next[key] = payload[key]
    }
    if (!changed) {
      sendJson(res, 400, { ok: false, error: 'no known setting provided' })
      return
    }
    if (!next.pluginsTab && !next.sidebarEntry) {
      sendJson(res, 400, { ok: false, error: '标签页入口和侧栏入口至少保留一个' })
      return
    }
    if (!saveSettings(next)) {
      sendJson(res, 500, { ok: false, error: 'saving settings failed' })
      return
    }
    runtime().settings = next
    log(`settings saved: autoClean=${next.autoClean} pluginsTab=${next.pluginsTab} sidebarEntry=${next.sidebarEntry}`)
    sendJson(res, 200, {
      ok: true,
      autoClean: next.autoClean,
      pluginsTab: next.pluginsTab,
      sidebarEntry: next.sidebarEntry,
    })
  })

  register(`${ROUTE_PREFIX}/reload`, async (req, res) => {
    if (!isTrustedRequest(req)) {
      sendJson(res, 403, { ok: false, error: 'forbidden' })
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method not allowed' })
      return
    }
    if (req.headers[REQUEST_HEADER] !== '1') {
      sendJson(res, 400, { ok: false, error: 'missing request header' })
      return
    }
    try {
      const { required, result } = await hotReload(ctx)
      const warnings = Array.isArray(result?.warnings) ? result.warnings.length : 0
      const pending = Array.isArray(result?.pending) ? result.pending.length : 0
      const restartReason = result?.restartReason ?? null
      log(`hot reload completed: entries=${required.length} warnings=${warnings} pending=${pending}${restartReason === null ? '' : ` restart=${restartReason}`}`)
      sendJson(res, 200, { ok: true, entries: required.length, warnings, pending, restartReason })
    } catch (error) {
      const message = error && error.message ? error.message : 'hot reload failed'
      log(`hot reload failed: ${message}`)
      sendJson(res, 500, { ok: false, error: message })
    }
  })

  register(`${ROUTE_PREFIX}/clean`, async (req, res) => {
    if (!isTrustedRequest(req)) {
      sendJson(res, 403, { ok: false, error: 'forbidden' })
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method not allowed' })
      return
    }
    if (req.headers[REQUEST_HEADER] !== '1') {
      sendJson(res, 400, { ok: false, error: 'missing request header' })
      return
    }
    const state = cookieState(req)
    const names = authCookieNames(req)
    const current = state.host === '' ? '' : authCookieName(state.host)
    const stale = names.filter((name) => name !== current)
    const expiring = stale.slice(0, MAX_EXPIRY_PER_RESPONSE)
    const secure = Boolean(req.socket && req.socket.encrypted)
    for (const name of expiring) {
      res.appendHeader('set-cookie', expiryCookie(name, secure))
    }
    log(`manual cleanup expired ${expiring.length} stale cookie(s) on ${state.host}`)
    sendJson(res, 200, {
      ok: true,
      cleaned: expiring.length,
      remaining: Math.max(0, names.length - expiring.length),
      host: state.host,
    })
  })

  register(`${ROUTE_PREFIX}/restart`, async (req, res) => {
    if (!isTrustedRequest(req)) {
      sendJson(res, 403, { ok: false, error: 'forbidden' })
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method not allowed' })
      return
    }
    if (req.headers[REQUEST_HEADER] !== '1') {
      sendJson(res, 400, { ok: false, error: 'missing request header' })
      return
    }
    try {
      restartApp()
    } catch (error) {
      log(`restart scheduling failed: ${error && error.message}`)
      sendJson(res, 500, { ok: false, error: error && error.message ? error.message : 'restart failed' })
      return
    }
    sendJson(res, 200, { ok: true })
  })

  return () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // A route already torn down needs no second teardown.
      }
    }
  }
}

/**
 * 给所有响应的 writeHead 加一层包装：
 * 只有在响应正在写入新的 dsh-auth-* Cookie 时，才把请求里携带的其它
 * dsh-auth-* Cookie 追加上过期 Set-Cookie。这样无需访问 Electron 的
 * Cookie 存储，也能让网络栈真正删除旧 Cookie。
 */
function installWriteHeadGuard(owner) {
  const state = runtime()
  if (state.guard && typeof state.guard.wrapper === 'function') {
    // HMR 后新模块接管旧守卫，避免旧模块的清理逻辑把仍在使用的守卫还原掉。
    state.guard.owner = owner
    return
  }

  const original = http.ServerResponse.prototype.writeHead
  const wrapper = function clientKitWriteHead(statusCode, statusMessage, headers) {
    let message
    let incoming
    if (typeof statusMessage === 'string') {
      message = statusMessage
      incoming = headers
    } else {
      incoming = statusMessage
    }

    try {
      const secure = Boolean(this.req && this.req.socket && this.req.socket.encrypted)
      const stored = this.getHeader('set-cookie')
      const minted = mintedNames([...setCookieValues(incoming), ...asList(stored)])

      if (minted.size > 0 && runtime().settings.autoClean) {
        const stale = staleNames(this.req, minted)
        if (stale.length > 0) {
          incoming = appendSetCookies(incoming, stale.map((name) => expiryCookie(name, secure)), stored)

          const shown = stale.slice(0, MAX_LOGGED_NAMES).join(', ')
          log(`expiring ${stale.length} stale cookie(s) on ${String(this.req && this.req.headers && this.req.headers.host)}: ${shown}${stale.length > MAX_LOGGED_NAMES ? ' ...' : ''}`)
        }
      }
    } catch (error) {
      log(`writeHead guard failed: ${error && error.message}`)
    }

    return message === undefined
      ? original.call(this, statusCode, incoming)
      : original.call(this, statusCode, message, incoming)
  }

  http.ServerResponse.prototype.writeHead = wrapper
  state.guard = { original, wrapper, owner }
}

export function apply(ctx) {
  try {
    runtime().settings = loadSettings()
    log(`automatic cleanup ${runtime().settings.autoClean ? 'enabled' : 'disabled'} (pluginsTab=${runtime().settings.pluginsTab} sidebarEntry=${runtime().settings.sidebarEntry})${hmrOf(ctx) === null ? ' (HMR unavailable)' : ''}`)
    const guardOwner = {}
    installWriteHeadGuard(guardOwner)
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        const state = runtime()
        // 只有当前模块仍是守卫的主人时才还原；HMR 后应由新模块继续持有。
        if (!state.guard || state.guard.owner !== guardOwner) return
        if (http.ServerResponse.prototype.writeHead === state.guard.wrapper) {
          http.ServerResponse.prototype.writeHead = state.guard.original
        }
        state.guard = null
      }, 'client-kit: writeHead guard')
    }

    ctx.inject(['webServer'], (webCtx) => {
      const webServer = webCtx.webServer
      try {
        const server = webServer && webServer.server
        if (!server) {
          log('webServer.server is not available; header limit not raised')
        } else {
          const previous = server.maxHeaderSize
          server.maxHeaderSize = MAX_HEADER_SIZE
          activeServer = server
          log(`maxHeaderSize ${String(previous)} -> ${String(server.maxHeaderSize)}`)
        }
      } catch (error) {
        log(`raising header limit failed: ${error && error.message}`)
      }

      if (!webServer || typeof webServer.register !== 'function') {
        log('webServer.register is not available; action routes not registered')
        return
      }
      const disposeRoutes = registerRoutes(webServer, ctx)
      webCtx.effect(() => () => {
        activeServer = null
        disposeRoutes()
      }, 'client-kit: action routes')
    })
  } catch (error) {
    log(`plugin init failed: ${error && error.message}`)
  }
}

