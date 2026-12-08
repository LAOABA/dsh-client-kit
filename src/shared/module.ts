/**
 * 唯一的模块契约（纯类型，构建时被擦除，0 字节运行时）。
 *
 * 每个功能实现这一个接口：host 只填 host 那一半，client 只填 client 那一半。
 * 模块之间禁止相互 import；跨模块只走 ModuleScope 的 service / provide。
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ReactNode } from 'react'

export type ModuleId = string
export type Disposer = () => void
export type ModuleState = 'pending' | 'active' | 'disabled' | 'failed' | 'disposed'

/** 模块可声明的设置项（扁平键；旧键 autoClean/pluginsTab/sidebarEntry 原样保留）。 */
export interface SettingDecl {
  key: string
  default: boolean
  /** true 时只有 ===true 才算开（如 sidebarEntry）；否则 !==false 即开（如 autoClean/pluginsTab）。 */
  strict?: boolean
  /** 返回非空文案即拒绝整次保存（如「至少保留一个入口」）。 */
  validate?(values: Readonly<Record<string, boolean>>): string | null
}

/** 声明式资源账本，测试用 fake scope 对账实际注册数。 */
export interface ResourceDecl {
  routes?: number
  slots?: number
  sections?: number
  patches?: number
  listeners?: number
}

export interface RouteDecl {
  /** 相对前缀，必须以 '/' 开头；内核统一加上 ROUTE_PREFIX。 */
  path: string
  method: 'GET' | 'POST'
  /** true 时要求 ACTION_HEADER。 */
  action?: boolean
  handler(req: IncomingMessage, res: ServerResponse, scope: ModuleScope): void | Promise<void>
}

export interface SlotDecl {
  name: 'plugins.tab' | 'plugins.bundle.config' | 'sidebar.panellist' | 'main'
  id?: string
  key?: string
  order?: number
  label?: string
  /** 宿主声明该 slot 存在后才注册（对应 ctx.slots.inject）。缺省立即注册。 */
  inject?: string
  enabled?(settings: Readonly<Record<string, boolean>>): boolean
  /** 该条目因设置关闭被注销时调用（如关闭面板前先 selectPanel(null)）。 */
  onDisable?(): void
  render(owner?: Record<string, unknown>): ReactNode
}

export interface SectionDecl {
  id: string
  order: number
  enabled?(settings: Readonly<Record<string, boolean>>): boolean
  render(): ReactNode
}

/** 宿主侧能力名（activateOn 用）。 */
export type CapabilityName = 'webServer' | 'hmr' | 'layout' | 'restart'

export interface DshClientKitModule {
  readonly id: ModuleId
  /** 诊断信息，可选；缺省由内核补默认值。 */
  readonly version?: number
  readonly title?: string
  readonly side?: 'host' | 'client' | 'both'
  readonly resource?: ResourceDecl
  /** 缺省 true；新可选模块用 false = 未启用前零注册。 */
  readonly enabledByDefault?: boolean

  readonly inject?: readonly string[]
  readonly optional?: readonly string[]
  readonly activateOn?: CapabilityName
  readonly settings?: readonly SettingDecl[]

  // —— host 侧 ——
  readonly routes?: readonly RouteDecl[]
  setup?(scope: ModuleScope): Disposer | void
  /** webServer 就绪后调用（注册路由 / 调整 maxHeaderSize 等依赖 webServer 的副作用）。 */
  mount?(webServer: unknown, scope: ModuleScope): Disposer | void

  // —— client 侧 ——
  readonly slots?: readonly SlotDecl[]
  readonly sections?: readonly SectionDecl[]
}

/** 模块唯一可见的运行时 API。模块禁止 import 另一模块、禁止 import kernel 内部、禁止顶层副作用。 */
export interface ModuleScope {
  readonly id: ModuleId
  readonly generation: number
  readonly settings: {
    get<T = unknown>(key: string): T
    all(): Readonly<Record<string, boolean>>
    subscribe(listener: () => void): Disposer
  }
  // host
  service<T>(name: string): T | null
  provide<T>(name: string, value: T): Disposer
  patch(name: 'http.writeHead' | 'server.maxHeaderSize', install: () => Disposer): Disposer
  route(decl: RouteDecl): Disposer
  status(field: string, read: () => unknown): Disposer
  // client
  slot(decl: SlotDecl): Disposer
  section(decl: SectionDecl): Disposer
  // shared
  effect(setup: () => Disposer | void, label?: string): Disposer
  log(message: string): void
  fail(error: unknown): void
}
