import { capabilitiesOf } from '../../capabilities'
import { cookieState } from '../../cookies'
import { sendJson } from '../../http'
import { currentMaxHeaderSize, runtime } from '../../runtime'
import type { DshClientKitModule } from '../../../shared/module'
import type { PluginContextLike } from '../../types'
import type { StatusResponse } from '../../../shared/types'

function statusOf(ctx: PluginContextLike, req: Parameters<typeof cookieState>[0]): StatusResponse {
  return {
    ok: true,
    ...cookieState(req, currentMaxHeaderSize()),
    ...runtime().settings,
    capabilities: capabilitiesOf(ctx),
  }
}

/** 状态模块：GET /status，汇总 Cookie 概况、设置与运行能力。 */
export function statusModule(ctx: PluginContextLike): DshClientKitModule {
  return {
    id: 'status',
    resource: { routes: 1 },
    routes: [{ path: '/status', method: 'GET', handler: (req, res) => sendJson(res, 200, statusOf(ctx, req)) }],
  }
}
