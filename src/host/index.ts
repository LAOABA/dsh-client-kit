import { HOST_NAME } from '../shared/identity'
import { bootHost } from './kernel/boot'
import { hostModules } from './registry'
import { errorMessage, log } from './log'
import type { PluginContextLike } from './types'

export const name = HOST_NAME
export const inject = ['webServer']

/** host 组合根：只创建内核、注册模块、挂卸载兜底；模块增删改 registry.ts。 */
export function apply(ctx: PluginContextLike): void {
  try {
    const boot = bootHost({
      modules: hostModules(ctx),
      services: {
        route(decl) {
          log(`[kernel] route ${decl.method} ${decl.path} before Phase 2`)
          return () => {}
        },
        patch: (_name, install) => install(),
      },
    })
    ctx.effect?.(() => () => boot.dispose(), 'client-kit: modules')
  } catch (error) {
    log(`plugin init failed: ${errorMessage(error)}`)
  }
}
