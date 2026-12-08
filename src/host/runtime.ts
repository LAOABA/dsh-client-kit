import type http from 'node:http'
import { DEFAULT_SETTINGS, type Settings } from '../shared/types'

export interface GuardState {
  original: typeof http.ServerResponse.prototype.writeHead
  wrapper: typeof http.ServerResponse.prototype.writeHead
  owner: object
}

export interface ServerState {
  server: { maxHeaderSize?: number }
  previous: number | undefined
  owner: object
}

export type ModuleRuntimeState = 'pending' | 'active' | 'disabled' | 'failed' | 'disposed'

export interface RuntimeState {
  settings: Settings
  guard: GuardState | null
  server: ServerState | null
  /** 模块 id -> 运行状态（供启动测试断言默认激活模块数）。 */
  modules: Map<string, ModuleRuntimeState>
}

/**
 * HMR 会换掉本插件的模块，但 writeHead 包装仍然挂在 http.ServerResponse 上。
 * 因此运行状态必须放在 globalThis 上，让新旧模块共用同一份：
 * 避免重复包装，也避免旧模块卸载时把新模块的守卫还原掉。
 */
const RUNTIME_KEY = Symbol.for('dsh-client-kit.runtime')

export function runtime(): RuntimeState {
  const store = globalThis as typeof globalThis & { [RUNTIME_KEY]?: Partial<RuntimeState> }
  const existing = store[RUNTIME_KEY]
  if (existing !== undefined) {
    // 复用 globalThis 上已有的 runtime 对象（HMR 或从旧版升级时可能是旧形状）。
    // 必须补齐新增字段，否则旧对象缺少 modules 等字段会让新代码直接崩溃。
    existing.settings ??= { ...DEFAULT_SETTINGS }
    if (existing.guard === undefined) existing.guard = null
    if (existing.server === undefined) existing.server = null
    if (existing.modules === undefined) existing.modules = new Map()
    return existing as RuntimeState
  }
  const created: RuntimeState = {
    settings: { ...DEFAULT_SETTINGS },
    guard: null,
    server: null,
    modules: new Map(),
  }
  store[RUNTIME_KEY] = created
  return created
}

export const MAX_HEADER_SIZE = 1024 * 1024

/** 供路由读取当前请求头上限。 */
export function currentMaxHeaderSize(): number | null {
  const server = runtime().server?.server
  return server !== null && server !== undefined && typeof server.maxHeaderSize === 'number'
    ? server.maxHeaderSize
    : null
}
