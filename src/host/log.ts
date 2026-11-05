import { appendFileSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { dirname } from 'node:path'
import { logPath } from './paths'

const MAX_LOG_BYTES = 1024 * 1024
let rotationChecked = false

/** 日志超过 1 MB 时轮转一次，避免长期运行无限增长。 */
function rotateIfNeeded(file: string): void {
  if (rotationChecked) return
  rotationChecked = true
  try {
    if (statSync(file).size < MAX_LOG_BYTES) return
  } catch {
    return
  }
  try {
    unlinkSync(`${file}.1`)
  } catch {
    // 旧备份可能不存在
  }
  try {
    renameSync(file, `${file}.1`)
  } catch {
    // 轮转失败时继续追加，日志本身不能影响插件运行
  }
}

/** 写插件日志。任何失败都静默忽略，绝不影响 Host 启动。 */
export function log(message: string): void {
  try {
    const file = logPath()
    mkdirSync(dirname(file), { recursive: true })
    rotateIfNeeded(file)
    appendFileSync(file, `[${new Date().toISOString()}] ${message}\n`)
  } catch {
    // 忽略日志写入失败
  }
}

/** 把未知异常转成可读的一行，避免日志里出现 `[object Object]`。 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
