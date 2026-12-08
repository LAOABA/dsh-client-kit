import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { bootHost } from '../../src/host/kernel/boot'
import type { HostScopeServices } from '../../src/host/kernel/scope'
import { runtime } from '../../src/host/runtime'
import type { DshClientKitModule } from '../../src/shared/module'

const noopServices: HostScopeServices = {
  route() {
    return () => {}
  },
  patch(_name, install) {
    return install()
  },
}

function moduleOf(id: string, setup?: (scope: import('../../src/shared/module').ModuleScope) => void): DshClientKitModule {
  return { id, version: 1, title: id, side: 'host', setup }
}

beforeEach(() => {
  process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'client-kit-kernel-'))
  // 清掉上一轮可能残留的模块状态。
  runtime().modules.clear()
})

describe('host kernel', () => {
  it('activates modules and reports a count', () => {
    const boot = bootHost({ modules: [moduleOf('a'), moduleOf('b')], services: noopServices })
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
      services: noopServices,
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
      services: noopServices,
    })
    expect(runtime().modules.get('bad')).toBe('failed')
    expect(runtime().modules.get('good')).toBe('active')
    expect(boot.activeCount()).toBe(1)
  })

  it('rejects duplicate module ids', () => {
    bootHost({ modules: [moduleOf('dup'), moduleOf('dup')], services: noopServices })
    expect(runtime().modules.get('dup')).toBe('failed')
  })

  it('marks disabled modules without running setup', () => {
    let ran = false
    bootHost({
      modules: [moduleOf('off', () => { ran = true })],
      services: noopServices,
      isEnabled: () => false,
    })
    expect(ran).toBe(false)
    expect(runtime().modules.get('off')).toBe('disabled')
  })

  it('is idempotent on double dispose', () => {
    const boot = bootHost({ modules: [moduleOf('a')], services: noopServices })
    boot.dispose()
    boot.dispose()
    expect(boot.activeCount()).toBe(0)
  })
})
