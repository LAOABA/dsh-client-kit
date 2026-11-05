import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const bundlePath = fileURLToPath(new URL('../../lib/client.js', import.meta.url))
if (!existsSync(bundlePath)) {
  throw new Error('lib/client.js 不存在，请先运行 npm run build（或 npm run check）')
}
const source = readFileSync(bundlePath, 'utf8')

interface Element {
  type: unknown
  props: Record<string, unknown>
}

function element(type: unknown, props: Record<string, unknown> | null | undefined): Element {
  return { type, props: { ...(props ?? {}) } }
}

const ReactMock = {
  createElement: (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]) => {
    const merged = { ...(props ?? {}) }
    if (children.length > 0) merged.children = children.length === 1 ? children[0] : children
    return { type, props: merged }
  },
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}],
  useEffect: () => {},
  useRef: (value: unknown) => ({ current: value }),
  useCallback: (callback: unknown) => callback,
}

const jsxRuntime = {
  jsx: (type: unknown, props: Record<string, unknown> | null) => element(type, props),
  jsxs: (type: unknown, props: Record<string, unknown> | null) => element(type, props),
  Fragment: 'Fragment',
}

interface SlotEntry {
  name: string
  key?: string
  options: Record<string, unknown>
  component: (owner?: Record<string, unknown>) => Element | null
}

function createSlots() {
  const entries = new Map<string, SlotEntry>()
  let nextId = 0
  return {
    inject(_name: string, callback: () => void) {
      callback()
    },
    register(options: Record<string, unknown>, component: SlotEntry['component']) {
      const id = String(options.id ?? options.key ?? `entry-${nextId++}`)
      const entry: SlotEntry = { name: String(options.name), key: options.key as string | undefined, options, component }
      entries.set(`${entry.name}:${id}`, entry)
      return () => entries.delete(`${entry.name}:${id}`)
    },
    names() {
      return [...entries.values()].map((entry) => entry.name).sort()
    },
    entryFor(name: string) {
      return [...entries.values()].find((entry) => entry.name === name) ?? null
    },
  }
}

async function run(initialSettings: Record<string, unknown>) {
  let current = { ...initialSettings }
  const requests: Array<{ url: string; method: string; body?: string }> = []

  const fetchMock = async (url: string, init: RequestInit = {}) => {
    requests.push({ url, method: init.method ?? 'GET', body: init.body as string | undefined })
    const path = String(url)
    if (path.endsWith('/settings') && (init.method ?? 'GET') === 'GET') {
      return { ok: true, json: async () => ({ ok: true, ...current }) }
    }
    if (path.endsWith('/settings') && init.method === 'POST') {
      const patch = JSON.parse(String(init.body)) as Record<string, unknown>
      const next = { ...current, ...patch }
      if (!next.pluginsTab && !next.sidebarEntry) {
        return { ok: false, status: 400, json: async () => ({ ok: false, error: '标签页入口和侧栏入口至少保留一个' }) }
      }
      current = next
      return { ok: true, json: async () => ({ ok: true, ...current }) }
    }
    if (path.endsWith('/status')) {
      return {
        ok: true,
        json: async () => ({
          ok: true,
          host: '127.0.0.1:1',
          total: 0,
          stale: 0,
          currentCookie: false,
          headerBytes: 0,
          maxHeaderSize: 1048576,
          autoClean: current.autoClean,
          capabilities: { hotReload: true, restart: false, desktop: false, platform: 'linux' },
        }),
      }
    }
    return { ok: false, status: 404, json: async () => ({ ok: false, error: 'not found' }) }
  }

  let app!: { name: string; inject: string[]; apply: (ctx: unknown) => void }
  const windowMock = {
    __ModuleLoader__: {
      load(definition: { factory: (require: (id: string) => unknown) => typeof app }) {
        app = definition.factory((id: string) => {
          if (id === 'react') return ReactMock
          if (id === 'react/jsx-runtime') return jsxRuntime
          throw new Error(`unexpected require: ${id}`)
        })
      },
    },
  }

  new Function('window', 'fetch', source)(windowMock, fetchMock)
  if (!app) throw new Error('client bundle did not call __ModuleLoader__.load')

  const slots = createSlots()
  const effects: Array<() => void> = []
  const ctx = {
    slots,
    inject(services: string[], callback: (scoped: unknown) => void) {
      if (services.includes('layout')) {
        callback({ layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, selectPanel: () => {} } })
      }
    },
    effect(setup: () => (() => void) | void) {
      const dispose = setup()
      if (typeof dispose === 'function') effects.push(dispose)
    },
  }

  app.apply(ctx)
  await new Promise((resolve) => setImmediate(resolve))
  await new Promise((resolve) => setImmediate(resolve))

  const sidebarEntry = slots.entryFor('sidebar.panellist')
  const sidebarOuter = sidebarEntry?.component({ size: 16, active: true }) ?? null
  const sidebarIcon = sidebarOuter !== null && typeof sidebarOuter.type === 'function'
    ? (sidebarOuter.type as (props: Record<string, unknown>) => Element)(sidebarOuter.props)
    : sidebarOuter

  const tab = slots.entryFor('plugins.tab')
  const tabOuter = tab?.component() ?? null
  const panel = tabOuter !== null && typeof tabOuter.type === 'function'
    ? (tabOuter.type as (props: Record<string, unknown>) => Element)(tabOuter.props)
    : tabOuter

  const snapshot = {
    name: app.name,
    inject: app.inject,
    names: slots.names(),
    bundleKey: slots.entryFor('plugins.bundle.config')?.key ?? null,
    tabLabel: slots.entryFor('plugins.tab')?.options.label ?? null,
    sidebarOrder: sidebarEntry?.options.order ?? null,
    sidebarIconPath: iconPath(sidebarIcon),
    sidebarIconSize: sidebarIcon?.props.width ?? null,
    mainKey: slots.entryFor('main')?.key ?? null,
    panelLabel: panel?.props['aria-label'] ?? null,
    requests,
  }

  for (const effect of effects.reverse()) effect()
  return snapshot
}

