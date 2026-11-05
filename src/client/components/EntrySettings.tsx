import { useState } from 'react'
import type { Settings, SettingKey } from '../../shared/types'
import { DESC_STYLE, ENTRY_BOX_STYLE, ENTRY_HEADER_STYLE, ENTRY_ROW_STYLE } from '../styles'
import { Segmented } from './controls'

export function EntrySettings({
  settings,
  busy,
  onToggle,
}: {
  settings: Settings
  busy: string | null
  onToggle: (key: SettingKey, next: boolean) => void
}) {
  const [open, setOpen] = useState(false)

  const row = (key: 'pluginsTab' | 'sidebarEntry', title: string, description: string) => (
    <div style={ENTRY_ROW_STYLE}>
      <div style={{ display: 'grid', gap: 2, flex: '1 1 240px', minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{title}</span>
        <span style={{ ...DESC_STYLE, fontSize: 12 }}>{description}</span>
      </div>
      <Segmented
        label={title}
        value={settings[key]}
        disabled={busy !== null}
        onChange={(next) => onToggle(key, next)}
        options={[
          { value: false, label: '不显示' },
          { value: true, label: '显示' },
        ]}
      />
    </div>
  )

  return (
    <section style={ENTRY_BOX_STYLE} aria-label="入口设置">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        style={ENTRY_HEADER_STYLE}
      >
        <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>入口设置</span>
          <span style={{ ...DESC_STYLE, fontSize: 12 }}>侧栏入口与标签页入口，点击展开或收起。</span>
        </span>
        <span
          aria-hidden="true"
          style={{
            flex: '0 0 auto',
            fontSize: 18,
            lineHeight: 1,
            opacity: 0.7,
            transform: open ? 'rotate(90deg)' : 'none',
            transition: 'transform 0.16s ease',
          }}
        >
          ›
        </span>
      </button>

      {open ? (
        <div style={{ display: 'grid', gap: 10 }}>
          {row('pluginsTab', '标签页入口', '在插件页「已安装」旁显示「客户端工具箱」标签页。')}
          {row('sidebarEntry', '侧栏入口', '在侧栏「插件」下方显示客户端工具箱。设置里的入口不变。')}
          <p style={{ ...DESC_STYLE, fontSize: 12, margin: 0 }}>
            两个入口至少保留一个；关闭标签页前请先打开侧栏入口。
          </p>
        </div>
      ) : null}
    </section>
  )
}
