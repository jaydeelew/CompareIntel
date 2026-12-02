import { describe, expect, it } from 'vitest'

import {
  isImageModelLockedForSignedOutUser,
  isModelRestrictedForUser,
} from '../modelTierAccess'

const lite = { tier_access: 'unregistered' as const }
const freeImage = { tier_access: 'free' as const }
const paidImage = { tier_access: 'paid' as const }

describe('signed-out image model lock', () => {
  it('leaves tier_access unregistered models selectable in image mode', () => {
    expect(isImageModelLockedForSignedOutUser(lite, true)).toBe(false)
    expect(isModelRestrictedForUser(lite, 'unregistered', false)).toBe(false)
  })

  it('keeps free and paid image models locked for signed-out users', () => {
    expect(isImageModelLockedForSignedOutUser(freeImage, true)).toBe(true)
    expect(isImageModelLockedForSignedOutUser(paidImage, true)).toBe(true)
    expect(isModelRestrictedForUser(freeImage, 'unregistered', false)).toBe(true)
    expect(isModelRestrictedForUser(paidImage, 'unregistered', false)).toBe(true)
  })

  it('does not apply the image-mode gate when the caller is not in that mode', () => {
    expect(isImageModelLockedForSignedOutUser(freeImage, false)).toBe(false)
  })

  it('still lets a free account select free-tier image models', () => {
    expect(isModelRestrictedForUser(freeImage, 'free', false)).toBe(false)
    expect(isModelRestrictedForUser(lite, 'free', false)).toBe(false)
    expect(isModelRestrictedForUser(paidImage, 'free', false)).toBe(true)
  })
})
