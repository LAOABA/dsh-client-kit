import type { DshClientKitModule } from '../../../shared/module'
import { PACKAGE_NAME, PANEL_LABEL } from '../../../shared/identity'
import { PanelView } from '../../components/Panel'
import type { ClientServices } from '../../registry'

/**
 * 状态面板模块：负责插件页标签（可关闭）与已安装页的「配置」卡片。
 * 两处渲染同一个 PanelView，设置由 settings 服务驱动。
 */
export function statusPanelModule({ api }: ClientServices): DshClientKitModule {
  return {
    id: 'status-panel',
    slots: [
      {
        name: 'plugins.tab',
        id: PACKAGE_NAME,
        order: 20,
        label: PANEL_LABEL,
        inject: 'plugins.tab',
        enabled: (settings) => settings.pluginsTab !== false,
        render: () => <PanelView api={api} />,
      },
      {
        name: 'plugins.bundle.config',
        key: PACKAGE_NAME,
        inject: 'plugins.bundle.config',
        render: (owner) => (owner?.view === 'summary' ? null : <PanelView api={api} showHeader={false} />),
      },
    ],
  }
}
