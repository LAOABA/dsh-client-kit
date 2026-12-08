import { capabilitiesOf, isDesktopRuntime } from '../../capabilities'
import { hmrOf } from '../../hmr'
import { log } from '../../log'
import { runtime } from '../../runtime'
import { loadSettings } from '../../settings'
import type { DshClientKitModule } from '../../../shared/module'
import type { PluginContextLike } from '../../types'
import { PACKAGE_NAME } from '../../../shared/identity'

/**
 * 启动引导：最先激活，把设置载入 runtime()（后续模块与 writeHead 守卫都读它），
 * 并打印一行启动摘要。必须排在 registry 最前面。
 */
export function bootstrapModule(ctx: PluginContextLike): DshClientKitModule {
  return {
    id: 'bootstrap',
    version: 1,
    title: PACKAGE_NAME,
    side: 'host',
    setup(): void {
      runtime().settings = loadSettings()
      const settings = runtime().settings
      log(
        `automatic cleanup ${settings.autoClean ? 'enabled' : 'disabled'} (pluginsTab=${settings.pluginsTab} sidebarEntry=${settings.sidebarEntry})`
        + `${hmrOf(ctx) === null ? ' (HMR unavailable)' : ''}`
        + ` (${isDesktopRuntime() ? 'desktop' : 'web'}, ${process.platform}, restart=${capabilitiesOf(ctx).restart ? 'yes' : 'no'})`,
      )
    },
  }
}
