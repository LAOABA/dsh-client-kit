import type { ReactNode } from 'react'

export interface SlotOwner {
  size?: number
  active?: boolean
  view?: string
  [key: string]: unknown
}

export interface SlotEntryOptions {
  name: string
  id?: string
  key?: string
  order?: number
  label?: string
  [key: string]: unknown
}

export type SlotComponent = (owner?: SlotOwner) => ReactNode
export type Disposer = () => void

export interface SlotsApi {
  register(options: SlotEntryOptions, component: SlotComponent): Disposer | void
  inject(name: string, callback: () => Disposer | void): void
}

export interface LayoutApi {
  panelInfo?: {
    getSnapshot?: () => { activePanelId?: string | null } | null
  }
  selectPanel?: (id: string | null) => void
}

export interface ScopedClientContext {
  layout?: LayoutApi
}

export interface ClientContext {
  slots: SlotsApi
  effect(setup: () => Disposer | void, label?: string): void
  inject(services: string[], callback: (ctx: ScopedClientContext) => void): void
}
