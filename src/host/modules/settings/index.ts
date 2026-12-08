import type { IncomingMessage, ServerResponse } from 'node:http'
import { readJsonBody, sendJson } from '../../http'
import { errorMessage, log } from '../../log'
import { runtime } from '../../runtime'
import { saveSettings } from '../../settings'
import type { DshClientKitModule } from '../../../shared/module'
import type { Settings } from '../../../shared/types'
import { SETTING_KEYS } from '../../../shared/types'

function settingsBody() {
  const { autoClean, pluginsTab, sidebarEntry } = runtime().settings
  return { ok: true as const, autoClean, pluginsTab, sidebarEntry }
}

async function handleSettings(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') {
    sendJson(res, 200, settingsBody())
    return
  }

  let payload: Record<string, unknown> = {}
  try {
    const type = String(req.headers['content-type'] ?? '')
    if (type.includes('application/json')) payload = await readJsonBody(req)
  } catch (error) {
    sendJson(res, 400, { ok: false, error: errorMessage(error) })
    return
  }

  // 兼容旧版客户端：设置也可以直接放在查询串里。
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`)
    for (const key of SETTING_KEYS) {
      const value = url.searchParams.get(key)
      if (value === '0' || value === '1') payload[key] = value === '1'
    }
  } catch {
    // 查询串解析失败时只使用 JSON 载荷
  }

  const current = runtime().settings
  const next: Settings = { ...current }
  let changed = false
  for (const key of SETTING_KEYS) {
    const value = payload[key]
    if (typeof value !== 'boolean') continue
    if (next[key] !== value) changed = true
    next[key] = value
  }
  if (!changed) {
    sendJson(res, 400, { ok: false, error: 'no known setting provided' })
    return
  }
  if (!next.pluginsTab && !next.sidebarEntry) {
    sendJson(res, 400, { ok: false, error: '标签页入口和侧栏入口至少保留一个' })
    return
  }
  if (!saveSettings(next)) {
    sendJson(res, 500, { ok: false, error: 'saving settings failed' })
    return
  }
  runtime().settings = next
  log(`settings saved: autoClean=${next.autoClean} pluginsTab=${next.pluginsTab} sidebarEntry=${next.sidebarEntry}`)
  sendJson(res, 200, settingsBody())
}

/** 设置模块：GET/POST /settings，含旧版查询串兼容与「至少保留一个入口」约束。 */
export function settingsModule(): DshClientKitModule {
  return {
    id: 'settings',
    resource: { routes: 1 },
    routes: [
      { path: '/settings', method: 'GET', handler: (req, res) => handleSettings(req, res) },
      { path: '/settings', method: 'POST', action: true, handler: (req, res) => handleSettings(req, res) },
    ],
  }
}
