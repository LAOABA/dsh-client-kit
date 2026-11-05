import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type {
  CleanResponse,
  ReloadResponse,
  Settings,
  SettingKey,
  StatusResponse,
} from '../../shared/types'
import { ACTION_HEADERS, messageOf, request, type SettingsApi } from '../api'
import {
  ACTIONS_STYLE,
  CARD_STYLE,
  COLORS,
  DESC_STYLE,
  GRID_STYLE,
  HELP_BOX_STYLE,
  HELP_ROW_STYLE,
  NOTICE_STYLE,
  TITLE_STYLE,
  TOUCH_TARGET,
  type ActionKey,
} from '../styles'
import { EntrySettings } from './EntrySettings'
import { StatusRow, Switch } from './controls'

const LEGEND: ReadonlyArray<{ key: ActionKey; label: string; text: string }> = [
  {
    key: 'clean',
    label: '清理旧端口',
    text: '让当前请求携带的旧端口 dsh-auth-* Cookie 立即过期，保留正在使用的那个；不影响其他 Cookie 和账号。',
  },
  {
    key: 'refresh',
    label: '刷新状态',
    text: '只重新读取下面的统计信息（地址、Cookie 数量、请求头大小），不会重载页面，也不会重新加载插件。',
  },
  {
    key: 'hot',
    label: '热重载',
    text: '通过 HMR 热替换已改动的宿主插件代码，再重建整个页面；会话和后台任务继续运行。HMR 不可用或替换失败时会说明原因，可改用重启。',
  },
  {
    key: 'restart',
    label: '重启',
    text: '退出并重新启动客户端，让插件代码和设置完全生效；进行中的会话可能会中断。Web 版不支持自动重启。',
  },
]

function buttonStyle(key: ActionKey, disabled: boolean): CSSProperties {
  return {
    ...TOUCH_TARGET,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 15px',
    border: '1px solid transparent',
    borderRadius: 8,
    background: COLORS[key],
    color: '#fff',
    fontSize: 13,
    fontWeight: 600,
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    boxShadow: '0 1px 2px rgba(0,0,0,0.12)',
  }
}

