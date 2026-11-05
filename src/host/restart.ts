import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { restartSupport, type RestartMethod } from './capabilities'
import { errorMessage, log } from './log'
import { restartDir } from './paths'

export interface RestartFiles {
  helperLog: string
  exe: string
  image: string
}

export interface PosixRestartFiles extends RestartFiles {
  pid: number
  platform: 'darwin' | 'linux'
}

function vbsString(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

/** 生成 Windows 重启 helper（VBScript，启动时不闪黑框）。 */
export function buildWindowsRestartScript({ helperLog, exe, image }: RestartFiles): string[] {
  return [
    'Option Explicit',
    'Dim sh, fso, logPath, exePath, imageName',
    'Set sh = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    `logPath = ${vbsString(helperLog)}`,
    `exePath = ${vbsString(exe)}`,
    `imageName = ${vbsString(image)}`,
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

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** macOS 的 exe 在 Foo.app/Contents/MacOS/Foo，重启时应打开整个 .app。 */
export function macAppBundle(exe: string): string | null {
  const marker = '.app/Contents/MacOS/'
  const at = exe.lastIndexOf(marker)
  return at === -1 ? null : exe.slice(0, at + '.app'.length)
}

/** 生成 macOS / Linux 重启 helper（POSIX sh）。 */
export function buildPosixRestartScript({ helperLog, exe, pid, platform }: PosixRestartFiles): string[] {
  const launch = platform === 'darwin'
    ? `open -n ${shellQuote(macAppBundle(exe) ?? exe)} >/dev/null 2>&1 || true`
    : [
        'if command -v setsid >/dev/null 2>&1; then',
        `  setsid ${shellQuote(exe)} >/dev/null 2>&1 &`,
        'else',
        `  nohup ${shellQuote(exe)} >/dev/null 2>&1 &`,
        'fi',
      ].join('\n')
  return [
    '#!/bin/sh',
    `LOG=${shellQuote(helperLog)}`,
    `log() { printf '%s %s\\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$LOG"; }`,
    `log 'helper start (pid ${pid})'`,
    'sleep 1.2',
    `kill -TERM ${pid} 2>/dev/null || true`,
    'log "terminate sent"',
    'sleep 1.5',
    launch,
    'log "start issued"',
    '',
  ]
}

/** 每次重启都会生成新脚本，顺手清掉旧的，避免长期累积。 */
function pruneHelpers(dir: string): void {
  try {
    for (const entry of readdirSync(dir)) {
      if (!/^restart-.*\.(vbs|sh)$/i.test(entry)) continue
      try {
        unlinkSync(join(dir, entry))
      } catch {
        // 正在被 helper 读取的脚本会因占用而删除失败
      }
    }
  } catch {
    // 目录不存在或不可写时由后续写入报错
  }
}

function helperEnvironment(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  // Host 带着 ELECTRON_RUN_AS_NODE=1 运行；继承这个变量会让重开的 exe
  // 以纯 Node 模式启动并立刻退出（没有窗口）。
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_NO_ATTACH_CONSOLE
  return env
}

export interface RestartSchedule {
  method: RestartMethod
  script: string
}

/**
 * 退出并重新启动客户端。
 *
 * - Windows：写 UTF-16LE + BOM 的 VBScript，由 wscript 隐藏执行；
 * - macOS / Linux：写 POSIX sh 脚本，先结束父进程（桌面主进程），再重新拉起应用；
 * - Web 版（普通 Node 进程）：不支持自动重启，由调用方引导用户手动重启。
 */
export function restartApp(): RestartSchedule {
  const support = restartSupport()
  if (!support.supported) {
    throw new Error('当前环境不支持自动重启，请手动重启客户端或服务')
  }

  const exe = process.execPath
  const image = basename(exe)
  const dir = restartDir()
  mkdirSync(dir, { recursive: true })
  const helperLog = join(dir, 'restart-events.log')
  pruneHelpers(dir)

  if (support.method === 'vbs') {
    const script = join(dir, `restart-${process.pid}.vbs`)
    const lines = buildWindowsRestartScript({ helperLog, exe, image })
    // UTF-16LE + BOM：WSH 能正确识别中文用户名或安装路径。
    writeFileSync(script, `\uFEFF${lines.join('\r\n')}`, 'utf16le')
    const child = spawn('wscript.exe', [script], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: helperEnvironment(),
    })
    child.on('error', (error) => log(`restart helper failed: ${errorMessage(error)}`))
    child.unref()
    log(`restart helper scheduled: ${script} (exe ${exe})`)
    return { method: 'vbs', script }
  }

  const platform = process.platform === 'darwin' ? 'darwin' : 'linux'
  const script = join(dir, `restart-${process.pid}.sh`)
  const lines = buildPosixRestartScript({
    helperLog,
    exe,
    image,
    pid: process.ppid,
    platform,
  })
  writeFileSync(script, `${lines.join('\n')}\n`, 'utf8')
  chmodSync(script, 0o700)
  const child = spawn('/bin/sh', [script], {
    detached: true,
    stdio: 'ignore',
    env: helperEnvironment(),
  })
  child.on('error', (error) => log(`restart helper failed: ${errorMessage(error)}`))
  child.unref()
  log(`restart helper scheduled: ${script} (exe ${exe}, platform ${platform})`)
  return { method: 'posix', script }
}
