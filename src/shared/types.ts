/** 插件设置与 Host/客户端共享的接口形状。 */

export interface Settings {
  /** 启动写入新 Cookie 时，自动让其它端口的旧 Cookie 过期。 */
  autoClean: boolean
  /** 在插件页「已安装」旁显示工具箱标签页。 */
  pluginsTab: boolean
  /** 在侧栏「插件」下方显示工具箱入口。 */
  sidebarEntry: boolean
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  autoClean: true,
  pluginsTab: true,
  sidebarEntry: false,
})

export const SETTING_KEYS = ['autoClean', 'pluginsTab', 'sidebarEntry'] as const
export type SettingKey = (typeof SETTING_KEYS)[number]

/**
 * 规范化任意来源的设置。
 * - 两个入口不能同时关闭，否则用户没有任何可以操作插件的地方；
 * - 非布尔值一律回退到默认值，避免坏配置把插件锁死。
 */
export function normalizeSettings(raw: unknown): Settings {
  const value = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  let pluginsTab = value.pluginsTab !== false
  const sidebarEntry = value.sidebarEntry === true
  if (!pluginsTab && !sidebarEntry) pluginsTab = true
  return {
    autoClean: value.autoClean !== false,
    pluginsTab,
    sidebarEntry,
  }
}

export interface CookieState {
  /** 当前请求的 Host，例如 `127.0.0.1:4567`。 */
  host: string
  /** 请求头里 dsh-auth-* Cookie 的总数。 */
  total: number
  /** 不属于当前 Host 的旧端口 Cookie 数量。 */
  stale: number
  /** 当前 Host 对应的认证 Cookie 是否在请求里。 */
  currentCookie: boolean
  /** Cookie 请求头的字节数。 */
  headerBytes: number
  /** 当前 HTTP 服务的请求头上限。 */
  maxHeaderSize: number | null
}

export interface Capabilities {
  /** HMR 服务可用，可以热替换宿主插件。 */
  hotReload: boolean
  /** 当前运行环境支持从插件里重启客户端。 */
  restart: boolean
  /** 运行在桌面客户端（Electron）内，而不是纯 Node 服务。 */
  desktop: boolean
  /** Node 的平台标识，例如 `win32`、`darwin`、`linux`。 */
  platform: string
}

export interface StatusResponse extends Settings, CookieState {
  ok: true
  capabilities: Capabilities
}

export interface SettingsResponse extends Settings {
  ok: true
}

export interface CleanResponse {
  ok: true
  cleaned: number
  remaining: number
  host: string
}

export interface ReloadResponse {
  ok: true
  entries: number
  warnings: number
  pending: number
  restartReason: string | null
}

export interface RestartResponse {
  ok: true
}

export interface ApiError {
  ok: false
  error: string
}
