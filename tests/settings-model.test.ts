import { describe, expect, it } from 'vitest'
import { defaultSettings, validateSettings } from '../electron/main/services/settings/model'

describe('launcher settings validation', () => {
  const defaults = defaultSettings('game-data')

  it('accepts defaults and preserves client preferences', () => {
    expect(validateSettings(defaults)).toEqual(defaults)
  })

  it('rejects unsafe memory and display ranges', () => {
    expect(() => validateSettings({ ...defaults, ramMb: 512 })).toThrow(/RAM allocation/)
    expect(() => validateSettings({ ...defaults, resolution: { width: 320, height: 720 } })).toThrow(/Resolution/)
  })

  it('rejects unknown client loaders and malformed settings', () => {
    expect(() => validateSettings({ ...defaults, clientLoader: 'unknown' })).toThrow(/loader/)
    expect(() => validateSettings(null)).toThrow(/object/)
  })
})
