import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from '../../src/shared/types'

describe('normalizeSettings', () => {
  it('returns the documented defaults', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings([])).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings('nope')).toEqual(DEFAULT_SETTINGS)
  })

  it('accepts explicit booleans', () => {
    expect(normalizeSettings({ autoClean: false, pluginsTab: false, sidebarEntry: true })).toEqual({
      autoClean: false,
      pluginsTab: false,
      sidebarEntry: true,
    })
  })

  it('keeps at least one entry point', () => {
    expect(normalizeSettings({ pluginsTab: false, sidebarEntry: false })).toEqual({
      autoClean: true,
      pluginsTab: true,
      sidebarEntry: false,
    })
  })

  it('ignores non-boolean junk', () => {
    expect(normalizeSettings({ autoClean: 'yes', pluginsTab: 0, sidebarEntry: 'true' })).toEqual(DEFAULT_SETTINGS)
  })
})
