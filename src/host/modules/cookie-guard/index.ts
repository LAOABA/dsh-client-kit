import type { IncomingMessage, ServerResponse } from 'node:http'
import { installWriteHeadGuard } from '../../guard'
import {
  MAX_EXPIRY_PER_RESPONSE,
  authCookieName,
  authCookieNames,
  cookieState,
  expiryCookie,
} from '../../cookies'
import { sendJson } from '../../http'
import { log } from '../../log'
import type { DshClientKitModule, ModuleScope } from '../../../shared/module'

/** 把过期 Cookie 追加进 Set-Cookie，保留已有的值。 */
function appendExpiryCookies(req: IncomingMessage, res: ServerResponse, names: string[]): void {
  if (names.length === 0) return
  const secure = Boolean((req.socket as { encrypted?: boolean } | undefined)?.encrypted)
  const values = names.map((name) => expiryCookie(name, secure))
  const previous = res.getHeader('set-cookie')
  const existing = previous === undefined
    ? []
    : Array.isArray(previous)
      ? previous.map(String)
      : [String(previous)]
  res.setHeader('set-cookie', [...existing, ...values])
}

async function handleClean(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const names = authCookieNames(req)
  const authority = cookieState(req, null).host
  const current = authority === '' ? '' : authCookieName(authority)
  const stale = names.filter((name) => name !== current).slice(0, MAX_EXPIRY_PER_RESPONSE)
  appendExpiryCookies(req, res, stale)
  log(`manual cleanup expired ${stale.length} stale cookie(s) on ${authority}`)
  sendJson(res, 200, {
    ok: true,
    cleaned: stale.length,
    remaining: Math.max(0, names.length - stale.length),
    host: authority,
  })
}

/**
 * Cookie 模块：writeHead 守卫（自动清理旧端口 Cookie）+ POST /clean（手动清理）。
 * 守卫用 scope 作为 owner，随模块卸载自动还原，HMR 由 guard 内部 owner+代次机制处理。
 */
export function cookieGuardModule(): DshClientKitModule {
  return {
    id: 'cookie-guard',
    resource: { routes: 1, patches: 1 },
    setup(scope: ModuleScope): void {
      scope.effect(() => installWriteHeadGuard(scope as object), 'writeHead guard')
    },
    routes: [{ path: '/clean', method: 'POST', action: true, handler: (req, res) => handleClean(req, res) }],
  }
}
