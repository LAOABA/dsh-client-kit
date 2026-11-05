import { basename } from 'node:path'
import type { Capabilities } from '../shared/types'
import { hmrOf } from './hmr'
import type { PluginContextLike } from './types'

export type RestartMethod = 'vbs' | 'posix' | 'none'

export interface RestartSupport {
  supported: boolean
  method: RestartMethod
  platform: NodeJS.Platform
  desktop: boolean
}

/**
 * 判断当前宿主是不是桌面客户端的 Electron 进程。
 * Web 版由普通 node 启动，process.execPath 是 node 本身；此时绝不能自动重启，
 * 否则会错误地杀掉 Node 服务。
 */
export function isDesktopRuntime(): boolean {
  if (typeof process.versions.electron === 'string' && process.versions.electron !== '') return true
  if (process.env.ELECTRON_RUN_AS_NODE === '1') return true
  const name = basename(process.execPath).toLowerCase()
  return name !== 'node' && name !== 'node.exe'
}

export function restartSupport(): RestartSupport {
  const desktop = isDesktopRuntime()
  if (!desktop) return { supported: false, method: 'none', platform: process.platform, desktop }
  if (process.platform === 'win32') return { supported: true, method: 'vbs', platform: process.platform, desktop }
  if (process.platform === 'darwin' || process.platform === 'linux') {
    return { supported: true, method: 'posix', platform: process.platform, desktop }
  }
  return { supported: false, method: 'none', platform: process.platform, desktop }
}

export function capabilitiesOf(ctx: PluginContextLike): Capabilities {
  return {
    hotReload: hmrOf(ctx) !== null,
    restart: restartSupport().supported,
    desktop: isDesktopRuntime(),
    platform: process.platform,
  }
}
