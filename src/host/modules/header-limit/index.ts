import { errorMessage, log } from '../../log'
import { MAX_HEADER_SIZE, runtime } from '../../runtime'
import type { DshClientKitModule, ModuleScope } from '../../../shared/module'
import type { WebServerLike } from '../../types'

/**
 * 请求头上限模块：把 webServer.server.maxHeaderSize 提到 1 MB，
 * 卸载时按 owner + 原值还原；owner 记在 runtime().server 上供 HMR 接管。
 */
export function headerLimitModule(): DshClientKitModule {
  return {
    id: 'header-limit',
    resource: { patches: 1 },
    mount(webServer: unknown, scope: ModuleScope): () => void {
      const server = (webServer as WebServerLike | undefined)?.server
      if (server === undefined || server === null) {
        log('webServer.server is not available; header limit not raised')
        return () => {}
      }
      try {
        const owner = scope as object
        const previous = typeof server.maxHeaderSize === 'number' ? server.maxHeaderSize : undefined
        server.maxHeaderSize = MAX_HEADER_SIZE
        runtime().server = { server, previous, owner }
        log(`maxHeaderSize ${String(previous)} -> ${String(server.maxHeaderSize)}`)
        return () => {
          const state = runtime()
          const current = state.server
          if (current === null || current.owner !== owner) return
          if (current.server.maxHeaderSize === MAX_HEADER_SIZE) current.server.maxHeaderSize = current.previous
          state.server = null
        }
      } catch (error) {
        log(`raising header limit failed: ${errorMessage(error)}`)
        return () => {}
      }
    },
  }
}
