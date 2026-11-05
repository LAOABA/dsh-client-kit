import { normalizeSettings, type Settings } from '../shared/types'

const BASE = '/dsh-client-kit'
export const ACTION_HEADERS = { 'x-dsh-client-kit': '1' } as const

export async function request<T extends { ok: true }>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(BASE + path, {
    cache: 'no-store',
    credentials: 'same-origin',
    ...init,
  })
  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }
  const record = data !== null && typeof data === 'object' ? (data as Record<string, unknown>) : null
  if (!response.ok || record === null || record.ok !== true) {
    const message = typeof record?.error === 'string' ? record.error : `HTTP ${response.status}`
    throw new Error(message)
  }
  return data as T
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export interface SettingsApi {
  get(): Settings
  subscribe(listener: () => void): () => void
  refresh(): Promise<Settings>
  save(patch: Partial<Settings>): Promise<Settings>
}

/**
 * 设置的单一来源：标签页、侧栏面板、已安装页里的配置都读同一份，
 * 任意一处保存后其它地方立即同步。
 */
export function createSettingsApi(onChange: () => void): SettingsApi {
  let value: Settings = normalizeSettings(null)
  const listeners = new Set<() => void>()

  const emit = (): void => {
    for (const listener of [...listeners]) {
      try {
        listener()
      } catch {
        // 单个订阅者失败不影响其它界面
      }
    }
  }

  const replace = (next: unknown): void => {
    value = { ...value, ...normalizeSettings(next) }
    try {
      onChange()
    } catch {
      // 入口同步失败不应阻止界面更新
    }
    emit()
  }

  return {
    get: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async refresh() {
      replace(await request('/settings'))
      return value
    },
    async save(patch) {
      const data = await request('/settings', {
        method: 'POST',
        headers: { ...ACTION_HEADERS, 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      })
      replace(data)
      return value
    },
  }
}
