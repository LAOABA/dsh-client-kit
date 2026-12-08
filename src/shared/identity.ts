/**
 * 插件身份与线协议常量的单一来源。
 * Host 与客户端都从这里取，避免 `'/dsh-client-kit'`、`'x-dsh-client-kit'` 各写一遍。
 */

/** 包名，也是 cordis 组件 id 与客户端 bundle id。 */
export const PACKAGE_NAME = 'dsh-client-kit'

/** host 组件名（DSH 内部用短名）。 */
export const HOST_NAME = 'client-kit'

/** 面板 / 侧栏入口的显示名。 */
export const PANEL_LABEL = '客户端工具箱'

/** 所有插件路由的前缀。 */
export const ROUTE_PREFIX = '/dsh-client-kit'

/** 写操作必须携带的自定义请求头（名称）与期望值。 */
export const ACTION_HEADER = 'x-dsh-client-kit'
export const ACTION_HEADER_VALUE = '1'

/** 只有此前缀的 Cookie 会被本插件处理。 */
export const COOKIE_PREFIX = 'dsh-auth-'
