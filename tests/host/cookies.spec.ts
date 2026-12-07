import type { IncomingMessage } from 'node:http'
import { describe, expect, it } from 'vitest'
import { authCookieName, staleCookieNames } from '../../src/host/cookies'

function request(headers: Record<string, string>): IncomingMessage {
  return {
    headers,
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as IncomingMessage
}

describe('staleCookieNames', () => {
  it('returns nothing when the request has no Host header', () => {
    // 没有 Host 时无法确定「当前」Cookie，绝不能把所有 dsh-auth-* 当旧 Cookie 清理。
    const names = staleCookieNames(request({ cookie: 'dsh-auth-a=1; dsh-auth-b=2' }), new Set())
    expect(names).toEqual([])
  })

  it('expires every non-current cookie and skips minted ones', () => {
    const authority = '127.0.0.1:4567'
    const current = authCookieName(authority)
    const cookie = ['dsh-auth-old=1', current + '=2', 'dsh-auth-mint=3'].join('; ')
    const names = staleCookieNames(request({ host: authority, cookie }), new Set(['dsh-auth-mint']))
    expect(names).toEqual(['dsh-auth-old'])
  })
})