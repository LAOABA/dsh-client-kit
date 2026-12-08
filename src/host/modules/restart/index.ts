import { sendJson } from '../../http'
import { errorMessage, log } from '../../log'
import { restartApp } from '../../restart'
import type { DshClientKitModule } from '../../../shared/module'
import type { IncomingMessage, ServerResponse } from 'node:http'

async function handleRestart(req: IncomingMessage, res: ServerResponse): Promise<void> {
  void req
  try {
    restartApp()
  } catch (error) {
    const message = errorMessage(error)
    log(`restart scheduling failed: ${message}`)
    sendJson(res, 501, { ok: false, error: message })
    return
  }
  sendJson(res, 200, { ok: true })
}

/** 重启模块：POST /restart。仅在桌面运行时（支持自动重启）时才有意义。 */
export function restartModule(): DshClientKitModule {
  return {
    id: 'restart',
    resource: { routes: 1 },
    routes: [{ path: '/restart', method: 'POST', action: true, handler: (req, res) => handleRestart(req, res) }],
  }
}
