import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { callRoute, type CallResult } from '../helpers'
import type { RouteHandler, ScopedContextLike } from '../../src/host/types'

let home = ''
let routes: Map<string, RouteHandler>
let disposeEffects: Array<() => void> = []

async function applyPlugin(): Promise<void> {
  process.env.DSH_HOME = home
  routes = new Map()
  const webServer = {
    server: { maxHeaderSize: 16384 },
    register({ path, handler }: { path: string; handler: RouteHandler }) {
      routes.set(path, handler)
      return () => routes.delete(path)
    },
  }
  const ctx = {
    get() {
      return undefined
    },
    inject(services: string[], callback: (scoped: ScopedContextLike) => void) {
      if (!services.includes('webServer')) return
      callback({
        webServer,
        effect(setup: () => (() => void) | void) {
          const dispose = setup()
          if (typeof dispose === 'function') disposeEffects.push(dispose)
        },
      })
    },
    effect(setup: () => (() => void) | void) {
      const dispose = setup()
      if (typeof dispose === 'function') disposeEffects.push(dispose)
    },
  }
  const mod = await import('../../src/host/index')
  mod.apply(ctx)
}

function route(path: string): RouteHandler {
  const handler = routes.get(path)
  if (handler === undefined) throw new Error(`route not registered: ${path}`)
  return handler
}

function setCookies(result: CallResult): string[] {
  const raw = result.headers['set-cookie']
  if (raw === undefined) return []
  return Array.isArray(raw) ? raw.map(String) : [String(raw)]
}

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'client-kit-routes-'))
  disposeEffects = []
  await applyPlugin()
})

afterEach(() => {
  for (const dispose of disposeEffects.reverse()) dispose()
  delete process.env.DSH_HOME
})

describe('settings and status routes', () => {
  it('serves defaults', async () => {
    const status = await callRoute(route('/dsh-client-kit/status'))
    expect(status.statusCode).toBe(200)
    expect(status.json).toMatchObject({
      ok: true,
      autoClean: true,
      pluginsTab: true,
      sidebarEntry: false,
      host: '127.0.0.1:4567',
      maxHeaderSize: 1024 * 1024,
      capabilities: { hotReload: false, restart: false, desktop: false },
    })

    const settings = await callRoute(route('/dsh-client-kit/settings'))
    expect(settings.json).toEqual({ ok: true, autoClean: true, pluginsTab: true, sidebarEntry: false })
  })

  it('saves settings and persists them', async () => {
    const changed = await callRoute(route('/dsh-client-kit/settings'), {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ sidebarEntry: true }),
    })
    expect(changed.statusCode).toBe(200)
    expect(changed.json).toMatchObject({ autoClean: true, pluginsTab: true, sidebarEntry: true })

    const stored = JSON.parse(readFileSync(join(home, 'client-kit', 'settings.json'), 'utf8'))
    expect(stored).toEqual({ autoClean: true, pluginsTab: true, sidebarEntry: true })

    const off = await callRoute(route('/dsh-client-kit/settings'), {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ pluginsTab: false }),
    })
    expect(off.json).toMatchObject({ pluginsTab: false, sidebarEntry: true })
  })

  it('rejects closing both entry points', async () => {
    const result = await callRoute(route('/dsh-client-kit/settings'), {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ pluginsTab: false, sidebarEntry: false }),
    })
    expect(result.statusCode).toBe(400)
    expect(result.json.error).toContain('至少保留一个')
  })

  it('rejects invalid JSON and missing action header', async () => {
    const invalid = await callRoute(route('/dsh-client-kit/settings'), {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1', 'content-type': 'application/json' },
      body: '{',
    })
    expect(invalid.statusCode).toBe(400)

    const missing = await callRoute(route('/dsh-client-kit/settings'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ autoClean: false }),
    })
    expect(missing.statusCode).toBe(400)
    expect(missing.json.error).toBe('missing request header')
  })

  it('supports legacy query parameters', async () => {
    const result = await callRoute(route('/dsh-client-kit/settings'), {
      method: 'POST',
      url: '/dsh-client-kit/settings?autoClean=0',
      headers: { 'x-dsh-client-kit': '1' },
    })
    expect(result.statusCode).toBe(200)
    expect(result.json.autoClean).toBe(false)
  })

  it('reports no known setting instead of writing an empty patch', async () => {
    const result = await callRoute(route('/dsh-client-kit/settings'), {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ unknown: true }),
    })
    expect(result.statusCode).toBe(400)
    expect(result.json.error).toBe('no known setting provided')
  })
})

describe('request trust', () => {
  it('rejects non-loopback hosts without the auth cookie', async () => {
    const result = await callRoute(route('/dsh-client-kit/status'), {
      headers: { host: '192.168.1.5:4567', origin: 'http://192.168.1.5:4567' },
      remoteAddress: '192.168.1.10',
    })
    expect(result.statusCode).toBe(403)
  })

  it('accepts a remote browser that carries the current auth cookie', async () => {
    const authority = '192.168.1.5:4567'
    const name = `dsh-auth-${createHash('sha256').update(authority).digest('base64url')}`
    const result = await callRoute(route('/dsh-client-kit/status'), {
      headers: { host: authority, cookie: `${name}=1`, origin: `http://${authority}` },
      remoteAddress: '192.168.1.10',
    })
    expect(result.statusCode).toBe(200)
    expect(result.json.currentCookie).toBe(true)
  })

  it('accepts IPv4-mapped loopback peers', async () => {
    const result = await callRoute(route('/dsh-client-kit/status'), {
      remoteAddress: '::ffff:127.0.0.1',
    })
    expect(result.statusCode).toBe(200)
  })

  it('rejects cross-site requests', async () => {
    const result = await callRoute(route('/dsh-client-kit/status'), {
      headers: { 'sec-fetch-site': 'cross-site' },
    })
    expect(result.statusCode).toBe(403)
  })

  it('rejects a mismatched origin', async () => {
    const result = await callRoute(route('/dsh-client-kit/status'), {
      headers: { origin: 'http://evil.example' },
    })
    expect(result.statusCode).toBe(403)
  })
})

describe('cookie cleanup', () => {
  it('expires stale cookies and keeps the current one', async () => {
    const authority = '127.0.0.1:4567'
    const current = `dsh-auth-${createHash('sha256').update(authority).digest('base64url')}`
    const result = await callRoute(route('/dsh-client-kit/clean'), {
      method: 'POST',
      headers: {
        'x-dsh-client-kit': '1',
        cookie: `dsh-auth-old=1; ${current}=2`,
      },
    })
    expect(result.statusCode).toBe(200)
    expect(result.json).toMatchObject({ cleaned: 1, remaining: 1, host: authority })
    const cookies = setCookies(result)
    expect(cookies.some((value) => String(value).startsWith('dsh-auth-old='))).toBe(true)
    expect(cookies.some((value) => String(value).startsWith(`${current}=`))).toBe(false)
  })

  it('marks expiry cookies Secure over HTTPS', async () => {
    const result = await callRoute(route('/dsh-client-kit/clean'), {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1', cookie: 'dsh-auth-old=1' },
      encrypted: true,
    })
    const cookies = setCookies(result)
    expect(cookies.every((value) => value.includes('; Secure'))).toBe(true)
  })
})

describe('restart route', () => {
  it('returns 501 outside the desktop runtime', async () => {
    const result = await callRoute(route('/dsh-client-kit/restart'), {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1' },
    })
    expect(result.statusCode).toBe(501)
    expect(result.json.ok).toBe(false)
    expect(existsSync(join(home, 'client-kit', 'restart'))).toBe(false)
  })
})
