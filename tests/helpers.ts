import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { RouteHandler } from '../src/host/types'

export interface CallOptions {
  method?: string
  url?: string
  headers?: Record<string, string>
  body?: string
  remoteAddress?: string
  encrypted?: boolean
}

export interface CallResult {
  statusCode: number
  headers: Record<string, string | string[] | number>
  json: Record<string, unknown>
}

interface MockResponse {
  statusCode: number
  headers: Record<string, string | string[] | number>
  headersSent: boolean
  body?: string
  json?: Record<string, unknown>
  setHeader(name: string, value: string | string[] | number): MockResponse
  getHeader(name: string): string | string[] | number | undefined
  end(chunk?: string | Buffer): void
}

/** 用最小的 req/res 模拟 DSH 的路由调用，避免真的监听端口。 */
export async function callRoute(handler: RouteHandler, options: CallOptions = {}): Promise<CallResult> {
  const body = options.body ?? ''
  const req = Readable.from(body === '' ? [] : [Buffer.from(body)]) as unknown as IncomingMessage
  req.method = options.method ?? 'GET'
  req.url = options.url ?? '/dsh-client-kit/status'
  req.headers = { host: '127.0.0.1:4567', ...options.headers }
  ;(req as unknown as { socket: unknown }).socket = {
    remoteAddress: options.remoteAddress ?? '127.0.0.1',
    encrypted: options.encrypted ?? false,
  }

  const res: MockResponse = {
    statusCode: 0,
    headers: {},
    headersSent: false,
    setHeader(name, value) {
      res.headers[name.toLowerCase()] = value
      return res
    },
    getHeader(name) {
      return res.headers[name.toLowerCase()]
    },
    end(chunk) {
      res.headersSent = true
      if (chunk !== undefined) {
        res.body = String(chunk)
        res.json = JSON.parse(res.body) as Record<string, unknown>
      }
    },
  }

  await handler(req, res as unknown as ServerResponse)
  return {
    statusCode: res.statusCode,
    headers: res.headers,
    json: res.json ?? {},
  }
}
