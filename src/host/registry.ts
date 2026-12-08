import type { DshClientKitModule } from '../shared/module'
import type { PluginContextLike } from './types'
import { createLegacyModule } from './modules/legacy'

/**
 * host 模块的静态注册表——**唯一「每加一个功能就加一行」的数据文件**。
 *
 * Phase 1：只有 legacy 一个模块（包住旧实现，行为零变化）。
 * Phase 2–4 会逐个替换成 cookie-guard / header-limit / settings / status /
 * clean / hot-reload / restart / entries 等独立模块，并删除 legacy。
 */
export function hostModules(ctx: PluginContextLike): DshClientKitModule[] {
  return [createLegacyModule(ctx)]
}
