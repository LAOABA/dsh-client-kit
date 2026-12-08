import { bootClient } from './kernel/boot'
import type { ClientContext } from './dsh'
import { PACKAGE_NAME } from '../shared/identity'

export const name = PACKAGE_NAME
export const inject = ['slots']

/** 客户端组合根：交给内核启动；UI 功能在 registry.ts 增删。 */
export function apply(ctx: ClientContext): void {
  bootClient(ctx)
}
