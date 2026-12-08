import type { DshClientKitModule, Disposer, SlotDecl } from '../../shared/module'
import { createSettingsApi, type SettingsApi } from '../api'
import type { ClientContext, LayoutApi, SlotEntryOptions, SlotOwner } from '../dsh'
import { clientModules, type ClientServices } from '../registry'

const CLEANUP_KEY = '__dshClientKitCleanup__'
type CleanupWindow = Window & { [K in typeof CLEANUP_KEY]?: () => void }

function asDisposer(value: Disposer | void): Disposer {
  return typeof value === 'function' ? value : () => {}
}

function registerSlot(ctx: ClientContext, options: SlotEntryOptions, decl: SlotDecl): Disposer {
  try {
    return asDisposer(ctx.slots.register(options, (owner?: SlotOwner) => decl.render(owner)))
  } catch (error) {
    console.warn('[dsh-client-kit] slot registration failed:', options.name, error)
    return () => {}
  }
}

function optionsOf(decl: SlotDecl): SlotEntryOptions {
  return { name: decl.name, id: decl.id, key: decl.key, order: decl.order, label: decl.label }
}

interface Pending {
  decl: SlotDecl
  ready: boolean
  dispose: Disposer | null
}

/**
 * 客户端内核：接管 window 上的旧清理钩子、创建共享设置源、按模块声明的 slot 注册并随设置联动。
 * 模块不直接碰 ctx.slots——只声明 slot；内核负责 inject 门控与启停同步。
 */
export function bootClient(ctx: ClientContext): void {
  const holder = window as CleanupWindow
  const previous = holder[CLEANUP_KEY]
  if (typeof previous === 'function') {
    try {
      previous()
    } catch {
      // 旧模块可能已部分卸载
    }
  }

  const pendings: Pending[] = []
  let layout: LayoutApi | null = null
  let disposed = false

  const api = createSettingsApi(() => syncAll())
  const services: ClientServices = { api, getLayout: () => layout }

  function apply(pending: Pending): void {
    const enabled = pending.decl.enabled ? pending.decl.enabled(api.get() as unknown as Readonly<Record<string, boolean>>) : true
    if (enabled && pending.dispose === null) {
      pending.dispose = registerSlot(ctx, optionsOf(pending.decl), pending.decl)
    } else if (!enabled && pending.dispose !== null) {
      const stop = pending.dispose
      pending.dispose = null
      pending.decl.onDisable?.()
      stop()
    }
  }

  function syncAll(): void {
    if (disposed) return
    for (const pending of pendings) if (pending.ready) apply(pending)
  }

  for (const module of clientModules(services)) {
    for (const decl of module.slots ?? []) {
      const pending: Pending = { decl, ready: decl.inject === undefined, dispose: null }
      pendings.push(pending)
      if (decl.inject !== undefined) {
        ctx.slots.inject(decl.inject, () => {
          pending.ready = true
          apply(pending)
        })
      } else {
        apply(pending)
      }
    }
  }

  function cleanup(): void {
    if (disposed) return
    disposed = true
    for (let index = pendings.length - 1; index >= 0; index -= 1) {
      const pending = pendings[index]
      if (pending.dispose !== null) {
        const stop = pending.dispose
        pending.dispose = null
        stop()
      }
    }
    const win = window as CleanupWindow
    if (win[CLEANUP_KEY] === cleanup) delete win[CLEANUP_KEY]
  }

  holder[CLEANUP_KEY] = cleanup
  ctx.inject(['layout'], (scoped) => {
    layout = scoped.layout ?? null
  })
  ctx.effect(() => () => cleanup(), 'dsh-client-kit: entries')
  void api.refresh().catch(() => {})
}
