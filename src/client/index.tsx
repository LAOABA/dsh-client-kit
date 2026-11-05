import { createSettingsApi, type SettingsApi } from './api'
import { CookieIcon } from './components/CookieIcon'
import { PanelView } from './components/Panel'
import type { ClientContext, Disposer, LayoutApi, SlotEntryOptions, SlotOwner } from './dsh'

const PACKAGE_NAME = 'dsh-client-kit'
const PANEL_ID = 'dsh-client-kit'
const PANEL_LABEL = '客户端工具箱'

type CleanupWindow = Window & { __dshClientKitCleanup__?: () => void }

function asDisposer(value: Disposer | void): Disposer {
  return typeof value === 'function' ? value : () => {}
}

/** 注册失败只记录警告，不能让整个客户端条目导入失败。 */
function registerSlot(
  ctx: ClientContext,
  options: SlotEntryOptions,
  component: Parameters<ClientContext['slots']['register']>[1],
): Disposer {
  try {
    return asDisposer(ctx.slots.register(options, component))
  } catch (error) {
    console.warn('[dsh-client-kit] slot registration failed:', options.name, error)
    return () => {}
  }
}

/**
 * 客户端 HMR 可能直接替换模块而不调用旧的 effect 清理。
 * 用 window 上的钩子先拆卸上一份注册，避免重复入口导致激活失败。
 */
function takeOverCleanup(): void {
  const holder = window as CleanupWindow
  const previous = holder.__dshClientKitCleanup__
  if (typeof previous !== 'function') return
  try {
    previous()
  } catch {
    // 旧模块可能已经部分卸载
  }
}

export const name = PACKAGE_NAME
export const inject = ['slots']

export function apply(ctx: ClientContext): void {
  takeOverCleanup()

  let tabReady = false
  let sidebarReady = false
  let tabDispose: Disposer | null = null
  let rowDispose: Disposer | null = null
  let panelDispose: Disposer | null = null
  let layout: LayoutApi | null = null
  let disposed = false

  const api: SettingsApi = createSettingsApi(() => {
    syncTab()
    syncSidebar()
  })

  function syncTab(): void {
    if (!tabReady || disposed) return
    if (api.get().pluginsTab) {
      if (tabDispose === null) {
        tabDispose = registerSlot(ctx, {
          name: 'plugins.tab',
          id: PANEL_ID,
          order: 20,
          label: PANEL_LABEL,
        }, () => <PanelView api={api} />)
      }
      return
    }
    if (tabDispose !== null) {
      const stop = tabDispose
      tabDispose = null
      stop()
    }
  }

  function unregisterSidebar(): void {
    try {
      const info = layout?.panelInfo?.getSnapshot?.() ?? null
      if (info?.activePanelId === PANEL_ID && typeof layout?.selectPanel === 'function') {
        layout.selectPanel(null)
      }
    } catch {
      // 面板已经不可用时无需额外处理
    }
    if (rowDispose !== null) {
      const stop = rowDispose
      rowDispose = null
      stop()
    }
    if (panelDispose !== null) {
      const stop = panelDispose
      panelDispose = null
      stop()
    }
  }

  function syncSidebar(): void {
    if (!sidebarReady || disposed) return
    if (!api.get().sidebarEntry) {
      unregisterSidebar()
      return
    }
    if (panelDispose === null) {
      panelDispose = registerSlot(ctx, {
        name: 'main',
        key: PANEL_ID,
        label: PANEL_LABEL,
      }, () => (
        <div style={{ padding: '4px 2px 24px' }}>
          <PanelView api={api} compact />
        </div>
      ))
    }
    if (rowDispose === null) {
      rowDispose = registerSlot(ctx, {
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 5,
        label: PANEL_LABEL,
      }, (owner: SlotOwner = {}) => (
        <CookieIcon size={owner.size ?? 16} active={owner.active === true} />
      ))
    }
  }

  function cleanup(): void {
    if (disposed) return
    disposed = true
    if (tabDispose !== null) {
      const stop = tabDispose
      tabDispose = null
      stop()
    }
    unregisterSidebar()
    const holder = window as CleanupWindow
    if (holder.__dshClientKitCleanup__ === cleanup) delete holder.__dshClientKitCleanup__
  }

  const holder = window as CleanupWindow
  holder.__dshClientKitCleanup__ = cleanup

  // 已安装页：bundle 详情里的「配置」直接渲染同一块面板。
  ctx.slots.inject('plugins.bundle.config', () => registerSlot(ctx, {
    name: 'plugins.bundle.config',
    key: PACKAGE_NAME,
  }, (owner: SlotOwner = {}) => (owner.view === 'summary' ? null : <PanelView api={api} showHeader={false} />)))

  // 插件页标签：可关闭，状态由服务端持久化。
  ctx.slots.inject('plugins.tab', () => {
    tabReady = true
    syncTab()
  })

  // 侧栏入口：只有宿主声明 sidebar.panellist 时才注册行和对应面板。
  ctx.slots.inject('sidebar.panellist', () => {
    sidebarReady = true
    syncSidebar()
  })

  ctx.inject(['layout'], (scoped) => {
    layout = scoped.layout ?? null
  })

  ctx.effect(() => () => cleanup(), 'dsh-client-kit: entries')

  void api.refresh().catch(() => {})
}
