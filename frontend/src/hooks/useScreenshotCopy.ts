import { useCallback } from 'react'

import type { ModelConversation, ResultTab, ActiveResultTabs, MessageType } from '../types'
import { RESULT_TAB } from '../types'
import { showNotification, getSafeId } from '../utils'
import type { NotificationController } from '../utils/error'
import logger from '../utils/logger'
import { copyPlainText } from '../utils/richClipboard'

const COPYING_SCREENSHOT_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>'

/** Omit ephemeral reasoning panels from html-to-image captures (return false = exclude node). */
function includeNodeInChatScreenshot(node: HTMLElement): boolean {
  return !node.classList?.contains('reasoning-collapsible')
}

/**
 * Height for html-to-image: scrollHeight/clientHeight can include empty flex space inside the
 * container; sum children bottoms + bottom padding to match the visible stack only.
 */
/**
 * Follow-up alignment stores extra inline padding so the latest prompt can
 * scroll to the top of the card. That spacer is not part of the thread.
 */
function visualPaddingBottomPx(el: HTMLElement): number {
  const computed = parseFloat(getComputedStyle(el).paddingBottom) || 0
  const alignPad = parseFloat(el.dataset.promptAlignPad || '0') || 0
  return Math.max(0, computed - alignPad)
}

function getTightConversationContentHeightPx(el: HTMLElement, padBottom: number): number {
  const elRect = el.getBoundingClientRect()
  if (el.children.length === 0) {
    const alignPad = parseFloat(el.dataset.promptAlignPad || '0') || 0
    return Math.ceil(Math.max(0, elRect.height - alignPad))
  }
  let maxChildBottom = 0
  for (let i = 0; i < el.children.length; i++) {
    const cr = el.children[i].getBoundingClientRect()
    maxChildBottom = Math.max(maxChildBottom, cr.bottom)
  }
  return Math.ceil(maxChildBottom - elRect.top + padBottom)
}

function screenshotBackground(
  element: HTMLElement,
  fallbackVar: string,
  fallbackHex: string
): string {
  const computedBg = getComputedStyle(element).backgroundColor
  if (computedBg && computedBg !== 'transparent' && computedBg !== 'rgba(0, 0, 0, 0)') {
    return computedBg
  }
  return (
    getComputedStyle(document.documentElement).getPropertyValue(fallbackVar).trim() || fallbackHex
  )
}

function waitForPaint(extraMs = 0): Promise<void> {
  return new Promise(resolve => {
    const finish = () => {
      if (extraMs > 0) {
        setTimeout(resolve, extraMs)
        return
      }
      resolve()
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => finish())
      })
      return
    }
    setTimeout(finish, extraMs)
  })
}

function downloadPng(blob: Blob, filename: string): void {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(blob)
  link.click()
  URL.revokeObjectURL(link.href)
}

/**
 * Write a PNG to the clipboard, retrying transient failures.
 * When the clipboard cannot take an image, download the PNG and use the
 * neutral info toast. Callers keep real failures (missing node, empty blob,
 * capture exception) on the error toast.
 */
async function copyPngBlobOrDownload(
  blob: Blob,
  filename: string,
  notification: NotificationController
): Promise<void> {
  if (navigator.clipboard && window.ClipboardItem) {
    try {
      let copySuccess = false
      let lastError: Error | null = null

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })])
          copySuccess = true
          break
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err))

          if (
            lastError.name === 'NotAllowedError' ||
            lastError.name === 'SecurityError' ||
            lastError.message.includes('permission') ||
            lastError.message.includes('denied')
          ) {
            break
          }

          if (attempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 200))
          }
        }
      }

      if (copySuccess) {
        notification.update('Screenshot copied to clipboard!', 'success')
      } else {
        logger.warn('Screenshot clipboard copy failed; downloaded image instead:', lastError)
        notification.update('Image downloaded — clipboard copy failed.', 'info')
        downloadPng(blob, filename)
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      logger.warn('Screenshot clipboard copy failed; downloaded image instead:', error)
      notification.update('Image downloaded — clipboard copy failed.', 'info')
      downloadPng(blob, filename)
    }
    return
  }

  logger.warn('Screenshot clipboard unavailable; downloaded image instead.')
  notification.update('Image downloaded — clipboard unavailable.', 'info')
  downloadPng(blob, filename)
}

function beginScreenshotNotification(): NotificationController {
  const copyingNotification = showNotification('Copying screenshot...', 'success')
  copyingNotification.clearAutoRemove()
  copyingNotification.setIcon(COPYING_SCREENSHOT_ICON)
  return copyingNotification
}

