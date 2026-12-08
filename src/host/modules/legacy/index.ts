import type { DshClientKitModule, ModuleScope } from '../../../shared/module'
import type { PluginContextLike } from '../../types'
import { installOriginal } from './apply-original'

/**
 * Phase 1 的临时模块：把旧版 host 实现整体包进来，行为零变化。
 * Phase 2–4 会逐块把功能拆成独立模块，全部拆完后删除本模块。
 */
export function createLegacyModule(ctx: PluginContextLike): DshClientKitModule {
  return {
    id: 'legacy',
    version: 1,
    title: 'legacy',
    side: 'host',
    setup(_scope: ModuleScope): void {
      installOriginal(ctx)
    },
  }
}
