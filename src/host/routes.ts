import type { IncomingMessage, ServerResponse } from 'node:http'
import { capabilitiesOf } from './capabilities'
import {
  MAX_EXPIRY_PER_RESPONSE,
  authCookieName,
  authCookieNames,
  cookieState,
  expiryCookie,
  isTrustedRequest,
} from './cookies'
import { errorMessage, log } from './log'
import { hotReload } from './hmr'
import { readJsonBody, sendJson } from './http'
import { restartApp } from './restart'
import { currentMaxHeaderSize, runtime } from './runtime'
import { saveSettings } from './settings'
import type { PluginContextLike, RouteHandler, WebServerLike } from './types'
import {
  SETTING_KEYS,
  type CleanResponse,
  type ReloadResponse,
  type SettingsResponse,
  type StatusResponse,
} from '../shared/types'
import type { Settings } from '../shared/types'

export const ROUTE_PREFIX = '/dsh-client-kit'
export const REQUEST_HEADER = 'x-dsh-client-kit'

type AuthorizeOptions = {
  method?: 'GET' | 'POST'
  action?: boolean
}

/** 统一处理回环/登录 Cookie、方法和自定义请求头校验。 */
function authorize(req: IncomingMessage, res: ServerResponse, options: AuthorizeOptions): boolean {
  if (!isTrustedRequest(req)) {
    sendJson(res, 403, { ok: false, error: 'forbidden' })
    return false
  }
  if (options.method !== undefined && req.method !== options.method) {
    res.setHeader('allow', options.method)
    sendJson(res, 405, { ok: false, error: 'method not allowed' })
    return false
  }
  if (options.action === true && req.headers[REQUEST_HEADER] !== '1') {
    sendJson(res, 400, { ok: false, error: 'missing request header' })
    return false
  }
  return true
}

function route(handler: RouteHandler): RouteHandler {
  return async (req, res) => {
    try {
      await handler(req, res)
    } catch (error) {
      log(`route ${req.method ?? '?'} ${req.url ?? '?'} failed: ${errorMessage(error)}`)
      sendJson(res, 500, { ok: false, error: 'internal error' })
    }
  }
}

function statusOf(req: IncomingMessage, ctx: PluginContextLike): StatusResponse {
  return {
    ok: true,
    ...cookieState(req, currentMaxHeaderSize()),
    ...runtime().settings,
    capabilities: capabilitiesOf(ctx),
  }
}

function appendExpiryCookies(req: IncomingMessage, res: ServerResponse, names: string[]): void {
  const secure = Boolean((req.socket as { encrypted?: boolean } | undefined)?.encrypted)
  const values = names.map((name) => expiryCookie(name, secure))
  if (values.length === 0) return
  const previous = res.getHeader('set-cookie')
  const existing = previous === undefined
    ? []
    : Array.isArray(previous)
      ? previous.map(String)
      : [String(previous)]
  res.setHeader('set-cookie', [...existing, ...values])
}

export function registerRoutes(webServer: WebServerLike, ctx: PluginContextLike): () => void {
  const disposers: Array<() => void> = []
  const register = (path: string, handler: RouteHandler): void => {
    try {
      const dispose = webServer.register({ kind: 'exact', path, handler })
      if (typeof dispose === 'function') disposers.push(dispose)
    } catch (error) {
      log(`route ${path} registration failed: ${errorMessage(error)}`)
    }
  }

  register(`${ROUTE_PREFIX}/status`, route(async (req, res) => {
    if (!authorize(req, res, { method: 'GET' })) return
    sendJson(res, 200, statusOf(req, ctx))
  }))

  register(`${ROUTE_PREFIX}/settings`, route(async (req, res) => {
    if (!authorize(req, res, {})) return
    if (req.method === 'GET') {
      const { autoClean, pluginsTab, sidebarEntry } = runtime().settings
      const body: SettingsResponse = { ok: true, autoClean, pluginsTab, sidebarEntry }
      sendJson(res, 200, body)
      return
    }
    if (!authorize(req, res, { method: 'POST', action: true })) return

    let payload: Record<string, unknown> = {}
    try {
      const type = String(req.headers['content-type'] ?? '')
      if (type.includes('application/json')) payload = await readJsonBody(req)
    } catch (error) {
      sendJson(res, 400, { ok: false, error: errorMessage(error) })
      return
    }

    // 兼容旧版客户端：设置也可以直接放在查询串里。
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`)
      for (const key of SETTING_KEYS) {
        const value = url.searchParams.get(key)
        if (value === '0' || value === '1') payload[key] = value === '1'
      }
    } catch {
      // 查询串解析失败时只使用 JSON 载荷
    }

    const current = runtime().settings
    const next: Settings = { ...current }
    let changed = false
    for (const key of SETTING_KEYS) {
      const value = payload[key]
      if (typeof value !== 'boolean') continue
      if (next[key] !== value) changed = true
      next[key] = value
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
    const body: SettingsResponse = { ok: true, autoClean: next.autoClean, pluginsTab: next.pluginsTab, sidebarEntry: next.sidebarEntry }
    sendJson(res, 200, body)
  }))

  register(`${ROUTE_PREFIX}/reload`, route(async (req, res) => {
    if (!authorize(req, res, { method: 'POST', action: true })) return
    try {
      const { required, result } = await hotReload(ctx)
      const warnings = Array.isArray(result?.warnings) ? result.warnings.length : 0
      const pending = Array.isArray(result?.pending) ? result.pending.length : 0
      const reason = typeof result?.restartReason === 'string' ? result.restartReason : null
      log(`hot reload completed: entries=${required.length} warnings=${warnings} pending=${pending}${reason === null ? '' : ` restart=${reason}`}`)
      const body: ReloadResponse = { ok: true, entries: required.length, warnings, pending, restartReason: reason }
      sendJson(res, 200, body)
    } catch (error) {
      const message = errorMessage(error)
      log(`hot reload failed: ${message}`)
      sendJson(res, 500, { ok: false, error: message })
    }
  }))

  register(`${ROUTE_PREFIX}/clean`, route(async (req, res) => {
    if (!authorize(req, res, { method: 'POST', action: true })) return
    const names = authCookieNames(req)
    const authority = cookieState(req, null).host
    const current = authority === '' ? '' : authCookieName(authority)
    const stale = names.filter((name) => name !== current).slice(0, MAX_EXPIRY_PER_RESPONSE)
    appendExpiryCookies(req, res, stale)
    log(`manual cleanup expired ${stale.length} stale cookie(s) on ${authority}`)
    const body: CleanResponse = {
      ok: true,
      cleaned: stale.length,
      remaining: Math.max(0, names.length - stale.length),
      host: authority,
    }
    sendJson(res, 200, body)
  }))

  register(`${ROUTE_PREFIX}/restart`, route(async (req, res) => {
    if (!authorize(req, res, { method: 'POST', action: true })) return
    try {
      restartApp()
    } catch (error) {
      const message = errorMessage(error)
      log(`restart scheduling failed: ${message}`)
      sendJson(res, 501, { ok: false, error: message })
      return
    }
    sendJson(res, 200, { ok: true })
  }))

  return () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // 路由已经拆卸时无需二次处理
      }
    }
  }
}
