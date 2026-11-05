import type { IncomingMessage, ServerResponse } from 'node:http'

export type RouteHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>

export interface WebServerLike {
  /** DSH 的 webServer 服务；server 用来调整 maxHeaderSize。 */
  server?: { maxHeaderSize?: number } | null
  register(options: { kind: 'exact'; path: string; handler: RouteHandler }): (() => void) | void
}

export interface HmrResultLike {
  warnings?: unknown[] | null
  pending?: unknown[] | null
  restartReason?: unknown
}

export interface HmrLike {
  reconcileProfile(ids: string[]): Promise<HmrResultLike | null | undefined>
  runExclusive<T>(callback: () => Promise<T>): Promise<T>
}

export interface LoaderEntryLike {
  fiber?: { state?: number } | null
  options?: { id?: string } | null
}

export interface LoaderLike {
  entries(): Iterable<LoaderEntryLike>
}

export interface EffectContextLike {
  effect?(setup: () => (() => void) | void, label?: string): void
}

export interface ScopedContextLike extends EffectContextLike {
  webServer?: WebServerLike
}

export interface PluginContextLike {
  get?(name: string): unknown
  effect?(setup: () => (() => void) | void, label?: string): void
  inject?(services: string[], callback: (ctx: ScopedContextLike) => void): void
}
