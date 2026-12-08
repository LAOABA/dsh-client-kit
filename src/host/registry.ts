import type { DshClientKitModule } from '../shared/module'
import type { PluginContextLike } from './types'
import { bootstrapModule } from './modules/bootstrap'
import { cookieGuardModule } from './modules/cookie-guard'
import { headerLimitModule } from './modules/header-limit'
import { statusModule } from './modules/status'
import { settingsModule } from './modules/settings'
import { hotReloadModule } from './modules/hot-reload'
import { restartModule } from './modules/restart'

/**
 * host 模块的静态注册表——**唯一「每加一个功能就加一行」的数据文件**。
 *
 * 顺序即激活顺序：bootstrap 必须最先（加载设置）。
 * 新增功能：在 modules/ 下新建目录并导出 DshClientKitModule，然后在这里加一行。
 */
export function hostModules(ctx: PluginContextLike): DshClientKitModule[] {
  return [
    bootstrapModule(ctx),
    cookieGuardModule(),
    headerLimitModule(),
    statusModule(ctx),
    settingsModule(),
    hotReloadModule(ctx),
    restartModule(),
  ]
}
