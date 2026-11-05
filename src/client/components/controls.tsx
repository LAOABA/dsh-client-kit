import type { CSSProperties, ReactNode } from 'react'
import { COLORS, LABEL_STYLE, ROW_STYLE, VALUE_STYLE } from '../styles'

export function StatusRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div style={ROW_STYLE}>
      <span style={LABEL_STYLE}>{label}</span>
      <span style={VALUE_STYLE}>{value}</span>
    </div>
  )
}

export function Switch({
  on,
  label,
  disabled,
  onClick,
}: {
  on: boolean
  label: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      style={{
        position: 'relative',
        flex: '0 0 auto',
        width: 46,
        height: 28,
        padding: 0,
        border: 'none',
        borderRadius: 999,
        background: on ? COLORS.auto : 'rgba(127,127,127,0.38)',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.6 : 1,
        transition: 'background 0.16s ease',
        touchAction: 'manipulation',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 4,
          left: on ? 22 : 4,
          width: 20,
          height: 20,
          borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
          transition: 'left 0.16s ease',
        }}
      />
    </button>
  )
}

export interface SegmentOption {
  value: boolean
  label: string
}

export function Segmented({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: boolean
  options: readonly SegmentOption[]
  disabled: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'inline-flex',
        flex: '0 0 auto',
        gap: 2,
        padding: 2,
        border: '1px solid var(--dsh-color-border, rgba(127,127,127,0.28))',
        borderRadius: 8,
        background: 'rgba(127,127,127,0.08)',
      }}
    >
      {options.map((option) => {
        const selected = value === option.value
        const style: CSSProperties = {
          minWidth: 52,
          minHeight: 34,
          padding: '4px 10px',
          border: 'none',
          borderRadius: 6,
          background: selected ? 'var(--dsh-color-surface, Canvas)' : 'transparent',
          color: 'inherit',
          boxShadow: selected ? '0 1px 2px rgba(0,0,0,0.16)' : 'none',
          fontSize: 12.5,
          fontWeight: selected ? 650 : 500,
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.55 : selected ? 1 : 0.72,
          touchAction: 'manipulation',
        }
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => {
              if (!selected) onChange(option.value)
            }}
            style={style}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