export interface UseScreenshotCopyOptions {
  /** Current conversations */
  conversations: ModelConversation[]
  /** Active result tabs for each model (formatted vs raw) */
  activeResultTabs: ActiveResultTabs
  /** Function to switch result tab for a model */
  switchResultTab: (modelId: string, tab: ResultTab) => void
}

export interface UseScreenshotCopyReturn {
  /** Screenshot the entire formatted conversation for one model */
  handleScreenshot: (modelId: string) => Promise<void>
  /** Copy entire conversation history as raw text */
  handleCopyResponse: (modelId: string) => Promise<void>
  /**
   * Copy one message. A You message copies its raw prompt as plain text.
   * A model response still screenshots the formatted tab and copies text on the raw tab.
   */
  handleCopyMessage: (
    modelId: string,
    messageId: string,
    messageContent: string,
    messageType?: MessageType
  ) => Promise<void>
}

/**
 * Hook for screenshot and copy functionality on model response cards.
 * Handles:
 * - Screenshotting an entire formatted conversation and copying the PNG
 * - Copying raw conversation history as text
 * - Copying a You message as raw prompt text
 * - Copying a model response (screenshot when formatted, text when raw)
 */
export function useScreenshotCopy({
  conversations,
  activeResultTabs,
  switchResultTab,
}: UseScreenshotCopyOptions): UseScreenshotCopyReturn {
  /**
   * Screenshot the whole conversation for one model.
   * The Raw tab is switched to Formatted for the capture and restored afterward.
   * Overflow and max-height are expanded so the PNG includes the full thread,
   * not only the scrolled viewport.
   */
  const handleScreenshot = useCallback(
    async (modelId: string) => {
      const conversation = conversations.find(conv => conv.modelId === modelId)
      if (!conversation || conversation.messages.length === 0) {
        showNotification('No messages to copy.', 'error')
        return
      }

      const safeId = getSafeId(modelId)
      const currentTab =
        (activeResultTabs as unknown as Record<string, ResultTab>)[modelId] || RESULT_TAB.FORMATTED
      const needsTabSwitch = currentTab !== RESULT_TAB.FORMATTED

      const initial = document.querySelector(`#conversation-content-${safeId}`)
      if (!(initial instanceof HTMLElement)) {
        showNotification('Screenshot target not found.', 'error')
        return
      }

      let target: HTMLElement | null = null
      let prevOverflow = ''
      let prevMaxHeight = ''
      let prevPaddingBottom = ''
      let hadScreenshotClass = false
      let stylesApplied = false
      let copyingNotification: NotificationController | null = null

      try {
        if (needsTabSwitch) {
          switchResultTab(modelId, RESULT_TAB.FORMATTED)
          await waitForPaint(100)
        }

        const found = document.querySelector(`#conversation-content-${safeId}`)
        if (!(found instanceof HTMLElement)) {
          showNotification('Screenshot target not found.', 'error')
          return
        }
        target = found

        copyingNotification = beginScreenshotNotification()

        const screenshotClass = 'screenshot-mode'
        prevOverflow = target.style.overflow
        prevMaxHeight = target.style.maxHeight
        prevPaddingBottom = target.style.paddingBottom
        hadScreenshotClass = target.classList.contains(screenshotClass)
        if (!hadScreenshotClass) {
          target.classList.add(screenshotClass)
        }
        // Measure before dropping the follow-up scroll spacer, then replace that
        // inline padding so the capture box matches the thread.
        const paddingBottomPx = visualPaddingBottomPx(target)
        target.style.overflow = 'visible'
        target.style.maxHeight = 'none'
        target.style.paddingBottom = `${paddingBottomPx}px`
        stylesApplied = true

        const [htmlToImage] = await Promise.all([import('html-to-image'), waitForPaint()])
        void target.offsetHeight
        const captureRect = target.getBoundingClientRect()
        const captureWidth = Math.ceil(captureRect.width)
        const captureHeight = getTightConversationContentHeightPx(target, paddingBottomPx)
        const backgroundColor = screenshotBackground(target, '--bg-card', '#12121c')
        const paddingBottom = `${paddingBottomPx}px`

        const blob = await htmlToImage.toBlob(target, {
          pixelRatio: 2,
          backgroundColor,
          width: captureWidth,
          height: captureHeight,
          filter: includeNodeInChatScreenshot,
          style: {
            overflow: 'visible',
            maxHeight: 'none',
            paddingBottom,
          },
        })

        if (!blob) {
          copyingNotification.update('Could not create image blob.', 'error')
          return
        }
        await copyPngBlobOrDownload(blob, `conversation_${safeId}.png`, copyingNotification)
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        if (copyingNotification) {
          copyingNotification.update(`Screenshot failed: ${message}`, 'error')
        } else {
          showNotification(`Screenshot failed: ${message}`, 'error')
        }
      } finally {
        if (target && stylesApplied) {
          target.style.overflow = prevOverflow
          target.style.maxHeight = prevMaxHeight
          target.style.paddingBottom = prevPaddingBottom
          if (!hadScreenshotClass) {
            target.classList.remove('screenshot-mode')
          }
        }
        if (needsTabSwitch) {
          switchResultTab(modelId, currentTab)
        }
      }
    },
    [activeResultTabs, conversations, switchResultTab]
  )

  /**
   * Copy the entire conversation history as raw text
   */
  const handleCopyResponse = useCallback(
    async (modelId: string) => {
      const conversation = conversations.find(conv => conv.modelId === modelId)
      if (!conversation) {
        showNotification('Model response not found.', 'error')
        return
      }

      if (conversation.messages.length === 0) {
        showNotification('No messages to copy.', 'error')
        return
      }

      const rawHistory = conversation.messages.map(msg => msg.content).join('\n\n---\n\n')

      try {
        await navigator.clipboard.writeText(rawHistory)
        showNotification('Raw conversation copied to clipboard!', 'success')
      } catch (err) {
        showNotification('Failed to copy to clipboard.', 'error')
        logger.error('Copy failed:', err)
      }
    },
    [conversations]
  )

  /**
   * Copy one message.
   * You messages copy the raw prompt as plain text, including when writeText
   * is missing (non-HTTPS LAN). Model responses keep the formatted screenshot
   * and the raw-tab text copy.
   */
  const handleCopyMessage = useCallback(
    async (
      modelId: string,
      messageId: string,
      messageContent: string,
      messageType?: MessageType
    ) => {
      if (messageType === 'user') {
        try {
          const copied = await copyPlainText(messageContent)
          if (copied) {
            showNotification('Prompt copied to clipboard!', 'success')
          } else {
            showNotification('Failed to copy prompt.', 'error')
            logger.error('Prompt copy failed: clipboard unavailable')
          }
        } catch (err) {
          showNotification('Failed to copy prompt.', 'error')
          logger.error('Prompt copy failed:', err)
        }
        return
      }

      const safeId = getSafeId(modelId)
      const messageSafeId = getSafeId(messageId)
      const messageContentId = `message-content-${safeId}-${messageSafeId}`
      const currentTab =
        (activeResultTabs as unknown as Record<string, ResultTab>)[modelId] || RESULT_TAB.FORMATTED

      try {
        if (currentTab === RESULT_TAB.FORMATTED) {
          const messageElement = document.querySelector(
            `#${messageContentId}`
          ) as HTMLElement | null
          if (!messageElement) {
            showNotification('Message element not found.', 'error')
            return
          }

          await waitForPaint(100)

          const copyingNotification = beginScreenshotNotification()

          const prevOverflow = messageElement.style.overflow
          const prevOverflowX = messageElement.style.overflowX
          const prevMaxHeight = messageElement.style.maxHeight
          const prevPadding = messageElement.style.padding
          const prevMargin = messageElement.style.margin

          messageElement.style.overflow = 'visible'
          messageElement.style.overflowX = 'visible'
          messageElement.style.maxHeight = 'none'
          messageElement.style.padding =
            messageElement.style.padding || getComputedStyle(messageElement).padding
          messageElement.style.margin = '0'

          try {
            const [htmlToImage] = await Promise.all([import('html-to-image'), waitForPaint()])
            const backgroundColor = screenshotBackground(messageElement, '--bg-tertiary', '#151520')

            const blob = await htmlToImage.toBlob(messageElement, {
              pixelRatio: 2,
              backgroundColor,
              style: {
                overflow: 'visible',
                overflowX: 'visible',
                maxHeight: 'none',
                margin: '0',
              },
            })

            if (blob) {
              await copyPngBlobOrDownload(
                blob,
                `message_${safeId}_${messageSafeId}.png`,
                copyingNotification
              )
            } else {
              copyingNotification.update('Could not create image blob.', 'error')
            }
          } catch (err) {
            copyingNotification.update('Screenshot failed: ' + (err as Error).message, 'error')
          } finally {
            messageElement.style.overflow = prevOverflow
            messageElement.style.overflowX = prevOverflowX
            messageElement.style.maxHeight = prevMaxHeight
            messageElement.style.padding = prevPadding
            messageElement.style.margin = prevMargin
          }
        } else {
          await navigator.clipboard.writeText(messageContent)
          showNotification('Message copied to clipboard!', 'success')
        }
      } catch (err) {
        showNotification('Failed to copy message.', 'error')
        logger.error('Copy failed:', err)
      }
    },
    [activeResultTabs]
  )

  return {
    handleScreenshot,
    handleCopyResponse,
    handleCopyMessage,
  }
}
