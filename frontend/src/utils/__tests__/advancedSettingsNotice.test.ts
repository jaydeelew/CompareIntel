import { describe, expect, it } from 'vitest'

import {
  formatAdvancedSettingsLimitedNotice,
  formatModelNameList,
  shouldShowAdvancedSettingsLimitedNotice,
} from '../advancedSettingsNotice'

describe('advancedSettingsNotice', () => {
  it('joins one, two, and three model names', () => {
    expect(formatModelNameList(['Claude Opus 5'])).toBe('Claude Opus 5')
    expect(formatModelNameList(['Claude Opus 5', 'GPT-5'])).toBe('Claude Opus 5 and GPT-5')
    expect(formatModelNameList(['Claude Opus 5', 'GPT-5', 'Mistral 5 Flash'])).toBe(
      'Claude Opus 5, GPT-5, and Mistral 5 Flash'
    )
  })

  it('shows the notice only in text mode when temperature or Top P is customized', () => {
    expect(
      shouldShowAdvancedSettingsLimitedNotice({
        temperature: 0.7,
        topP: 1,
        noTemperatureModelCount: 1,
      })
    ).toBe(false)
    expect(
      shouldShowAdvancedSettingsLimitedNotice({
        temperature: 0.2,
        topP: 1,
        noTemperatureModelCount: 1,
      })
    ).toBe(true)
    expect(
      shouldShowAdvancedSettingsLimitedNotice({
        temperature: 0.7,
        topP: 0.8,
        noTemperatureModelCount: 1,
      })
    ).toBe(true)
    expect(
      shouldShowAdvancedSettingsLimitedNotice({
        temperature: 0.2,
        topP: 1,
        noTemperatureModelCount: 1,
        showImageConfig: true,
      })
    ).toBe(false)
  })

  it('does not claim that max output tokens are ignored', () => {
    const singular = formatAdvancedSettingsLimitedNotice(['Claude Opus 5'])
    const plural = formatAdvancedSettingsLimitedNotice(['Claude Opus 5', 'GPT-5'])
    expect(singular).toBe(
      'Claude Opus 5 ignores temperature. Top P is ignored when a model does not support it. Max output tokens still apply.'
    )
    expect(plural).toBe(
      'Claude Opus 5 and GPT-5 ignore temperature. Top P is ignored when a model does not support it. Max output tokens still apply.'
    )
    expect(singular).not.toMatch(/max output tokens from the API/i)
    expect(plural).not.toMatch(/do not accept temperature, Top P, or max output tokens/)
  })
})
