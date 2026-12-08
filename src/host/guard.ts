import http from 'node:http'
import type { ServerResponse } from 'node:http'
import { expiryCookie, mintedCookieNames, staleCookieNames } from './cookies'
import { appendSetCookies, setCookieValues } from './headers'
import { errorMessage, log } from './log'
import { runtime } from './runtime'

type WriteHead = typeof http.ServerResponse.prototype.writeHead

const MAX_LOGGED_NAMES = 3

/**
 * 给所有响应的 writeHead 加一层包装：
 * 只有在响应正在写入新的 dsh-auth-* Cookie 时，才把请求里携带的其它
 * dsh-auth-* Cookie 追加上过期 Set-Cookie。
 *
 * 这样无需访问 Electron 的 Cookie 存储，也能让网络栈真正删除旧 Cookie。
 */
export function installWriteHeadGuard(owner: object): () => void {
  const state = runtime()
  if (state.guard !== null) {
    // HMR 后新模块接管旧守卫，避免旧模块的清理逻辑还原仍在使用的守卫。
    state.guard.owner = owner
    return () => restoreWriteHeadGuard(owner)
  }

  const original = http.ServerResponse.prototype.writeHead
  const wrapper = function clientKitWriteHead(this: ServerResponse, ...args: unknown[]): ServerResponse {
    const statusCode = args[0] as number
    const statusMessage = args[1]
    const message = typeof statusMessage === 'string' ? statusMessage : undefined
    let incoming: unknown = message === undefined ? statusMessage : args[2]

    try {
      const secure = Boolean((this.req?.socket as { encrypted?: boolean } | undefined)?.encrypted)
      const stored = this.getHeader('set-cookie')
      const storedValues = stored === undefined
        ? []
        : Array.isArray(stored)
          ? stored.flat(Infinity).map(String)
          : [String(stored)]
      const minted = mintedCookieNames([...setCookieValues(incoming), ...storedValues])

      if (minted.size > 0 && runtime().settings.autoClean) {
        const stale = staleCookieNames(this.req, minted)
        if (stale.length > 0) {
          incoming = appendSetCookies(incoming, stale.map((name) => expiryCookie(name, secure)), stored)
          const shown = stale.slice(0, MAX_LOGGED_NAMES).join(', ')
          log(
            `expiring ${stale.length} stale cookie(s) on ${String(this.req?.headers.host)}: ${shown}${stale.length > MAX_LOGGED_NAMES ? ' ...' : ''}`,
          )
        }
      }
    } catch (error) {
      log(`writeHead guard failed: ${errorMessage(error)}`)
    }

    const call = original as (this: ServerResponse, ...callArgs: unknown[]) => ServerResponse
    return message === undefined
      ? call.call(this, statusCode, incoming)
      : call.call(this, statusCode, message, incoming)
  } as WriteHead

  http.ServerResponse.prototype.writeHead = wrapper
  state.guard = { original, wrapper, owner }
  return () => restoreWriteHeadGuard(owner)
}

/** 只有当前模块仍是守卫主人时才还原；HMR 后由新模块继续持有。 */
export function restoreWriteHeadGuard(owner: object): void {
  const state = runtime()
  if (state.guard === null || state.guard.owner !== owner) return
  if (http.ServerResponse.prototype.writeHead === state.guard.wrapper) {
    http.ServerResponse.prototype.writeHead = state.guard.original
    state.guard = null
    return
  }
  // 我们的包装被别的插件压在下面：这时强行把原函数写回去会破坏那一层链。
  // 保留状态以便对方卸载后还能重试还原，绝不能在没还原成功时清空。
  log('writeHead guard is shadowed by another wrapper; restore deferred')
}
