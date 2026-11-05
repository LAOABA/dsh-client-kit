import { createSettingsApi, type SettingsApi } from './api'
import { CookieIcon } from './components/CookieIcon'
import { PanelView } from './components/Panel'
import type { ClientContext, Disposer, LayoutApi, SlotOwner } from './dsh'

const PACKAGE_NAME = 'dsh-client-kit'
const PANEL_ID = 'dsh-client-kit'
const PANEL_LABEL = '客户端工具箱'

function asDisposer(value: Disposer | void): Disposer {
  return typeof value === 'function' ? value : () => {}
}

export const name = PACKAGE_NAME
export const inject = ['slots']

export function apply(ctx: ClientContext): void {
  let tabReady = false
  let sidebarReady = false
  let tabDispose: Disposer | null = null
  let rowDispose: Disposer | null = null
  let panelDispose: Disposer | null = null
  let layout: LayoutApi | null = null

  const api: SettingsApi = createSettingsApi(() => {
    syncTab()
    syncSidebar()
  })

  function syncTab(): void {
    if (!tabReady) return
    if (api.get().pluginsTab) {
      if (tabDispose === null) {
        tabDispose = asDisposer(ctx.slots.register({
          name: 'plugins.tab',
          id: PANEL_ID,
          order: 20,
          label: PANEL_LABEL,
        }, () => <PanelView api={api} />))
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
    if (!sidebarReady) return
    if (!api.get().sidebarEntry) {
      unregisterSidebar()
      return
    }
    if (panelDispose === null) {
      panelDispose = asDisposer(ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        label: PANEL_LABEL,
      }, () => (
        <div style={{ padding: '4px 2px 24px' }}>
          <PanelView api={api} compact />
        </div>
      )))
    }
    if (rowDispose === null) {
      rowDispose = asDisposer(ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 5,
        label: PANEL_LABEL,
      }, (owner: SlotOwner = {}) => (
        <CookieIcon size={owner.size ?? 16} active={owner.active === true} />
      )))
    }
  }

  // 已安装页：bundle 详情里的「配置」直接渲染同一块面板。
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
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

  ctx.effect(() => () => {
    if (tabDispose !== null) {
      const stop = tabDispose
      tabDispose = null
      stop()
    }
    unregisterSidebar()
  }, 'dsh-client-kit: entries')

  void api.refresh().catch(() => {})
}
