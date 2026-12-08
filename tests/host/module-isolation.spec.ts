import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { bootHost } from '../../src/host/kernel/boot'
import { runtime } from '../../src/host/runtime'
import type { DshClientKitModule } from '../../src/shared/module'
import type { RouteHandler, WebServerLike } from '../../src/host/types'

function fakeWebServer(routes: Map<string, RouteHandler>): WebServerLike {
  return {
    register({ path, handler }) {
      routes.set(path, handler)
      return () => routes.delete(path)
    },
  }
}

function routeModule(id: string, path: string): DshClientKitModule {
  return { id, routes: [{ path, method: 'GET', handler: (_req, res) => { res.end() } }] }
}

beforeEach(() => {
  process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'client-kit-isolation-'))
  runtime().modules.clear()
})

describe('module isolation', () => {
  it('two generations do not duplicate routes', () => {
    const routes = new Map<string, RouteHandler>()
    const web = fakeWebServer(routes)
    const bootA = bootHost({ modules: [routeModule('m', '/x')] })
    bootA.mount(web)
    expect([...routes.keys()]).toEqual(['/dsh-client-kit/x'])
    bootA.dispose()

    const bootB = bootHost({ modules: [routeModule('m', '/x')] })
    bootB.mount(web)
    expect([...routes.keys()]).toEqual(['/dsh-client-kit/x'])
    bootB.dispose()
  })

  it('a module failure leaves other modules active and registered', () => {
    const routes = new Map<string, RouteHandler>()
    const web = fakeWebServer(routes)
    const broken: DshClientKitModule = {
      id: 'broken',
      setup() {
        throw new Error('nope')
      },
      routes: [{ path: '/broken', method: 'GET', handler: (_req, res) => { res.end() } }],
    }
    const boot = bootHost({ modules: [broken, routeModule('ok', '/ok')] })
    boot.mount(web)
    expect([...routes.keys()]).toEqual(['/dsh-client-kit/ok'])
    expect(runtime().modules.get('broken')).toBe('failed')
    expect(runtime().modules.get('ok')).toBe('active')
    boot.dispose()
  })

  it('disposing one generation removes exactly its routes', () => {
    const routes = new Map<string, RouteHandler>()
    const web = fakeWebServer(routes)
    const boot = bootHost({ modules: [routeModule('a', '/a'), routeModule('b', '/b')] })
    boot.mount(web)
    expect([...routes.keys()].sort()).toEqual(['/dsh-client-kit/a', '/dsh-client-kit/b'])
    boot.dispose()
    expect([...routes.keys()]).toEqual([])
  })
})
