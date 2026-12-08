import { HOST_NAME } from '../shared/identity'
import { bootHost } from './kernel/boot'
import { hostModules } from './registry'
import { errorMessage, log } from './log'
import type { PluginContextLike, WebServerLike } from './types'

export const name = HOST_NAME
export const inject = ['webServer']

/** host 组合根：创建内核、注册模块、等 webServer 就绪后挂载；模块增删改 registry.ts。 */
export function apply(ctx: PluginContextLike): void {
  try {
    const boot = bootHost({ modules: hostModules(ctx) })

    ctx.inject?.(['webServer'], (webCtx) => {
      const webServer = webCtx.webServer
      try {
        if (webServer !== undefined && typeof webServer.register === 'function') {
          boot.mount(webServer as WebServerLike)
        } else {
          log('webServer.register is not available; action routes not registered')
        }
      } catch (error) {
        log(`mounting modules failed: ${errorMessage(error)}`)
      }
    })
    ctx.effect?.(() => () => boot.dispose(), 'client-kit: modules')
  } catch (error) {
    log(`plugin init failed: ${errorMessage(error)}`)
  }
}
