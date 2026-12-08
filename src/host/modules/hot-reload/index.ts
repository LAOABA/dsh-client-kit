import { hotReload } from '../../hmr'
import { sendJson } from '../../http'
import { errorMessage, log } from '../../log'
import type { DshClientKitModule } from '../../../shared/module'
import type { PluginContextLike } from '../../types'
import type { ReloadResponse } from '../../../shared/types'

async function handleReload(ctx: PluginContextLike, req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
  void req
  try {
    const { required, result } = await hotReload(ctx)
    const warnings = Array.isArray(result?.warnings) ? result.warnings.length : 0
    const pending = Array.isArray(result?.pending) ? result.pending.length : 0
    const reason = typeof result?.restartReason === 'string' ? result.restartReason : null
    log(`hot reload completed: entries=${required.length} warnings=${warnings} pending=${pending}${reason === null ? '' : ` restart=${reason}`}`)
    const body: ReloadResponse = { ok: true, entries: required.length, warnings, pending, restartReason: reason }
    sendJson(res, 200, body)
  } catch (error) {
    const message = errorMessage(error)
    log(`hot reload failed: ${message}`)
    sendJson(res, 500, { ok: false, error: message })
  }
}

/** 热重载模块：POST /reload。仅在 HMR 可用时激活。 */
export function hotReloadModule(ctx: PluginContextLike): DshClientKitModule {
  return {
    id: 'hot-reload',
    resource: { routes: 1 },
    routes: [{ path: '/reload', method: 'POST', action: true, handler: (req, res) => handleReload(ctx, req, res) }],
  }
}
