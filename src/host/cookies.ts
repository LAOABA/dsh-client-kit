import { createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { CookieState } from '../shared/types'

export const COOKIE_PREFIX = 'dsh-auth-'
export const MAX_EXPIRY_PER_RESPONSE = 200

function headerValue(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}

/** 当前请求的 authority，例如 `127.0.0.1:4567`。 */
export function requestAuthority(req: IncomingMessage): string {
  const host = headerValue(req, 'host')
  if (typeof host !== 'string' || host.length === 0) return ''
  try {
    return new URL(`http://${host}`).host
  } catch {
    return host
  }
}

/** DSH 按 authority 的 SHA-256 命名认证 Cookie。 */
export function authCookieName(authority: string): string {
  return COOKIE_PREFIX + createHash('sha256').update(authority).digest('base64url')
}

/** 请求携带的所有 dsh-auth-* Cookie 名（去重、保持出现顺序）。 */
export function authCookieNames(req: IncomingMessage): string[] {
  const raw = headerValue(req, 'cookie')
  if (typeof raw !== 'string' || raw.length === 0) return []
  const names: string[] = []
  const seen = new Set<string>()
  for (const segment of raw.split(';')) {
    const at = segment.indexOf('=')
    const name = (at === -1 ? segment : segment.slice(0, at)).trim()
    if (!name.startsWith(COOKIE_PREFIX) || seen.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

/** 当前请求的 Cookie 概况，供状态页和手动清理共用。 */
export function cookieState(req: IncomingMessage, maxHeaderSize: number | null): CookieState {
  const raw = headerValue(req, 'cookie')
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
    maxHeaderSize,
  }
}

/** 当前请求里需要删除的旧 Cookie 名（排除本次正在写入的）。 */
export function staleCookieNames(req: IncomingMessage, minted: ReadonlySet<string>): string[] {
  const raw = headerValue(req, 'cookie')
  if (typeof raw !== 'string' || !raw.includes(COOKIE_PREFIX)) return []

  // 没有 Host 时无法计算「当前」Cookie，贸然把所有 dsh-auth-* 当成旧 Cookie
  // 会误删仍在使用的登录态，因此这里直接不清理。
  const authority = requestAuthority(req)
  if (authority === '') return []
  const current = authCookieName(authority)
  const names: string[] = []
  const seen = new Set<string>()
  for (const segment of raw.split(';')) {
    const at = segment.indexOf('=')
    const name = (at === -1 ? segment : segment.slice(0, at)).trim()
    if (!name.startsWith(COOKIE_PREFIX) || name === current || minted.has(name) || seen.has(name)) continue
    seen.add(name)
    names.push(name)
    if (names.length >= MAX_EXPIRY_PER_RESPONSE) break
  }
  return names
}

/** 从 Set-Cookie 头里取出正在写入的 dsh-auth-* 名字。 */
export function mintedCookieNames(value: unknown): Set<string> {
  const names = new Set<string>()
  for (const item of Array.isArray(value) ? value.flat(Infinity) : [value]) {
    if (item === undefined || item === null) continue
    const text = String(item)
    const at = text.indexOf('=')
    if (at <= 0) continue
    const name = text.slice(0, at).trim()
    if (name.startsWith(COOKIE_PREFIX)) names.add(name)
  }
  return names
}

export function expiryCookie(name: string, secure = false): string {
  const attributes = 'Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict'
  return `${name}=; ${attributes}${secure ? '; Secure' : ''}`
}

export function isLoopbackHostname(hostname: string): boolean {
  const value = hostname.toLowerCase()
  if (value === 'localhost' || value === '[::1]' || value === '::1') return true
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value)
}

/** Windows 上 127.0.0.1 常以 IPv4-mapped IPv6（::ffff:127.0.0.1）出现。 */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (typeof address !== 'string' || address.length === 0) return false
  const value = address.toLowerCase()
  if (value === '::1' || value === '0:0:0:0:0:0:0:1') return true
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value.replace(/^::ffff:/, ''))
}

/**
 * 插件路由绕过 Host 的应用级鉴权，因此必须自己判断请求是否可信：
 *
 * - 本机回环（Host 和 TCP 对端都是回环）始终允许；
 * - 远程网页版 / 手机端必须携带当前 authority 的 dsh-auth-* 认证 Cookie，
 *   证明浏览器已经完成过 DSH 登录；
 * - 任何来源都拒绝跨站请求，并且 Origin 必须与 Host 一致。
 */
export function isTrustedRequest(req: IncomingMessage): boolean {
  const host = headerValue(req, 'host')
  if (typeof host !== 'string' || host.length === 0) return false
  let url: URL
  try {
    url = new URL(`http://${host}`)
  } catch {
    return false
  }
  if (url.username !== '' || url.password !== '') return false

  const loopback = isLoopbackHostname(url.hostname) && isLoopbackAddress(req.socket?.remoteAddress)
  if (!loopback) {
    if (!authCookieNames(req).includes(authCookieName(url.host))) return false
  }

  if (headerValue(req, 'sec-fetch-site') === 'cross-site') return false
  const origin = headerValue(req, 'origin')
  if (typeof origin === 'string') {
    if (origin === 'null') return false
    try {
      if (new URL(origin).host !== url.host) return false
    } catch {
      return false
    }
  }
  return true
}