function formatBytes(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

type Busy = ActionKey | SettingKey | null
type Notice = { kind: 'ok' | 'error'; text: string }

export function PanelView({
  api,
  compact = false,
  showHeader = true,
}: {
  api: SettingsApi
  compact?: boolean
  showHeader?: boolean
}) {
  const settings = useSettings(api)
  const [state, setState] = useState<StatusResponse | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    // StrictMode 会先执行一次清理再重新挂载，这里必须重新置为 true。
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(async (announce: boolean) => {
    try {
      const data = await request<StatusResponse>('/status')
      if (!alive.current) return
      setState(data)
      if (announce) setNotice({ kind: 'ok', text: '状态已刷新。' })
    } catch (error) {
      if (!alive.current) return
      setNotice({ kind: 'error', text: `读取状态失败：${messageOf(error)}` })
    }
  }, [])

  useEffect(() => {
    void load(false)
    void api.refresh().catch(() => {})
  }, [api, load])

  const onClean = async (): Promise<void> => {
    if (busy !== null) return
    setBusy('clean')
    setNotice(null)
    try {
      const data = await request<CleanResponse>('/clean', { method: 'POST', headers: ACTION_HEADERS })
      if (!alive.current) return
      setNotice({
        kind: 'ok',
        text: data.cleaned > 0
          ? `已清理 ${data.cleaned} 个旧端口 Cookie，当前保留 ${data.remaining} 个。`
          : '没有需要清理的旧端口 Cookie。',
      })
      await load(false)
    } catch (error) {
      if (!alive.current) return
      setNotice({ kind: 'error', text: `清理失败：${messageOf(error)}` })
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const onRefresh = async (): Promise<void> => {
    if (busy !== null) return
    setBusy('refresh')
    setNotice(null)
    await load(true)
    if (alive.current) setBusy(null)
  }

  const onHotReload = async (): Promise<void> => {
    if (busy !== null) return
    const confirmed = typeof window.confirm !== 'function'
      ? true
      : window.confirm('热重载会替换已改动的插件代码并重新加载界面，输入框里未发送的附件草稿可能会丢失。继续吗？')
    if (!confirmed) return
    setBusy('hot')
    setNotice({ kind: 'ok', text: '正在热替换插件代码…' })
    try {
      const data = await request<ReloadResponse>('/reload', { method: 'POST', headers: ACTION_HEADERS })
      if (!alive.current) return
      if (data.pending > 0 || data.restartReason !== null) {
        setBusy(null)
        setNotice({
          kind: 'error',
          text: data.restartReason
            ? `插件已重组，但仍有改动需要重启才能完全生效（${data.restartReason}）。请点击「重启」。`
            : `插件已重组，仍有 ${data.pending} 个条目等待激活。请点击「重启」，避免界面重新加载失败。`,
        })
        return
      }
      setNotice({
        kind: 'ok',
        text: data.warnings > 0
          ? `插件已热替换，有 ${data.warnings} 条警告，正在重建界面…`
          : '插件已热替换，正在重建界面…',
      })
      // 等宿主的模块映射稳定后再重新加载页面，避免 HMR 尚未结束时导入客户端插件失败。
      window.setTimeout(() => window.location.reload(), 1500)
    } catch (error) {
      if (!alive.current) return
      setBusy(null)
      setNotice({ kind: 'error', text: `热重载失败：${messageOf(error)}。可以改用「重启」。` })
    }
  }

  const onRestart = async (): Promise<void> => {
    if (busy !== null) return
    if (state?.capabilities.restart !== true) {
      setNotice({ kind: 'error', text: '当前环境不支持自动重启，请手动重启客户端或服务。' })
      return
    }
    const confirmed = typeof window.confirm !== 'function'
      ? true
      : window.confirm('确定要重启 DeepSeek Harness 吗？正在进行的会话可能会中断。')
    if (!confirmed) return
    setBusy('restart')
    setNotice({ kind: 'ok', text: '正在重启，请稍候…' })
    try {
      await request('/restart', { method: 'POST', headers: ACTION_HEADERS })
    } catch (error) {
      if (!alive.current) return
      setBusy(null)
      setNotice({ kind: 'error', text: `重启失败：${messageOf(error)}` })
    }
  }

  const saveSetting = async (
    key: SettingKey,
    next: boolean,
    messages: { on: string; off: string },
  ): Promise<void> => {
    if (busy !== null) return
    if (key !== 'autoClean' && next === false) {
      const other = key === 'pluginsTab' ? settings.sidebarEntry : settings.pluginsTab
      if (!other) {
        setNotice({ kind: 'error', text: '标签页入口和侧栏入口至少保留一个。' })
        return
      }
    }
    setBusy(key)
    setNotice(null)
    try {
      await api.save({ [key]: next })
      if (!alive.current) return
      setNotice({ kind: 'ok', text: next ? messages.on : messages.off })
    } catch (error) {
      if (!alive.current) return
      setNotice({ kind: 'error', text: `设置失败：${messageOf(error)}` })
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const onToggleEntry = (key: SettingKey, next: boolean): void => {
    if (key === 'pluginsTab') {
      void saveSetting(key, next, { on: '已显示标签页入口。', off: '已隐藏标签页入口。' })
      return
    }
    if (key === 'sidebarEntry') {
      void saveSetting(key, next, {
        on: '已显示侧栏入口，可在侧栏「插件」下方打开。',
        off: '已隐藏侧栏入口。',
      })
    }
  }

  const onToggleAutoClean = (): void => {
    void saveSetting('autoClean', !settings.autoClean, {
      on: '已开启启动时自动清理。',
      off: '已关闭启动时自动清理，仍可手动清理。',
    })
  }

  const stale = state?.stale ?? null
  const hint = stale === null
    ? null
    : stale > 0
      ? `发现 ${stale} 个旧端口 Cookie，建议清理。`
      : '当前没有旧端口 Cookie。'

  const hotReloadAvailable = state?.capabilities.hotReload !== false
  const restartAvailable = state?.capabilities.restart === true

  const noticeStyle: CSSProperties | undefined = notice === null
    ? undefined
    : {
        ...NOTICE_STYLE,
        color: notice.kind === 'error' ? '#b91c1c' : 'inherit',
        background: notice.kind === 'error' ? 'rgba(220, 38, 38, 0.1)' : 'rgba(22, 163, 74, 0.1)',
      }

  const cardStyle: CSSProperties = compact
    ? { ...CARD_STYLE, maxWidth: '100%', padding: '16px 18px' }
    : CARD_STYLE

  const environment = state === null
    ? '—'
    : `${state.capabilities.desktop ? '桌面客户端' : 'Web 服务'} · ${state.capabilities.platform}`

  const actions: ReactNode = (
    <div style={ACTIONS_STYLE}>
      <button
        type="button"
        style={buttonStyle('clean', busy !== null)}
        disabled={busy !== null}
        onClick={() => void onClean()}
      >
        {busy === 'clean' ? '正在清理…' : '清理旧端口'}
      </button>
      <button
        type="button"
        style={buttonStyle('refresh', busy !== null)}
        disabled={busy !== null}
        onClick={() => void onRefresh()}
      >
        {busy === 'refresh' ? '正在刷新…' : '刷新状态'}
      </button>
      <button
        type="button"
        style={buttonStyle('hot', busy !== null || !hotReloadAvailable)}
        disabled={busy !== null || !hotReloadAvailable}
        onClick={() => void onHotReload()}
        title={hotReloadAvailable ? undefined : 'HMR 不可用，请改用重启'}
      >
        {busy === 'hot' ? '正在热重载…' : '热重载'}
      </button>
      <button
        type="button"
        style={buttonStyle('restart', busy !== null || !restartAvailable)}
        disabled={busy !== null || !restartAvailable}
        onClick={() => void onRestart()}
        title={restartAvailable ? undefined : '当前环境不支持自动重启，请手动重启客户端或服务'}
      >
        {busy === 'restart' ? '正在重启…' : '重启'}
      </button>
    </div>
  )

  return (
    <section style={cardStyle} aria-label="客户端工具箱">
      {showHeader ? (
        <div style={{ display: 'grid', gap: 7 }}>
          <h2 style={TITLE_STYLE}>客户端工具箱</h2>
          <p style={DESC_STYLE}>
            DSH 每次以随机本地端口启动都会写入一个新的 dsh-auth Cookie。旧端口 Cookie 长期累积会让请求头超过上限，导致启动时提示 Web authentication failed。
          </p>
        </div>
      ) : null}

      {actions}

      <div style={HELP_BOX_STYLE} aria-label="按钮说明">
        {LEGEND.map((item) => (
          <div key={item.key} style={HELP_ROW_STYLE}>
            <span style={{ width: 9, height: 9, marginTop: 5, borderRadius: '50%', background: COLORS[item.key] }} />
            <span style={{ fontWeight: 600 }}>{item.label}</span>
            <span style={{ opacity: 0.82 }}>{item.text}</span>
          </div>
        ))}
      </div>

      <EntrySettings settings={settings} busy={busy} onToggle={onToggleEntry} />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '10px 14px',
          alignItems: 'flex-start',
          padding: '12px 14px',
          border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.22))',
          borderRadius: 9,
        }}
      >
        <Switch
          on={settings.autoClean}
          label="启动时自动清理"
          disabled={busy !== null}
          onClick={onToggleAutoClean}
        />
        <div style={{ display: 'grid', gap: 2, flex: '1 1 260px', minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>启动时自动清理旧端口</span>
          <span style={{ ...DESC_STYLE, fontSize: 12 }}>
            每次启动写入新 Cookie 时，自动让其它端口的 dsh-auth-* 过期。关闭后仍有 1 MB 请求头上限保护，也可以随时手动清理。
          </span>
        </div>
      </div>

      <dl style={GRID_STYLE}>
        <StatusRow label="当前地址" value={state === null ? '读取中…' : (state.host || '—')} />
        <StatusRow
          label="当前会话 Cookie"
          value={state === null ? '—' : (state.currentCookie ? '有效' : '未找到')}
        />
        <StatusRow label="旧端口 Cookie" value={state === null ? '—' : `${state.stale} 个`} />
        <StatusRow label="dsh-auth Cookie 总数" value={state === null ? '—' : `${state.total} 个`} />
        <StatusRow label="Cookie 请求头大小" value={state === null ? '—' : formatBytes(state.headerBytes)} />
        <StatusRow label="HTTP 头上限" value={state === null ? '—' : formatBytes(state.maxHeaderSize)} />
        <StatusRow label="插件热重载" value={state === null ? '—' : (state.capabilities.hotReload ? '可用' : '不可用')} />
        <StatusRow label="运行环境" value={environment} />
      </dl>

      {hint === null ? null : <p style={{ ...DESC_STYLE, margin: 0 }}>{hint}</p>}

      {notice === null ? null : (
        <p style={noticeStyle} role="status" aria-live="polite">
          {notice.text}
        </p>
      )}
    </section>
  )
}

function useSettings(api: SettingsApi): Settings {
  const [value, setValue] = useState<Settings>(api.get)
  useEffect(() => {
    let active = true
    const update = (): void => {
      if (active) setValue(api.get())
    }
    update()
    const off = api.subscribe(update)
    return () => {
      active = false
      off()
    }
  }, [api])
  return value
}
