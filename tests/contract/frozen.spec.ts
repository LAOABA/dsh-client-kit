import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { callRoute } from '../helpers'
import type { RouteHandler, ScopedContextLike } from '../../src/host/types'

/**
 * 冻结契约：模块化重构只改内部结构，绝不能改变这些对外面。
 * 任何重构若让本文件失败，说明破坏了对外契约，必须回退。
 */

async function applyAndCollect(): Promise<Map<string, RouteHandler>> {
  const home = mkdtempSync(join(tmpdir(), 'client-kit-frozen-'))
  process.env.DSH_HOME = home
  const routes = new Map<string, RouteHandler>()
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
      callback({ webServer, effect() {} })
    },
    effect() {},
  }
  const mod = await import('../../src/host/index')
  mod.apply(ctx)
  return routes
}

describe('frozen contract', () => {
  it('registers exactly the five documented routes', async () => {
    const routes = await applyAndCollect()
    const paths = [...routes.keys()].sort()
    expect(paths).toEqual([
      '/dsh-client-kit/clean',
      '/dsh-client-kit/reload',
      '/dsh-client-kit/restart',
      '/dsh-client-kit/settings',
      '/dsh-client-kit/status',
    ])
  })

  it('GET /settings response body is exactly {ok,autoClean,pluginsTab,sidebarEntry}', async () => {
    const routes = await applyAndCollect()
    const result = await callRoute(routes.get('/dsh-client-kit/settings') as RouteHandler)
    expect(result.statusCode).toBe(200)
    expect(Object.keys(result.json).sort()).toEqual(['autoClean', 'ok', 'pluginsTab', 'sidebarEntry'])
    expect(result.json).toEqual({ ok: true, autoClean: true, pluginsTab: true, sidebarEntry: false })
  })

  it('status exposes the documented cookie/settings/capabilities fields', async () => {
    const routes = await applyAndCollect()
    const result = await callRoute(routes.get('/dsh-client-kit/status') as RouteHandler)
    expect(result.statusCode).toBe(200)
    expect(result.json).toMatchObject({
      ok: true,
      host: '127.0.0.1:4567',
      maxHeaderSize: 1048576,
      capabilities: { hotReload: false, restart: false, desktop: false },
    })
    for (const key of ['total', 'stale', 'currentCookie', 'headerBytes']) {
      expect(result.json).toHaveProperty(key)
    }
  })

  it('settings file stays at exactly three flat keys', async () => {
    const routes = await applyAndCollect()
    await callRoute(routes.get('/dsh-client-kit/settings') as RouteHandler, {
      method: 'POST',
      headers: { 'x-dsh-client-kit': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ sidebarEntry: true }),
    })
    const file = join(process.env.DSH_HOME as string, 'client-kit', 'settings.json')
    const stored = JSON.parse(readFileSync(file, 'utf8'))
    expect(Object.keys(stored).sort()).toEqual(['autoClean', 'pluginsTab', 'sidebarEntry'])
  })
})