function iconPath(icon: Element | null): string | null {
  if (icon === null) return null
  const children = icon.props.children
  const first = Array.isArray(children) ? children[0] : children
  if (first !== null && typeof first === 'object' && 'props' in first) {
    return String((first as Element).props.d ?? '') || null
  }
  return null
}

describe('client bundle', () => {
  it('registers the installed-page card and tab by default', async () => {
    const result = await run({ autoClean: true, pluginsTab: true, sidebarEntry: false })
    expect(result.name).toBe('dsh-client-kit')
    expect(result.inject).toEqual(['slots'])
    expect(result.bundleKey).toBe('dsh-client-kit')
    expect(result.names).toEqual(['plugins.bundle.config', 'plugins.tab'])
    expect(result.tabLabel).toBe('客户端工具箱')
    expect(result.panelLabel).toBe('客户端工具箱')
    expect(result.requests.some((request) => request.url === '/dsh-client-kit/settings')).toBe(true)
  })

  it('registers the sidebar panel and cookie icon when enabled', async () => {
    const result = await run({ autoClean: true, pluginsTab: true, sidebarEntry: true })
    expect(result.mainKey).toBe('dsh-client-kit')
    expect(result.sidebarOrder).toBe(5)
    expect(result.names).toEqual(['main', 'plugins.bundle.config', 'plugins.tab', 'sidebar.panellist'])
    expect(result.sidebarIconPath?.startsWith('M15.5 3.7')).toBe(true)
    expect(result.sidebarIconSize).toBe(16)
  })

  it('keeps the sidebar when the tab is disabled', async () => {
    const result = await run({ autoClean: true, pluginsTab: false, sidebarEntry: true })
    expect(result.names).toEqual(['main', 'plugins.bundle.config', 'sidebar.panellist'])
  })

  it('falls back to the tab when both entries were disabled', async () => {
    const result = await run({ autoClean: true, pluginsTab: false, sidebarEntry: false })
    expect(result.names).toEqual(['plugins.bundle.config', 'plugins.tab'])
  })

  it('replaces its previous registrations when applied again', async () => {
    const slots = createSlots()
    const effects: Array<() => void> = []
    const current = { autoClean: true, pluginsTab: true, sidebarEntry: true }
    const fetchMock = async (url: string) => {
      const path = String(url)
      if (path.endsWith('/settings')) return { ok: true, json: async () => ({ ok: true, ...current }) }
      return { ok: false, status: 404, json: async () => ({ ok: false, error: 'not found' }) }
    }
    let app: { apply: (ctx: unknown) => void } = { apply: () => {} }
    const windowMock = {
      __ModuleLoader__: {
        load(definition: { factory: (require: (id: string) => unknown) => typeof app }) {
          app = definition.factory((id: string) => {
            if (id === 'react') return ReactMock
            if (id === 'react/jsx-runtime') return jsxRuntime
            throw new Error(`unexpected require: ${id}`)
          })
        },
      },
    }
    new Function('window', 'fetch', source)(windowMock, fetchMock)

    const ctx = {
      slots,
      inject(_services: string[], callback: (scoped: unknown) => void) {
        callback({ layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, selectPanel: () => {} } })
      },
      effect(setup: () => (() => void) | void) {
        const dispose = setup()
        if (typeof dispose === 'function') effects.push(dispose)
      },
    }

    const tick = () => new Promise((resolve) => setImmediate(resolve))
    app.apply(ctx)
    await tick()
    await tick()
    expect(slots.names()).toEqual(['main', 'plugins.bundle.config', 'plugins.tab', 'sidebar.panellist'])

    app.apply(ctx)
    await tick()
    await tick()
    expect(slots.names()).toEqual(['main', 'plugins.bundle.config', 'plugins.tab', 'sidebar.panellist'])
    expect(slots.entryFor('plugins.tab')).not.toBeNull()

    for (const effect of effects.reverse()) effect()
  })
})
