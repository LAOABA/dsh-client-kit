import { homedir } from 'node:os'
import { join } from 'node:path'

/** DSH 数据目录。测试和绿色版可以通过 DSH_HOME 覆盖。 */
export function dshHome(): string {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

export function logPath(): string {
  return join(dshHome(), 'logs', 'client-kit.log')
}

export function settingsPath(): string {
  return join(dshHome(), 'client-kit', 'settings.json')
}

/** 1.x 版本的包名是 cookie-guard；首次启动时把旧设置迁移过来。 */
export function legacySettingsPath(): string {
  return join(dshHome(), 'cookie-guard', 'settings.json')
}

export function restartDir(): string {
  return join(dshHome(), 'client-kit', 'restart')
}
