import { describe, expect, it } from 'vitest'

import {
  alreadySavedAsMessage,
  findMatchingSavedSelection,
  sameModelIdSet,
} from '../savedSelectionMatch'

const starter = {
  id: 'starter',
  name: 'Starter Selection',
  modelIds: ['claude', 'gpt'],
}

const weekend = {
  id: 'weekend',
  name: 'Weekend',
  modelIds: ['gpt', 'claude'],
}

describe('sameModelIdSet', () => {
  it('ignores order and repeated ids', () => {
    expect(sameModelIdSet(['claude', 'gpt'], ['gpt', 'claude'])).toBe(true)
    expect(sameModelIdSet(['claude', 'gpt', 'claude'], ['gpt', 'claude'])).toBe(true)
  })

  it('rejects a different set', () => {
    expect(sameModelIdSet(['claude', 'gpt'], ['claude'])).toBe(false)
    expect(sameModelIdSet(['claude'], ['claude', 'gpt'])).toBe(false)
    expect(sameModelIdSet([], [])).toBe(true)
  })
})

describe('findMatchingSavedSelection', () => {
  it('returns nothing when no models are selected', () => {
    expect(findMatchingSavedSelection([starter], [])).toBeUndefined()
  })

  it('prefers the default selection when more than one set matches', () => {
    expect(findMatchingSavedSelection([weekend, starter], ['gpt', 'claude'], 'starter')).toEqual(
      starter
    )
  })

  it('uses the first match when the default is a different set', () => {
    const daily = { id: 'daily', name: 'Daily', modelIds: ['other'] }
    expect(findMatchingSavedSelection([daily, weekend], ['claude', 'gpt'], 'daily')).toEqual(
      weekend
    )
  })
})

describe('alreadySavedAsMessage', () => {
  it('names the existing selection', () => {
    expect(alreadySavedAsMessage('Starter Selection')).toBe('Already saved as Starter Selection')
  })
})
