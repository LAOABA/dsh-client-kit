import type { DshClientKitModule } from '../../shared/module'
import { errorMessage, log } from '../log'
import { runtime } from '../runtime'
import { createHostScope, type HostScope, type HostScopeServices } from './scope'

export interface BootOptions {
  modules: readonly DshClientKitModule[]
  services: HostScopeServices
  isEnabled?(module: DshClientKitModule): boolean
}

export interface BootResult {
  dispose: () => void
  activeCount: () => number
}

/** host 内核：按静态注册表激活模块，scope 记录副作用，dispose 逆序释放。 */
export function bootHost(o: BootOptions): BootResult {
  const state = runtime().modules
  state.clear()
  const scopes: HostScope[] = []
  const isEnabled = o.isEnabled ?? (() => true)
  const seen = new Set<string>()

  for (const module of o.modules) {
    const id = module.id
    if (seen.has(id)) {
      log(`duplicate module id "${id}" rejected`)
      state.set(id, 'failed')
      continue
    }
    seen.add(id)
    if (!isEnabled(module)) {
      state.set(id, 'disabled')
      continue
    }
    const scope = createHostScope({ id, generation: 1, services: o.services })
    scopes.push(scope)
    try {
      const result = module.setup?.(scope)
      if (result !== undefined && typeof (result as { then?: unknown }).then === 'function') {
        log(`[${id}] setup must be synchronous`)
        scope.fail('async setup')
      }
      state.set(id, scope.failed ? 'failed' : 'active')
    } catch (error) {
      log(`[${id}] ${errorMessage(error)}`)
      scope.fail(error)
      state.set(id, 'failed')
    }
  }

  let done = false
  return {
    dispose() {
      if (done) return
      done = true
      for (let i = scopes.length - 1; i >= 0; i -= 1) {
        scopes[i].dispose()
        state.set(scopes[i].id, 'disposed')
      }
      scopes.length = 0
    },
    activeCount() {
      let n = 0
      for (const v of state.values()) if (v === 'active') n += 1
      return n
    },
  }
}
