import type { Disposer, ModuleScope, RouteDecl } from '../../shared/module'
import { errorMessage, log } from '../log'
import { runtime } from '../runtime'

export interface HostScopeServices {
  route(decl: RouteDecl, scope: ModuleScope): Disposer
  patch(name: 'http.writeHead' | 'server.maxHeaderSize', install: () => Disposer): Disposer
  status(field: string, read: () => unknown): Disposer
}

export interface HostScopeOptions {
  id: string
  generation: number
  services: HostScopeServices
}

export interface HostScope extends ModuleScope {
  dispose(): void
  readonly failed: boolean
}

/** Scope 的 host 实现：所有副作用记入 disposers，dispose 时逆序幂等释放。 */
export function createHostScope(o: HostScopeOptions): HostScope {
  const list: Array<{ label: string; dispose: Disposer }> = []
  const provided = new Map<string, unknown>()
  const subs = new Set<() => void>()
  let disposed = false
  let isFailed = false

  const safe = (d: Disposer, label: string): void => {
    try {
      d()
    } catch (error) {
      log(`dispose ${label} failed: ${errorMessage(error)}`)
    }
  }
  const push = (label: string, dispose: Disposer): Disposer => {
    if (disposed) {
      safe(dispose, label)
      return () => {}
    }
    const entry = { label, dispose }
    list.push(entry)
    return () => {
      const i = list.indexOf(entry)
      if (i === -1) return
      list.splice(i, 1)
      safe(dispose, label)
    }
  }

  const scope: HostScope = {
    id: o.id,
    generation: o.generation,
    get failed() {
      return isFailed
    },
    settings: {
      get: <T>(key: string) => (runtime().settings as unknown as Record<string, unknown>)[key] as T,
      all: () => ({ ...runtime().settings }) as unknown as Readonly<Record<string, boolean>>,
      subscribe(listener: () => void) {
        subs.add(listener)
        return () => subs.delete(listener)
      },
    },
    service: <T>(name: string) => (provided.has(name) ? (provided.get(name) as T) : null),
    provide<T>(name: string, value: T) {
      provided.set(name, value)
      return push(`provide:${name}`, () => {
        if (provided.get(name) === value) provided.delete(name)
      })
    },
    patch: (name, install) => push(`patch:${name}`, o.services.patch(name, install)),
    route: (decl) => push(`route:${decl.method} ${decl.path}`, o.services.route(decl, scope)),
    status: (field, read) => push(`status:${field}`, o.services.status(field, read)),
    slot: () => () => {},
    section: () => () => {},
    effect(setup, label) {
      const value = setup()
      return push(label ?? `effect:${o.id}`, typeof value === 'function' ? value : () => {})
    },
    log: (message) => log(`[${o.id}] ${message}`),
    fail(error) {
      isFailed = true
      log(`[${o.id}] failed: ${errorMessage(error)}`)
    },
    dispose() {
      if (disposed) return
      disposed = true
      subs.clear()
      for (let i = list.length - 1; i >= 0; i -= 1) safe(list[i].dispose, list[i].label)
      list.length = 0
      provided.clear()
    },
  }
  return scope
}
