import type { DshClientKitModule } from '../shared/module'
import type { SettingsApi } from './api'
import type { LayoutApi } from './dsh'
import { statusPanelModule } from './modules/status-panel'
import { sidebarEntryModule } from './modules/sidebar-entry'

/** 客户端模块可用的服务（由内核注入）。 */
export interface ClientServices {
  api: SettingsApi
  getLayout(): LayoutApi | null
}

/**
 * client 模块的静态注册表——唯一「加一个 UI 功能就加一行」的数据文件。
 */
export function clientModules(services: ClientServices): DshClientKitModule[] {
  return [statusPanelModule(services), sidebarEntryModule(services)]
}
