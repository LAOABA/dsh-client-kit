import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { callRoute } from '../helpers'
import type { RouteHandler, ScopedContextLike } from '../../src/host/types'

describe('legacy settings migration', () => {
  it('migrates cookie-guard settings on first start', async () => {
    const home = mkdtempSync(join(tmpdir(), 'client-kit-migration-'))
    process.env.DSH_HOME = home
    mkdirSync(join(home, 'cookie-guard'), { recursive: true })
    writeFileSync(join(home, 'cookie-guard', 'settings.json'), JSON.stringify({
      autoClean: false,
      pluginsTab: false,
      sidebarEntry: true,
    }))

    const routes = new Map<string, RouteHandler>()
    const webServer = {
      server: { maxHeaderSize: 16384 },
      register({ path, handler }: { path: string; handler: RouteHandler }) {
        routes.set(path, handler)
        return () => routes.delete(path)
      },
    }
    const mod = await import('../../src/host/index')
    mod.apply({
      get() {
        return undefined
      },
      inject(services: string[], callback: (scoped: ScopedContextLike) => void) {
        if (!services.includes('webServer')) return
        callback({
          webServer,
          effect(setup: () => (() => void) | void) {
            setup()
          },
        })
      },
      effect(setup: () => (() => void) | void) {
        setup()
      },
    })

    const status = await callRoute(routes.get('/dsh-client-kit/status') as RouteHandler)
    expect(status.json).toMatchObject({ autoClean: false, pluginsTab: false, sidebarEntry: true })

    const target = join(home, 'client-kit', 'settings.json')
    expect(existsSync(target)).toBe(true)
    expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual({
      autoClean: false,
      pluginsTab: false,
      sidebarEntry: true,
    })
    delete process.env.DSH_HOME
  })
})
