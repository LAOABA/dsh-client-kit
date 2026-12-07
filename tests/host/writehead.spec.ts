import http from 'node:http'
import type { IncomingMessage } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { restoreWriteHeadGuard } from '../../src/host/guard'
import { runtime } from '../../src/host/runtime'

let effects: Array<() => void> = []
const originalWriteHead = http.ServerResponse.prototype.writeHead

function response(cookie: string, encrypted = false): http.ServerResponse {
  const req = {
    method: 'GET',
    url: '/',
    headers: { host: '127.0.0.1:4567', cookie },
    socket: { remoteAddress: '127.0.0.1', encrypted },
  }
  return new http.ServerResponse(req as unknown as IncomingMessage)
}

function cookiesOf(res: http.ServerResponse): string[] {
  return String((res as unknown as { _header: string })._header)
    .split('\r\n')
    .filter((line) => line.toLowerCase().startsWith('set-cookie:'))
    .map((line) => line.slice('set-cookie:'.length).trim())
}

beforeAll(async () => {
  process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'client-kit-writehead-'))
  const mod = await import('../../src/host/index')
  mod.apply({
    get() {
      return undefined
    },
    inject() {},
    effect(setup) {
      const dispose = setup()
      if (typeof dispose === 'function') effects.push(dispose)
    },
  })
})

afterAll(() => {
  for (const dispose of effects.reverse()) dispose()
  delete process.env.DSH_HOME
})

describe('writeHead cookie guard', () => {
  it('handles the flat array header form', () => {
    const res = response('dsh-auth-old=1')
    res.writeHead(200, ['content-type', 'text/plain', 'set-cookie', 'dsh-auth-new=2; Path=/'])
    const cookies = cookiesOf(res)
    expect(cookies.some((value) => value.startsWith('dsh-auth-new='))).toBe(true)
    expect(cookies.some((value) => value.startsWith('dsh-auth-old=') && value.includes('Max-Age=0'))).toBe(true)
  })

  it('does not duplicate an existing set-cookie in the array form', () => {
    const res = response('dsh-auth-old=1')
    res.writeHead(200, ['content-type', 'text/plain', 'set-cookie', 'dsh-auth-new=2; Path=/'])
    const cookies = cookiesOf(res)
    // 新 Cookie 必须只出现一次，过期 Cookie 也只追加一次。
    expect(cookies.filter((value) => value.startsWith('dsh-auth-new=')).length).toBe(1)
    expect(cookies.filter((value) => value.startsWith('dsh-auth-old=')).length).toBe(1)
  })

  it('handles object headers with mixed case', () => {
    const res = response('dsh-auth-old=1')
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Set-Cookie': 'dsh-auth-new=2; Path=/' })
    const cookies = cookiesOf(res)
    expect(cookies.some((value) => value.startsWith('dsh-auth-new='))).toBe(true)
    expect(cookies.some((value) => value.startsWith('dsh-auth-old=') && value.includes('Max-Age=0'))).toBe(true)
  })

  it('handles the status message overload', () => {
    const res = response('dsh-auth-old=1')
    res.writeHead(200, 'OK', ['set-cookie', 'dsh-auth-new=2; Path=/'])
    const cookies = cookiesOf(res)
    expect(cookies.some((value) => value.startsWith('dsh-auth-new='))).toBe(true)
    expect(cookies.some((value) => value.startsWith('dsh-auth-old='))).toBe(true)
  })

  it('preserves cookies already stored through setHeader', () => {
    const res = response('dsh-auth-old=1')
    res.setHeader('set-cookie', 'dsh-auth-new=2; Path=/')
    res.writeHead(200, { 'content-type': 'text/plain' })
    const cookies = cookiesOf(res)
    expect(cookies.some((value) => value.startsWith('dsh-auth-new='))).toBe(true)
    expect(cookies.some((value) => value.startsWith('dsh-auth-old=') && value.includes('Max-Age=0'))).toBe(true)
  })

  it('preserves stored cookies with the array form too', () => {
    const res = response('dsh-auth-old=1')
    res.setHeader('set-cookie', 'dsh-auth-new=2; Path=/')
    res.writeHead(200, ['content-type', 'text/plain'])
    const cookies = cookiesOf(res)
    expect(cookies.some((value) => value.startsWith('dsh-auth-new='))).toBe(true)
    expect(cookies.some((value) => value.startsWith('dsh-auth-old='))).toBe(true)
  })

  it('does not add Set-Cookie when no auth cookie is minted', () => {
    const res = response('dsh-auth-old=1')
    res.writeHead(200, ['content-type', 'text/plain'])
    expect(cookiesOf(res)).toEqual([])
  })

  it('marks expiry cookies Secure over HTTPS', () => {
    const res = response('dsh-auth-old=1', true)
    res.writeHead(200, ['set-cookie', 'dsh-auth-new=2; Path=/'])
    const stale = cookiesOf(res).find((value) => value.startsWith('dsh-auth-old='))
    expect(stale !== undefined && stale.includes('; Secure')).toBe(true)
  })

  it('keeps guard state when another wrapper shadows ours', () => {
    // 模拟第三方插件把它的包装压在我们的守卫之上：此时 restore 不能强行写回原函数，
    // 也不能把状态清空（否则我们的包装永远没人能还原）。
    const state = runtime()
    const owner = state.guard?.owner
    expect(owner).toBeDefined()
    const ours = state.guard!.wrapper
    const thirdParty = function (this: http.ServerResponse, ...args: unknown[]) {
      return (ours as (...callArgs: unknown[]) => http.ServerResponse).apply(this, args)
    } as typeof ours
    http.ServerResponse.prototype.writeHead = thirdParty

    restoreWriteHeadGuard(owner!)

    expect(runtime().guard).not.toBeNull()
    expect(http.ServerResponse.prototype.writeHead).toBe(thirdParty)

    // 复原，交给 afterAll 的 effect 正常卸载。
    http.ServerResponse.prototype.writeHead = ours
  })
})
