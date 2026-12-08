import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { bootHost } from '../../src/host/kernel/boot'
import { runtime } from '../../src/host/runtime'
import type { DshClientKitModule, ModuleScope } from '../../src/shared/module'
import type { RouteHandler, WebServerLike } from '../../src/host/types'

function moduleOf(id: string, setup?: (scope: ModuleScope) => void, extra?: Partial<DshClientKitModule>): DshClientKitModule {
  return { id, version: 1, title: id, side: 'host', setup, ...extra }
}

beforeEach(() => {
  process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'client-kit-kernel-'))
  runtime().modules.clear()
})

describe('host kernel', () => {
  it('activates modules and reports a count', () => {
    const boot = bootHost({ modules: [moduleOf('a'), moduleOf('b')] })
    expect(boot.activeCount()).toBe(2)
    expect(runtime().modules.get('a')).toBe('active')
  })

  it('disposes effects in reverse order and returns to zero', () => {
    const order: string[] = []
    const boot = bootHost({
      modules: [
        moduleOf('a', (scope) => scope.effect(() => () => order.push('a'))),
        moduleOf('b', (scope) => scope.effect(() => () => order.push('b'))),
      ],
    })
    boot.dispose()
    expect(order).toEqual(['b', 'a'])
    expect(boot.activeCount()).toBe(0)
    expect(runtime().modules.get('a')).toBe('disposed')
  })

  it('isolates a throwing module as failed without affecting others', () => {
    const boot = bootHost({
      modules: [
        moduleOf('bad', () => {
          throw new Error('boom')
        }),
        moduleOf('good'),
      ],
    })
    expect(runtime().modules.get('bad')).toBe('failed')
    expect(runtime().modules.get('good')).toBe('active')
    expect(boot.activeCount()).toBe(1)
  })

  it('rejects duplicate module ids', () => {
    bootHost({ modules: [moduleOf('dup'), moduleOf('dup')] })
    expect(runtime().modules.get('dup')).toBe('failed')
  })

  it('marks disabled modules without running setup', () => {
    let ran = false
    bootHost({ modules: [moduleOf('off', () => { ran = true })], isEnabled: () => false })
    expect(ran).toBe(false)
    expect(runtime().modules.get('off')).toBe('disabled')
  })

  it('is idempotent on double dispose', () => {
    const boot = bootHost({ modules: [moduleOf('a')] })
    boot.dispose()
    boot.dispose()
    expect(boot.activeCount()).toBe(0)
  })

  it('heals a stale runtime object missing new fields (upgrade from 1.x)', () => {
    // 1.x 留在 globalThis 上的 runtime 对象没有 modules 字段；复用后不能让新代码崩溃。
    const key = Symbol.for('dsh-client-kit.runtime')
    ;(globalThis as Record<symbol, unknown>)[key] = {
      settings: { autoClean: true, pluginsTab: true, sidebarEntry: false },
      guard: null,
      server: null,
    }
    expect(() => bootHost({ modules: [moduleOf('a')] })).not.toThrow()
    expect(runtime().modules.get('a')).toBe('active')
    delete (globalThis as Record<symbol, unknown>)[key]
  })

  it('registers declarative routes onto the web server on mount', () => {
    const routes = new Map<string, RouteHandler>()
    const webServer: WebServerLike = {
      register({ path, handler }) {
        routes.set(path, handler)
        return () => routes.delete(path)
      },
    }
    const boot = bootHost({
      modules: [
        moduleOf('m', undefined, {
          routes: [{ path: '/ping', method: 'GET', handler: (_req, res) => { res.end('pong') } }],
        }),
      ],
    })
    boot.mount(webServer)
    expect([...routes.keys()]).toEqual(['/dsh-client-kit/ping'])
  })
})
