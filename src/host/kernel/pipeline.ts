import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ModuleScope, RouteDecl } from '../../shared/module'
import { ACTION_HEADER, ACTION_HEADER_VALUE, ROUTE_PREFIX } from '../../shared/identity'
import { isTrustedRequest } from '../cookies'
import { sendJson } from '../http'
import { errorMessage, log } from '../log'
import type { RouteHandler, WebServerLike } from '../types'

export interface RouteEntry {
  decl: RouteDecl
  scope: ModuleScope
}

/**
 * 内核路由管线：模块只声明相对路径的 RouteDecl，内核负责
 * 统一前缀、可信请求校验、action 头校验、方法分发、500 包装与重复检测。
 */
export function createRoutePipeline() {
  const seen = new Set<string>()
  return {
    register(webServer: WebServerLike, entries: readonly RouteEntry[]): () => void {
      const groups = new Map<string, Map<string, RouteEntry>>()
      for (const entry of entries) {
        const full = ROUTE_PREFIX + entry.decl.path
        const key = `${entry.decl.method} ${full}`
        if (seen.has(key)) throw new Error(`duplicate route ${key}`)
        seen.add(key)
        let group = groups.get(full)
        if (group === undefined) {
          group = new Map()
          groups.set(full, group)
        }
        group.set(entry.decl.method, entry)
      }

      const disposers: Array<() => void> = []
      for (const [full, methods] of groups) {
        const allow = [...methods.keys()].join(', ')
        const handler: RouteHandler = async (req, res) => {
          try {
            const entry = methods.get(req.method ?? '')
            if (entry === undefined) {
              res.setHeader('allow', allow)
              sendJson(res, 405, { ok: false, error: 'method not allowed' })
              return
            }
            if (!authorize(req, res, entry.decl)) return
            await entry.decl.handler(req, res, entry.scope)
          } catch (error) {
            log(`route ${req.method ?? '?'} ${req.url ?? '?'} failed: ${errorMessage(error)}`)
            sendJson(res, 500, { ok: false, error: 'internal error' })
          }
        }
        const dispose = webServer.register({ kind: 'exact', path: full, handler })
        disposers.push(() => {
          for (const method of methods.keys()) seen.delete(`${method} ${full}`)
          if (typeof dispose === 'function') dispose()
        })
      }

      return () => {
        for (const dispose of disposers) {
          try {
            dispose()
          } catch {
            // 路由已拆卸时无需二次处理
          }
        }
      }
    },
  }
}

function authorize(req: IncomingMessage, res: ServerResponse, decl: RouteDecl): boolean {
  if (!isTrustedRequest(req)) {
    sendJson(res, 403, { ok: false, error: 'forbidden' })
    return false
  }
  if (decl.action === true && req.headers[ACTION_HEADER] !== ACTION_HEADER_VALUE) {
    sendJson(res, 400, { ok: false, error: 'missing request header' })
    return false
  }
  return true
}
