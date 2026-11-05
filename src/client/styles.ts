import type { CSSProperties } from 'react'

export const COLORS = {
  clean: '#2563eb',
  refresh: '#0f766e',
  hot: '#4f46e5',
  restart: '#dc2626',
  auto: '#16a34a',
} as const

export type ActionKey = keyof typeof COLORS

export const CARD_STYLE: CSSProperties = {
  display: 'grid',
  gap: 16,
  maxWidth: 780,
  padding: '20px 22px',
  border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.28))',
  borderRadius: 12,
  background: 'var(--dsh-color-surface, Canvas)',
  color: 'var(--dsh-color-text, inherit)',
}

export const TITLE_STYLE: CSSProperties = {
  margin: 0,
  fontSize: 19,
  fontWeight: 650,
  lineHeight: 1.3,
}

export const DESC_STYLE: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.65,
  color: 'var(--dsh-color-text-secondary, inherit)',
  opacity: 0.85,
}

export const ACTIONS_STYLE: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 10,
  alignItems: 'center',
}

export const GRID_STYLE: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
  gap: '10px 18px',
  margin: 0,
  padding: '14px 16px',
  border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.22))',
  borderRadius: 9,
  background: 'var(--dsh-color-surface-hover, rgba(127,127,127,0.06))',
}

export const ROW_STYLE: CSSProperties = {
  display: 'grid',
  gap: 3,
  minWidth: 0,
}

export const LABEL_STYLE: CSSProperties = {
  fontSize: 12,
  opacity: 0.7,
}

export const VALUE_STYLE: CSSProperties = {
  fontSize: 13,
  fontWeight: 550,
  overflowWrap: 'anywhere',
}

export const HELP_BOX_STYLE: CSSProperties = {
  display: 'grid',
  gap: 8,
  margin: 0,
  padding: '12px 14px',
  border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.2))',
  borderRadius: 9,
  background: 'var(--dsh-color-surface-hover, rgba(127,127,127,0.045))',
}

export const HELP_ROW_STYLE: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '10px 92px minmax(0, 1fr)',
  gap: 10,
  alignItems: 'start',
  fontSize: 12.5,
  lineHeight: 1.55,
}

export const NOTICE_STYLE: CSSProperties = {
  margin: 0,
  padding: '8px 11px',
  borderRadius: 7,
  fontSize: 13,
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
}

export const ENTRY_BOX_STYLE: CSSProperties = {
  display: 'grid',
  gap: 10,
  padding: '12px 14px',
  border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.22))',
  borderRadius: 9,
}

export const ENTRY_HEADER_STYLE: CSSProperties = {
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

export const ENTRY_ROW_STYLE: CSSProperties = {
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

export const TOUCH_TARGET = { minHeight: 40, touchAction: 'manipulation' } as const
