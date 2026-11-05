window.__ModuleLoader__.load({
  id: 'dsh-client-kit',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const BASE = '/dsh-client-kit'
    const POST_HEADERS = { 'x-dsh-client-kit': '1' }

    /** `plugins.bundle.config` 按 bundle 的 package 名索引。 */
    const PACKAGE_NAME = 'dsh-client-kit'
    /** `main` 面板 key 与 `sidebar.panellist` id 必须是同一个值。 */
    const PANEL_ID = 'dsh-client-kit'

    const DEFAULTS = { autoClean: true, pluginsTab: true, sidebarEntry: false }

    const COLORS = {
      clean: '#2563eb',
      refresh: '#0f766e',
      hot: '#4f46e5',
      restart: '#dc2626',
      auto: '#16a34a',
    }

    const CARD_STYLE = {
      display: 'grid',
      gap: 16,
      maxWidth: 780,
      padding: '20px 22px',
      border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.28))',
      borderRadius: 12,
      background: 'var(--dsh-color-surface, Canvas)',
      color: 'var(--dsh-color-text, inherit)',
    }

    const TITLE_STYLE = {
      margin: 0,
      fontSize: 19,
      fontWeight: 650,
      lineHeight: 1.3,
    }

    const DESC_STYLE = {
      margin: 0,
      fontSize: 13,
      lineHeight: 1.65,
      color: 'var(--dsh-color-text-secondary, inherit)',
      opacity: 0.85,
    }

    const ACTIONS_STYLE = {
      display: 'flex',
      flexWrap: 'wrap',
      gap: 10,
      alignItems: 'center',
    }

    const GRID_STYLE = {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
      gap: '10px 18px',
      margin: 0,
      padding: '14px 16px',
      border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.22))',
      borderRadius: 9,
      background: 'var(--dsh-color-surface-hover, rgba(127,127,127,0.06))',
    }

    const ROW_STYLE = {
      display: 'grid',
      gap: 3,
      minWidth: 0,
    }

    const LABEL_STYLE = {
      fontSize: 12,
      opacity: 0.7,
    }

    const VALUE_STYLE = {
      fontSize: 13,
      fontWeight: 550,
      overflowWrap: 'anywhere',
    }

    const HELP_BOX_STYLE = {
      display: 'grid',
      gap: 8,
      margin: 0,
      padding: '12px 14px',
      border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.2))',
      borderRadius: 9,
      background: 'var(--dsh-color-surface-hover, rgba(127,127,127,0.045))',
    }

    const HELP_ROW_STYLE = {
      display: 'grid',
      gridTemplateColumns: '10px 92px minmax(0, 1fr)',
      gap: 10,
      alignItems: 'start',
      fontSize: 12.5,
      lineHeight: 1.55,
    }

    const NOTICE_STYLE = {
      margin: 0,
      padding: '8px 11px',
      borderRadius: 7,
      fontSize: 13,
      lineHeight: 1.5,
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-word',
    }

    const ENTRY_BOX_STYLE = {
      display: 'grid',
      gap: 10,
      padding: '12px 14px',
      border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.22))',
      borderRadius: 9,
    }

    const ENTRY_HEADER_STYLE = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      width: '100%',
      padding: 0,
      border: 'none',
      background: 'transparent',
      color: 'inherit',
      cursor: 'pointer',
      textAlign: 'left',
    }

    const ENTRY_ROW_STYLE = {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '10px 16px',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 12px',
      border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.18))',
      borderRadius: 8,
      background: 'var(--dsh-color-surface-hover, rgba(127,127,127,0.045))',
    }

    const legend = [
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
        text: '通过 HMR 热替换已改动的宿主插件代码，再重建整个页面；会话和后台任务继续运行。相当于 dsh-unlag 的默认刷新。HMR 不可用或替换失败时会说明原因，可改用重启。',
      },
      {
        key: 'restart',
        label: '重启',
        text: '退出并重新启动客户端，让插件代码和设置完全生效；进行中的会话可能会中断。',
      },
    ]

    function buttonStyle(key, disabled) {
      const color = COLORS[key]
      return {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 34,
        padding: '0 15px',
        border: '1px solid transparent',
        borderRadius: 8,
        background: color,
        color: '#fff',
        fontSize: 13,
        fontWeight: 600,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        boxShadow: '0 1px 2px rgba(0,0,0,0.12)',
      }
    }

    function formatBytes(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
      return `${(value / (1024 * 1024)).toFixed(2)} MB`
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    async function request(path, init) {
      const response = await fetch(BASE + path, {
        cache: 'no-store',
        credentials: 'same-origin',
        ...init,
      })
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      if (!response.ok || data === null || data.ok !== true) {
        throw new Error((data && data.error) || `HTTP ${response.status}`)
      }
      return data
    }

    function normalizeSettings(data) {
      const settings = {
        autoClean: !(data && data.autoClean === false),
        pluginsTab: !(data && data.pluginsTab === false),
        sidebarEntry: Boolean(data && data.sidebarEntry === true),
      }
      // 旧配置文件或手工修改可能把两个入口都关掉；至少保留标签页。
      if (!settings.pluginsTab && !settings.sidebarEntry) settings.pluginsTab = true
      return settings
    }

    /**
     * 设置的单一来源：标签页、侧栏面板、已安装页里的 bundle 配置都读同一份，
     * 任意一处保存后其它地方立即同步。
     */
    function createSettingsApi(onChange) {
      let value = { ...DEFAULTS }
      const listeners = new Set()
      const emit = () => {
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch {
            // 单个订阅者失败不影响其它界面
          }
        }
      }
      const replace = (next) => {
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
            headers: { ...POST_HEADERS, 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          replace(data)
          return value
        },
      }
    }

    function useSettings(api) {
      const [value, setValue] = React.useState(api.get)
      React.useEffect(() => {
        let alive = true
        const update = () => {
          if (alive) setValue(api.get())
        }
        update()
        const off = api.subscribe(update)
        return () => {
          alive = false
          off()
        }
      }, [api])
      return value
    }

    function StatusRow(props) {
      return h('div', { style: ROW_STYLE },
        h('span', { style: LABEL_STYLE }, props.label),
        h('span', { style: VALUE_STYLE }, props.value))
    }

    function Switch(props) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': props.on,
        'aria-label': props.label,
        disabled: props.disabled,
        onClick: props.onClick,
        style: {
          position: 'relative',
          flex: '0 0 auto',
          width: 46,
          height: 26,
          padding: 0,
          border: 'none',
          borderRadius: 999,
          background: props.on ? COLORS.auto : 'rgba(127,127,127,0.38)',
          cursor: props.disabled ? 'default' : 'pointer',
          opacity: props.disabled ? 0.6 : 1,
          transition: 'background 0.16s ease',
        },
      }, h('span', {
        style: {
          position: 'absolute',
          top: 3,
          left: props.on ? 23 : 3,
          width: 20,
          height: 20,
          borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
          transition: 'left 0.16s ease',
        },
      }))
    }

    function Segmented(props) {
      return h('div', {
        role: 'group',
        'aria-label': props.label,
        style: {
          display: 'inline-flex',
          flex: '0 0 auto',
          gap: 2,
          padding: 2,
          border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.28))',
          borderRadius: 8,
          background: 'rgba(127,127,127,0.08)',
        },
      }, props.options.map((option) => {
        const selected = props.value === option.value
        return h('button', {
          key: String(option.value),
          type: 'button',
          'aria-pressed': selected,
          disabled: props.disabled,
          onClick: () => {
            if (!selected && typeof props.onChange === 'function') props.onChange(option.value)
          },
          style: {
            minWidth: 52,
            padding: '4px 10px',
            border: 'none',
            borderRadius: 6,
            background: selected ? 'var(--dsh-color-surface, Canvas)' : 'transparent',
            color: 'inherit',
            boxShadow: selected ? '0 1px 2px rgba(0,0,0,0.16)' : 'none',
            fontSize: 12.5,
            fontWeight: selected ? 650 : 500,
            cursor: props.disabled ? 'default' : 'pointer',
            opacity: props.disabled ? 0.55 : selected ? 1 : 0.72,
          },
        }, option.label)
      }))
    }

    /** 与插件列表图标一致的饼干：缺口表示旧端口 Cookie 已被清掉。 */
    function CookieIcon(props) {
      const size = props.size || 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        style: { display: 'block', opacity: props.active ? 1 : 0.72 },
      },
        h('path', {
          d: 'M15.5 3.7A9 9 0 1 0 20.3 8.5 4.5 4.5 0 0 1 15.5 3.7Z',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinejoin: 'round',
        }),
        h('g', { fill: 'currentColor' },
          h('circle', { cx: 8.9, cy: 9.2, r: 1.25 }),
          h('circle', { cx: 14, cy: 11.8, r: 1.25 }),
          h('circle', { cx: 9.6, cy: 15, r: 1.25 }),
          h('circle', { cx: 14.3, cy: 16.2, r: 1.05 })))
    }

    function EntrySettings(props) {
      const [open, setOpen] = React.useState(false)
      const { settings, busy, onToggle } = props

      const row = (key, title, description) => h('div', { style: ENTRY_ROW_STYLE },
        h('div', { style: { display: 'grid', gap: 2, flex: '1 1 240px', minWidth: 0 } },
          h('span', { style: { fontSize: 13, fontWeight: 600 } }, title),
          h('span', { style: { ...DESC_STYLE, fontSize: 12 } }, description)),
        h(Segmented, {
          label: title,
          value: settings[key],
          disabled: busy !== null,
          onChange: (next) => onToggle(key, next),
          options: [
            { value: false, label: '不显示' },
            { value: true, label: '显示' },
          ],
        }))

      return h('section', { style: ENTRY_BOX_STYLE, 'aria-label': '入口设置' },
        h('button', {
          type: 'button',
          onClick: () => setOpen((value) => !value),
          'aria-expanded': open,
          style: ENTRY_HEADER_STYLE,
        },
          h('span', { style: { display: 'grid', gap: 2, minWidth: 0 } },
            h('span', { style: { fontSize: 13, fontWeight: 600 } }, '入口设置'),
            h('span', { style: { ...DESC_STYLE, fontSize: 12 } }, '侧栏入口与标签页入口，点击展开或收起。')),
          h('span', {
            'aria-hidden': 'true',
            style: {
              flex: '0 0 auto',
              fontSize: 18,
              lineHeight: 1,
              opacity: 0.7,
              transform: open ? 'rotate(90deg)' : 'none',
              transition: 'transform 0.16s ease',
            },
          }, '›')),

        open
          ? h('div', { style: { display: 'grid', gap: 10 } },
              row('pluginsTab', '标签页入口', '在插件页「已安装」旁显示「客户端工具箱」标签页。'),
              row('sidebarEntry', '侧栏入口', '在侧栏「插件」下方显示客户端工具箱。设置里的入口不变。'),
              h('p', { style: { ...DESC_STYLE, fontSize: 12, margin: 0 } },
                '两个入口至少保留一个；关闭标签页前请先打开侧栏入口。'))
          : null)
    }

    function PanelView(props) {
      const api = props.api
      const settings = useSettings(api)
      const [state, setState] = React.useState(null)
      const [busy, setBusy] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const alive = React.useRef(true)

      React.useEffect(() => {
        // StrictMode 会先执行一次清理再重新挂载，这里必须重新置为 true。
        alive.current = true
        return () => {
          alive.current = false
        }
      }, [])

      const load = React.useCallback(async (announce) => {
        try {
          const data = await request('/status')
          if (!alive.current) return
          setState(data)
          if (announce) setNotice({ kind: 'ok', text: '状态已刷新。' })
        } catch (error) {
          if (!alive.current) return
          setNotice({ kind: 'error', text: `读取状态失败：${messageOf(error)}` })
        }
      }, [])

      React.useEffect(() => {
        void load(false)
        void api.refresh().catch(() => {})
      }, [api, load])

      const onClean = async () => {
        if (busy !== null) return
        setBusy('clean')
        setNotice(null)
        try {
          const data = await request('/clean', { method: 'POST', headers: POST_HEADERS })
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

      const onRefresh = async () => {
        if (busy !== null) return
        setBusy('refresh')
        setNotice(null)
        await load(true)
        if (alive.current) setBusy(null)
      }

      const onHotReload = async () => {
        if (busy !== null) return
        const confirmed = typeof window.confirm !== 'function'
          ? true
          : window.confirm('热重载会替换已改动的插件代码并重新加载界面，输入框里未发送的附件草稿可能会丢失。继续吗？')
        if (!confirmed) return
        setBusy('hot')
        setNotice({ kind: 'ok', text: '正在热替换插件代码…' })
        try {
          const data = await request('/reload', { method: 'POST', headers: POST_HEADERS })
          if (!alive.current) return
          const warnings = typeof data.warnings === 'number' ? data.warnings : 0
          const reason = data.restartReason
          setNotice({
            kind: 'ok',
            text: reason
              ? `插件已重组，但有部分改动需要重启才能完全生效（${reason}），正在重建界面…`
              : warnings > 0
                ? `插件已热替换，有 ${warnings} 条警告，正在重建界面…`
                : '插件已热替换，正在重建界面…',
          })
          window.setTimeout(() => window.location.reload(), 700)
        } catch (error) {
          if (!alive.current) return
          setBusy(null)
          setNotice({ kind: 'error', text: `热重载失败：${messageOf(error)}。可以改用「重启」。` })
        }
      }

      const onRestart = async () => {
        if (busy !== null) return
        const confirmed = typeof window.confirm !== 'function'
          ? true
          : window.confirm('确定要重启 DeepSeek Harness 吗？正在进行的会话可能会中断。')
        if (!confirmed) return
        setBusy('restart')
        setNotice({ kind: 'ok', text: '正在重启，请稍候…' })
        try {
          await request('/restart', { method: 'POST', headers: POST_HEADERS })
        } catch (error) {
          if (!alive.current) return
          setBusy(null)
          setNotice({ kind: 'error', text: `重启失败：${messageOf(error)}` })
        }
      }

      const saveSetting = async (key, next, messages) => {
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

      const onToggleAutoClean = () => saveSetting('autoClean', !settings.autoClean, {
        on: '已开启启动时自动清理。',
        off: '已关闭启动时自动清理，仍可手动清理。',
      })

      const onToggleEntry = (key, next) => {
        if (key === 'pluginsTab') {
          return saveSetting(key, next, {
            on: '已显示标签页入口。',
            off: '已隐藏标签页入口。',
          })
        }
        return saveSetting(key, next, {
          on: '已显示侧栏入口，可在侧栏「插件」下方打开。',
          off: '已隐藏侧栏入口。',
        })
      }

      const stale = state === null ? null : state.stale
      const hint = stale === null
        ? null
        : stale > 0
          ? `发现 ${stale} 个旧端口 Cookie，建议清理。`
          : '当前没有旧端口 Cookie。'

      const noticeStyle = notice === null
        ? null
        : {
            ...NOTICE_STYLE,
            color: notice.kind === 'error' ? '#b91c1c' : 'inherit',
            background: notice.kind === 'error'
              ? 'rgba(220, 38, 38, 0.1)'
              : 'rgba(22, 163, 74, 0.1)',
          }

      const cardStyle = props.compact
        ? { ...CARD_STYLE, maxWidth: '100%', padding: '16px 18px' }
        : CARD_STYLE

      return h('section', { style: cardStyle, 'aria-label': '客户端工具箱' },
        props.showHeader === false
          ? null
          : h('div', { style: { display: 'grid', gap: 7 } },
              h('h2', { style: TITLE_STYLE }, '客户端工具箱'),
              h('p', { style: DESC_STYLE },
                'DSH 每次以随机本地端口启动都会写入一个新的 dsh-auth Cookie。旧端口 Cookie 长期累积会让请求头超过上限，导致启动时提示 Web authentication failed。')),

        h('div', { style: ACTIONS_STYLE },
          h('button', {
            type: 'button',
            style: buttonStyle('clean', busy !== null),
            disabled: busy !== null,
            onClick: onClean,
          }, busy === 'clean' ? '正在清理…' : '清理旧端口'),
          h('button', {
            type: 'button',
            style: buttonStyle('refresh', busy !== null),
            disabled: busy !== null,
            onClick: onRefresh,
          }, busy === 'refresh' ? '正在刷新…' : '刷新状态'),
          h('button', {
            type: 'button',
            style: buttonStyle('hot', busy !== null || (state !== null && state.hotReload === false)),
            disabled: busy !== null || (state !== null && state.hotReload === false),
            onClick: onHotReload,
          }, busy === 'hot' ? '正在热重载…' : '热重载'),
          h('button', {
            type: 'button',
            style: buttonStyle('restart', busy !== null),
            disabled: busy !== null,
            onClick: onRestart,
          }, busy === 'restart' ? '正在重启…' : '重启')),

        h('div', { style: HELP_BOX_STYLE, 'aria-label': '按钮说明' },
          legend.map((item) => h('div', { key: item.key, style: HELP_ROW_STYLE },
            h('span', {
              style: {
                width: 9,
                height: 9,
                marginTop: 5,
                borderRadius: '50%',
                background: COLORS[item.key],
              },
            }),
            h('span', { style: { fontWeight: 600 } }, item.label),
            h('span', { style: { opacity: 0.82 } }, item.text)))),

        h(EntrySettings, {
          settings,
          busy,
          onToggle: onToggleEntry,
        }),

        h('div', {
          style: {
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px 14px',
            alignItems: 'flex-start',
            padding: '12px 14px',
            border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.22))',
            borderRadius: 9,
          },
        },
          h(Switch, {
            on: settings.autoClean === true,
            label: '启动时自动清理',
            disabled: busy !== null,
            onClick: onToggleAutoClean,
          }),
          h('div', { style: { display: 'grid', gap: 2, flex: '1 1 260px', minWidth: 0 } },
            h('span', { style: { fontSize: 13, fontWeight: 600 } }, '启动时自动清理旧端口'),
            h('span', { style: { ...DESC_STYLE, fontSize: 12 } },
              '每次启动写入新 Cookie 时，自动让其它端口的 dsh-auth-* 过期。关闭后仍有 1 MB 请求头上限保护，也可以随时手动清理。'))),

        h('dl', { style: GRID_STYLE },
          h(StatusRow, { label: '当前地址', value: state === null ? '读取中…' : (state.host || '—') }),
          h(StatusRow, {
            label: '当前会话 Cookie',
            value: state === null ? '—' : (state.currentCookie ? '有效' : '未找到'),
          }),
          h(StatusRow, { label: '旧端口 Cookie', value: state === null ? '—' : `${state.stale} 个` }),
          h(StatusRow, { label: 'dsh-auth Cookie 总数', value: state === null ? '—' : `${state.total} 个` }),
          h(StatusRow, { label: 'Cookie 请求头大小', value: state === null ? '—' : formatBytes(state.headerBytes) }),
          h(StatusRow, { label: 'HTTP 头上限', value: state === null ? '—' : formatBytes(state.maxHeaderSize) }),
          h(StatusRow, {
            label: '插件热重载',
            value: state === null ? '—' : (state.hotReload ? '可用' : '不可用'),
          })),

        hint === null ? null : h('p', { style: { ...DESC_STYLE, margin: 0 } }, hint),

        notice === null ? null : h('p', { style: noticeStyle, role: 'status', 'aria-live': 'polite' }, notice.text))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        let tabReady = false
        let sidebarReady = false
        let tabDispose = null
        let rowDispose = null
        let panelDispose = null
        let layout = null

        const api = createSettingsApi(() => {
          syncTab()
          syncSidebar()
        })

        function syncTab() {
          if (!tabReady) return
          if (api.get().pluginsTab) {
            if (tabDispose === null) {
              const off = ctx.slots.register({
                name: 'plugins.tab',
                id: PANEL_ID,
                order: 20,
                label: '客户端工具箱',
              }, () => h(PanelView, { api }))
              tabDispose = typeof off === 'function' ? off : () => {}
            }
            return
          }
          if (tabDispose !== null) {
            const stop = tabDispose
            tabDispose = null
            stop()
          }
        }

        function unregisterSidebar() {
          try {
            const info = layout && layout.panelInfo && typeof layout.panelInfo.getSnapshot === 'function'
              ? layout.panelInfo.getSnapshot()
              : null
            if (info && info.activePanelId === PANEL_ID && typeof layout.selectPanel === 'function') {
              layout.selectPanel(null)
            }
          } catch {
            // 面板已经不可用时无需额外处理
          }
          if (rowDispose !== null) {
            const stop = rowDispose
            rowDispose = null
            stop()
          }
          if (panelDispose !== null) {
            const stop = panelDispose
            panelDispose = null
            stop()
          }
        }

        function syncSidebar() {
          if (!sidebarReady) return
          if (!api.get().sidebarEntry) {
            unregisterSidebar()
            return
          }
          if (panelDispose === null) {
            const off = ctx.slots.register({
              name: 'main',
              key: PANEL_ID,
              label: '客户端工具箱',
            }, () => h('div', { style: { padding: '4px 2px 24px' } }, h(PanelView, { api, compact: true })))
            panelDispose = typeof off === 'function' ? off : () => {}
          }
          if (rowDispose === null) {
            const off = ctx.slots.register({
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 5,
              label: '客户端工具箱',
            }, (owner = {}) => h(CookieIcon, {
              size: owner.size || 16,
              active: owner.active === true,
            }))
            rowDispose = typeof off === 'function' ? off : () => {}
          }
        }

        // 已安装页：bundle 详情里的“配置”直接渲染同一块面板。
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: PACKAGE_NAME,
        }, (owner = {}) => (owner.view === 'summary' ? null : h(PanelView, { api, showHeader: false }))))

        // 插件页标签：可关闭，状态由服务端持久化。
        ctx.slots.inject('plugins.tab', () => {
          tabReady = true
          syncTab()
        })

        // 侧栏入口：只有宿主声明 sidebar.panellist 时才注册行和对应面板。
        ctx.slots.inject('sidebar.panellist', () => {
          sidebarReady = true
          syncSidebar()
        })

        ctx.inject(['layout'], (scoped) => {
          layout = scoped.layout
        })

        ctx.effect(() => () => {
          if (tabDispose !== null) {
            const stop = tabDispose
            tabDispose = null
            stop()
          }
          unregisterSidebar()
        }, 'dsh-client-kit: entries')

        void api.refresh().catch(() => {})
      },
    }
  },
})
