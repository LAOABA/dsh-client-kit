import { capabilitiesOf, isDesktopRuntime } from './capabilities'
import { hmrOf } from './hmr'
import { installWriteHeadGuard, restoreWriteHeadGuard } from './guard'
import { errorMessage, log } from './log'
import { MAX_HEADER_SIZE, runtime } from './runtime'
import { registerRoutes } from './routes'
import { loadSettings } from './settings'
import type { PluginContextLike, WebServerLike } from './types'

export const name = 'client-kit'
export const inject = ['webServer']

/**
 * 把 HTTP 请求头上限提高到 1 MB，并记录原值以便卸载时还原。
 * 通过 runtime 记录 owner，HMR 后由新模块接管，旧模块的清理不会误还原。
 */
function raiseHeaderLimit(webServer: WebServerLike | undefined, owner: object): void {
  const server = webServer?.server
  if (server === undefined || server === null) {
    log('webServer.server is not available; header limit not raised')
    return
  }
  const previous = typeof server.maxHeaderSize === 'number' ? server.maxHeaderSize : undefined
  server.maxHeaderSize = MAX_HEADER_SIZE
  runtime().server = { server, previous, owner }
  log(`maxHeaderSize ${String(previous)} -> ${String(server.maxHeaderSize)}`)
}

function restoreHeaderLimit(owner: object): void {
  const state = runtime()
  const current = state.server
  if (current === null || current.owner !== owner) return
  if (current.server.maxHeaderSize === MAX_HEADER_SIZE) {
    current.server.maxHeaderSize = current.previous
  }
  state.server = null
}

export function apply(ctx: PluginContextLike): void {
  try {
    runtime().settings = loadSettings()
    const settings = runtime().settings
    log(
      `automatic cleanup ${settings.autoClean ? 'enabled' : 'disabled'} (pluginsTab=${settings.pluginsTab} sidebarEntry=${settings.sidebarEntry})`
      + `${hmrOf(ctx) === null ? ' (HMR unavailable)' : ''}`
      + ` (${isDesktopRuntime() ? 'desktop' : 'web'}, ${process.platform}, restart=${capabilitiesOf(ctx).restart ? 'yes' : 'no'})`,
    )

    const owner = {}
    installWriteHeadGuard(owner)
    ctx.effect?.(() => () => restoreWriteHeadGuard(owner), 'client-kit: writeHead guard')

    ctx.inject?.(['webServer'], (webCtx) => {
      const webServer = webCtx.webServer
      try {
        raiseHeaderLimit(webServer, owner)
      } catch (error) {
        log(`raising header limit failed: ${errorMessage(error)}`)
      }

      if (webServer === undefined || typeof webServer.register !== 'function') {
        log('webServer.register is not available; action routes not registered')
        return
      }
      const disposeRoutes = registerRoutes(webServer, ctx)
      webCtx.effect?.(() => () => {
        restoreHeaderLimit(owner)
        disposeRoutes()
      }, 'client-kit: action routes')
    })
  } catch (error) {
    log(`plugin init failed: ${errorMessage(error)}`)
  }
}
