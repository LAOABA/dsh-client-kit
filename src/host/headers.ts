import type { OutgoingHttpHeader, OutgoingHttpHeaders } from 'node:http'

type HeaderBag = OutgoingHttpHeaders | OutgoingHttpHeader[] | undefined | null

function flatten(value: unknown): string[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value.flat(Infinity).map(String) : [String(value)]
}

/** 从 writeHead 的 headers 参数里取出所有 Set-Cookie 值（对象或扁平数组）。 */
export function setCookieValues(headers: unknown): string[] {
  if (headers === undefined || headers === null || typeof headers !== 'object') return []
  if (Array.isArray(headers)) {
    // Node 的数组形式是 [key, value, key, value]，不是二元组列表。
    const values: string[] = []
    for (let index = 0; index + 1 < headers.length; index += 2) {
      if (String(headers[index]).toLowerCase() === 'set-cookie') {
        values.push(...flatten(headers[index + 1]))
      }
    }
    return values
  }
  const values: string[] = []
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'set-cookie') values.push(...flatten(value))
  }
  return values
}

/**
 * 保持调用方原来的 headers 形式，把过期 Cookie 追加进去。
 *
 * writeHead 的 headers 参数可能没有 set-cookie，而响应对象上已经通过
 * `res.setHeader('set-cookie', ...)` 设置过认证 Cookie。此时必须把已有的
 * set-cookie 一起写回，否则只写过期 Cookie 会把欢迎页 303 的认证 Cookie 弄丢。
 */
export function appendSetCookies(headers: unknown, values: string[], stored: unknown): HeaderBag {
  const incoming = setCookieValues(headers)
  const merged = [...(incoming.length > 0 ? incoming : flatten(stored)), ...values]
  if (Array.isArray(headers)) {
    // 数组形式下原有的 set-cookie 已经留在 headers 里，不能再追加一次，
    // 否则同一 Set-Cookie 会被重复下发。只需要补上本次新增的过期 Cookie；
    // 若数组本身没有 set-cookie，则连同 setHeader 存储的 Cookie 一起补上。
    const extra = incoming.length > 0 ? values : [...flatten(stored), ...values]
    if (extra.length === 0) return headers as OutgoingHttpHeader[]
    return [...headers, 'set-cookie', extra] as OutgoingHttpHeader[]
  }
  const result: OutgoingHttpHeaders = {}
  if (headers !== null && typeof headers === 'object') {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() !== 'set-cookie') result[key] = value as OutgoingHttpHeader
    }
  }
  result['set-cookie'] = merged
  return result
}
