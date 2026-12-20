/**
 * Unit tests for error handling utilities.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

import { showNotification, formatError, isOutputTruncated } from '../error'

/** jsdom 24 kept hex colors; jsdom 29 serializes the same values as rgb(). */
function backgroundHasColor(background: string, hex: string): boolean {
  if (background.toLowerCase().includes(hex.toLowerCase())) return true
  const value = hex.replace('#', '')
  const r = Number.parseInt(value.slice(0, 2), 16)
  const g = Number.parseInt(value.slice(2, 4), 16)
  const b = Number.parseInt(value.slice(4, 6), 16)
  return background.includes(`rgb(${r}, ${g}, ${b})`) || background.includes(`rgb(${r},${g},${b})`)
}

describe('error utilities', () => {
  beforeEach(() => {
    // Clear DOM
    document.body.innerHTML = ''
  })

  afterEach(() => {
    // Clean up any notifications
    document.body.innerHTML = ''
    vi.clearAllTimers()
  })

  describe('showNotification', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('should create a notification element', () => {
      showNotification('Test message')
      const notification = document.querySelector('[style*="position: fixed"]')
      expect(notification).toBeTruthy()
    })

    it('should display success notification by default', () => {
      showNotification('Success message')
      const notification = document.querySelector('[style*="position: fixed"]')
      expect(notification?.textContent).toContain('Success message')
      expect(notification?.textContent).toContain('✓')
    })

    it('should display error notification when specified', () => {
      showNotification('Error message', 'error')
      const notification = document.querySelector('[style*="position: fixed"]')
      expect(notification?.textContent).toContain('Error message')
      expect(notification?.textContent).toContain('✕')
    })

    it('should display a neutral info notification instead of an error style', () => {
      showNotification('Image downloaded — clipboard unavailable.', 'info')
      const notification = document.querySelector('[data-notification="true"]') as HTMLElement
      const icon = notification.firstElementChild?.firstElementChild

      expect(notification.textContent).toContain('Image downloaded — clipboard unavailable.')
      expect(icon?.innerHTML).toBe('ℹ')
      expect(backgroundHasColor(notification.style.background, '#334155')).toBe(true)
      expect(backgroundHasColor(notification.style.background, '#ef4444')).toBe(false)
      expect(backgroundHasColor(notification.style.background, '#d97706')).toBe(false)
      expect(backgroundHasColor(notification.style.background, '#2563eb')).toBe(false)
    })

    it('should restyle an in-place update to the neutral info toast', () => {
      const controller = showNotification('Copying screenshot...', 'success')
      controller.update('Image downloaded — clipboard copy failed.', 'info')
      const notification = document.querySelector('[data-notification="true"]') as HTMLElement
      const icon = notification.firstElementChild?.firstElementChild

      expect(notification.textContent).toContain('Image downloaded — clipboard copy failed.')
      expect(icon?.innerHTML).toBe('ℹ')
      expect(backgroundHasColor(notification.style.background, '#475569')).toBe(true)
      expect(backgroundHasColor(notification.style.background, '#ef4444')).toBe(false)
    })

    it('should remove notification after timeout', () => {
      showNotification('Test message')
      expect(document.body.children.length).toBeGreaterThan(0)

      // Fast-forward time
      vi.advanceTimersByTime(3500)

      // Notification should be removed
      const notification = document.querySelector('[style*="position: fixed"]')
      expect(notification).toBeNull()
    })
  })

  describe('formatError', () => {
    it('should return string errors as-is', () => {
      expect(formatError('Simple error')).toBe('Simple error')
    })

    it('should extract message from Error objects', () => {
      const error = new Error('Error message')
      expect(formatError(error)).toBe('Error message')
    })

    it('should extract detail from error objects', () => {
      const error = { detail: 'API error detail' }
      expect(formatError(error)).toBe('API error detail')
    })

    it('should extract message from error objects', () => {
      const error = { message: 'Error message' }
      expect(formatError(error)).toBe('Error message')
    })

    it('should use default message for unknown error types', () => {
      const error = { someOtherField: 'value' }
      expect(formatError(error)).toBe('An unexpected error occurred')
    })

    it('should use custom default message', () => {
      const error = {}
      expect(formatError(error, 'Custom default')).toBe('Custom default')
    })

    it('should handle null and undefined', () => {
      expect(formatError(null)).toBe('An unexpected error occurred')
      expect(formatError(undefined)).toBe('An unexpected error occurred')
    })
  })

  describe('isOutputTruncated', () => {
    it('matches the output-cap notice and ignores a finished reply', () => {
      expect(isOutputTruncated(null)).toBe(false)
      expect(isOutputTruncated('The proof is complete.')).toBe(false)
      expect(
        isOutputTruncated(
          '= m(2m+1)\n\n⚠️ Response truncated - model reached maximum output length.'
        )
      ).toBe(true)
      expect(isOutputTruncated('⚠️ Response stopped - credits exhausted.')).toBe(true)
    })
  })
})
