import type { HmrLike, HmrResultLike, LoaderLike, PluginContextLike } from './types'

const SELF_ENTRY_ID = 'dsh-client-kit'

/** HMR 服务由 HMR 插件提供；未启用时返回 null，客户端会退回「重启」。 */
export function hmrOf(ctx: PluginContextLike): HmrLike | null {
  try {
    const hmr = typeof ctx.get === 'function' ? ctx.get('hmr') : undefined
    if (hmr === null || typeof hmr !== 'object') return null
    const candidate = hmr as Partial<HmrLike>
    if (typeof candidate.reconcileProfile !== 'function' || typeof candidate.runExclusive !== 'function') return null
    return candidate as HmrLike
  } catch {
    return null
  }
}

/** 当前正在运行的 Loader 条目；排除本插件，因为热重载本来就会替换自己。 */
export function activeEntryIds(ctx: PluginContextLike): string[] {
  try {
    const loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
    if (loader === null || typeof loader !== 'object') return []
    const entries = (loader as Partial<LoaderLike>).entries
    if (typeof entries !== 'function') return []
    const ids: string[] = []
    // Cordis FiberState: 2 = ACTIVE。热重载只需要当前真正在运行的条目。
    const activeState = 2
    for (const entry of (loader as LoaderLike).entries()) {
      if (entry?.fiber?.state !== activeState) continue
      const id = entry?.options?.id
      if (typeof id === 'string' && id !== '' && id !== SELF_ENTRY_ID) ids.push(id)
    }
    return ids
  } catch {
    return []
  }
}

export interface HotReloadOutcome {
  required: string[]
  result: HmrResultLike | null
}

export async function hotReload(ctx: PluginContextLike): Promise<HotReloadOutcome> {
  const hmr = hmrOf(ctx)
  if (hmr === null) throw new Error('HMR 未启用，无法热替换插件代码，请改用重启')
  const required = activeEntryIds(ctx)
  const result = await hmr.runExclusive(async () => hmr.reconcileProfile(required))
  return { required, result: result ?? null }
}
