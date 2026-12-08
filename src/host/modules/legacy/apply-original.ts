/**
 * 旧版（1.0）的 host 实现，原样保留，供 Phase 1–5 的 legacy 模块包裹，
 * 保证模块化拆分过程中行为完全不变。Phase 4 拆完后删除本文件。
 *
 * 与旧 index.ts 的唯一差异：不再导出 name/inject，apply 改名为 installOriginal。
 */
import { capabilitiesOf, isDesktopRuntime } from '../../capabilities'
import { hmrOf } from '../../hmr'
import { installWriteHeadGuard, restoreWriteHeadGuard } from '../../guard'
import { errorMessage, log } from '../../log'
import { MAX_HEADER_SIZE, runtime } from '../../runtime'
import { registerRoutes } from '../../routes'
import { loadSettings } from '../../settings'
import type { PluginContextLike, WebServerLike } from '../../types'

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

export function installOriginal(ctx: PluginContextLike): void {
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
