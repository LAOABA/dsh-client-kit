import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '../shared/types'
import { errorMessage, log } from './log'
import { legacySettingsPath, settingsPath } from './paths'

/**
 * 旧目录存在而新目录还没有设置时，复制一份规范化后的设置。
 * 读取失败、JSON 损坏都只记日志，不阻塞启动。
 */
export function migrateLegacySettings(): void {
  try {
    if (existsSync(settingsPath()) || !existsSync(legacySettingsPath())) return
    const legacy: unknown = JSON.parse(readFileSync(legacySettingsPath(), 'utf8'))
    if (saveSettings(normalizeSettings(legacy))) log('settings migrated from cookie-guard')
  } catch (error) {
    log(`settings migration failed: ${errorMessage(error)}`)
  }
}

/** 文件缺失或损坏时按默认值处理。 */
export function loadSettings(): Settings {
  migrateLegacySettings()
  try {
    return normalizeSettings(JSON.parse(readFileSync(settingsPath(), 'utf8')))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

/** 先写同目录临时文件再原子替换，避免进程在写一半时退出留下损坏的 JSON。 */
export function saveSettings(settings: Settings): boolean {
  const file = settingsPath()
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
      // 临时文件可能尚未创建
    }
    log(`saving settings failed: ${errorMessage(error)}`)
    return false
  }
}
