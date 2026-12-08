
import { IncomingMessage, ServerResponse } from "node:http";
type RouteHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
interface WebServerLike {
  /** DSH 的 webServer 服务；server 用来调整 maxHeaderSize。 */
  server?: {
    maxHeaderSize?: number;
  } | null;
  register(options: {
    kind: 'exact';
    path: string;
    handler: RouteHandler;
  }): (() => void) | void;
}
interface EffectContextLike {
  effect?(setup: () => (() => void) | void, label?: string): void;
}
interface ScopedContextLike extends EffectContextLike {
  webServer?: WebServerLike;
}
interface PluginContextLike {
  get?(name: string): unknown;
  effect?(setup: () => (() => void) | void, label?: string): void;
  inject?(services: string[], callback: (ctx: ScopedContextLike) => void): void;
}
export declare const name = "client-kit";
export declare const inject: string[];
/** host 组合根：创建内核、注册模块、等 webServer 就绪后挂载；模块增删改 registry.ts。 */
export declare function apply(ctx: PluginContextLike): void;
export {};