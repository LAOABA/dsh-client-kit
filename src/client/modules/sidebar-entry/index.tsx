import type { DshClientKitModule } from '../../../shared/module'
import { PACKAGE_NAME, PANEL_LABEL } from '../../../shared/identity'
import { CookieIcon } from '../../components/CookieIcon'
import { PanelView } from '../../components/Panel'
import type { ClientServices } from '../../registry'

/**
 * 侧栏入口模块：侧栏行（饼干图标）+ 对应的紧凑面板。
 * 设置关闭时先让宿主关闭当前面板，再注销行与面板，避免残留空面板。
 */
export function sidebarEntryModule({ api, getLayout }: ClientServices): DshClientKitModule {
  const close = (): void => {
    try {
      const info = getLayout()?.panelInfo?.getSnapshot?.() ?? null
      if (info?.activePanelId === PACKAGE_NAME) getLayout()?.selectPanel?.(null)
    } catch {
      // 面板已不可用时无需处理
    }
  }

  return {
    id: 'sidebar-entry',
    slots: [
      {
        name: 'main',
        key: PACKAGE_NAME,
        label: PANEL_LABEL,
        inject: 'sidebar.panellist',
        enabled: (settings) => settings.sidebarEntry === true,
        render: () => (
          <div style={{ padding: '4px 2px 24px' }}>
            <PanelView api={api} compact />
          </div>
        ),
      },
      {
        name: 'sidebar.panellist',
        id: PACKAGE_NAME,
        order: 5,
        label: PANEL_LABEL,
        inject: 'sidebar.panellist',
        enabled: (settings) => settings.sidebarEntry === true,
        onDisable: close,
        render: (owner) => (
          <CookieIcon size={typeof owner?.size === 'number' ? owner.size : 16} active={owner?.active === true} />
        ),
      },
    ],
  }
}
