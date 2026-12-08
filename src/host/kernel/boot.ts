import type { DshClientKitModule } from '../../shared/module'
import { errorMessage, log } from '../log'
import { runtime } from '../runtime'
import type { WebServerLike } from '../types'
import { createRoutePipeline, type RouteEntry } from './pipeline'
import { createHostScope, type HostScope, type HostScopeServices } from './scope'

export interface BootOptions {
  modules: readonly DshClientKitModule[]
  isEnabled?(module: DshClientKitModule): boolean
}

export interface BootResult {
  /** webServer 就绪后调用：挂载各模块（路由 / maxHeaderSize 等）。 */
  mount(webServer: WebServerLike): void
  dispose(): void
  activeCount(): number
}

/** host 内核：按静态注册表激活模块，scope 记录副作用，dispose 逆序释放。 */
export function bootHost(o: BootOptions): BootResult {
  const state = runtime().modules
  state.clear()
  const scopes: HostScope[] = []
  const scopeById = new Map<string, HostScope>()
  const routesByModule = new Map<string, NonNullable<DshClientKitModule['routes']>>()
  const active: DshClientKitModule[] = []
  const statusMap = new Map<string, () => unknown>()
  const pipeline = createRoutePipeline()
  const isEnabled = o.isEnabled ?? (() => true)
  const seen = new Set<string>()
  let disposeRoutes: (() => void) | null = null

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

    const routes: RouteEntry['decl'][] = []
    routesByModule.set(id, routes)
    const services: HostScopeServices = {
      route(decl) {
        routes.push(decl)
        return () => {
          const i = routes.indexOf(decl)
          if (i !== -1) routes.splice(i, 1)
        }
      },
      patch: (_name, install) => install(),
      status(field, read) {
        if (statusMap.has(field)) throw new Error(`duplicate status field ${field}`)
        statusMap.set(field, read)
        return () => statusMap.delete(field)
      },
    }

    const scope = createHostScope({ id, generation: 1, services })
    scopes.push(scope)
    scopeById.set(id, scope)
    try {
      const result = module.setup?.(scope)
      if (result !== undefined && typeof (result as { then?: unknown }).then === 'function') {
        log(`[${id}] setup must be synchronous`)
        scope.fail('async setup')
      }
      if (scope.failed) {
        state.set(id, 'failed')
        continue
      }
      state.set(id, 'active')
      active.push(module)
    } catch (error) {
      log(`[${id}] ${errorMessage(error)}`)
      scope.fail(error)
      state.set(id, 'failed')
    }
  }

  let done = false
  return {
    mount(webServer) {
      const entries: RouteEntry[] = []
      for (const module of active) {
        const scope = scopeById.get(module.id) as HostScope
        if (module.mount !== undefined) {
          scope.effect(() => module.mount?.(webServer, scope), `mount:${module.id}`)
        }
        for (const decl of [...(routesByModule.get(module.id) ?? []), ...(module.routes ?? [])]) {
          entries.push({ decl, scope })
        }
      }
      if (entries.length > 0) disposeRoutes = pipeline.register(webServer, entries)
    },
    dispose() {
      if (done) return
      done = true
      if (disposeRoutes !== null) disposeRoutes()
      for (let i = scopes.length - 1; i >= 0; i -= 1) {
        scopes[i].dispose()
        state.set(scopes[i].id, 'disposed')
      }
      scopes.length = 0
      statusMap.clear()
    },
    activeCount() {
      let n = 0
      for (const value of state.values()) if (value === 'active') n += 1
      return n
    },
  }
}
