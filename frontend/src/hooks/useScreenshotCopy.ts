import { useCallback } from 'react'

import type { ModelConversation, ResultTab, ActiveResultTabs, MessageType } from '../types'
import { RESULT_TAB } from '../types'
import { showNotification, getSafeId } from '../utils'
import {
  extractFormattedChatHtml,
  formatChatPlainText,
  plainChatToSimpleHtml,
} from '../utils/formattedChatClipboard'
import logger from '../utils/logger'
import {
  canDeferRichHtmlWrite,
  copyPlainText,
  copyRichText,
  type RichCopyResult,
} from '../utils/richClipboard'

function nextFrame(): Promise<void> {
  return new Promise(resolve => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      resolve()
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => finish())
    }
    setTimeout(finish, 0)
  })
}

function reportFormattedCopy(result: RichCopyResult): void {
  if (result.ok && result.rich) {
    showNotification('Formatted chat copied to clipboard!', 'success')
    return
  }
  if (result.ok) {
    showNotification('Chat copied as plain text.', 'success')
    return
  }
  showNotification(`Couldn't copy the formatted chat. ${result.reason}`, 'error')
  logger.warn('Formatted chat copy failed:', result.reason)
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
  /** Copy the formatted chat as rich HTML and plain text */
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
 * Hook for copy functionality on model response cards
 * Handles:
 * - Copying formatted conversation content as rich HTML and plain text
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
   * Copy the formatted chat as rich HTML plus plain text.
   * The clipboard call happens inside the Proceed (or desktop click) turn.
   * A PNG screenshot lost that gesture after html-to-image, and mobile browsers
   * reject image/png ClipboardItem.
   */
  const handleScreenshot = useCallback(
    async (modelId: string) => {
      const conversation = conversations.find(conv => conv.modelId === modelId)
      if (!conversation || conversation.messages.length === 0) {
        showNotification('No messages to copy.', 'error')
        return
      }

      const safeId = getSafeId(modelId)
      const plain = formatChatPlainText(conversation.messages)
      if (!plain) {
        showNotification('No messages to copy.', 'error')
        return
      }

      const content = document.querySelector(`#conversation-content-${safeId}`)
      if (!(content instanceof HTMLElement)) {
        showNotification("Couldn't find this chat to copy.", 'error')
        return
      }

      const htmlNow = extractFormattedChatHtml(content)
      if (htmlNow) {
        reportFormattedCopy(await copyRichText({ plain, html: htmlNow }))
        return
      }

      // Raw tab: the formatted DOM is not mounted. Hand ClipboardItem a promise
      // so write() is still invoked during this gesture, then paint formatted.
      if (canDeferRichHtmlWrite()) {
        const currentTab =
          (activeResultTabs as unknown as Record<string, ResultTab>)[modelId] ||
          RESULT_TAB.FORMATTED
        const htmlPromise = (async () => {
          const needsSwitch = currentTab !== RESULT_TAB.FORMATTED
          try {
            if (needsSwitch) switchResultTab(modelId, RESULT_TAB.FORMATTED)
            await nextFrame()
            await nextFrame()
            await new Promise<void>(resolve => {
              setTimeout(resolve, 50)
            })
            const painted = document.querySelector(`#conversation-content-${safeId}`)
            if (!(painted instanceof HTMLElement)) return ''
            return extractFormattedChatHtml(painted) ?? ''
          } finally {
            if (needsSwitch) switchResultTab(modelId, currentTab)
          }
        })()
        reportFormattedCopy(await copyRichText({ plain, htmlPromise }))
        return
      }

      reportFormattedCopy(
        await copyRichText({ plain, html: plainChatToSimpleHtml(plain), rich: false })
      )
    },
    [activeResultTabs, conversations, switchResultTab]
  )

  /**
   * Copy the entire conversation history as raw text
   */
  const handleCopyResponse = useCallback(
    async (modelId: string) => {
      // Find the conversation for this model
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
          // Take a screenshot of the formatted message
          const messageElement = document.querySelector(
            `#${messageContentId}`
          ) as HTMLElement | null
          if (!messageElement) {
            showNotification('Message element not found.', 'error')
            return
          }

          // Wait for DOM to be ready (in case LatexRenderer is still rendering)
          await new Promise<void>(resolve => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                // Additional delay to ensure LatexRenderer has rendered
                setTimeout(resolve, 100)
              })
            })
          })

          // Show immediate feedback
          const copyingNotification = showNotification('Copying screenshot...', 'success')
          copyingNotification.clearAutoRemove()
          copyingNotification.setIcon(
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>'
          )

          // Store original styles that we'll modify
          const prevOverflow = messageElement.style.overflow
          const prevOverflowX = messageElement.style.overflowX
          const prevMaxHeight = messageElement.style.maxHeight
          const prevPadding = messageElement.style.padding
          const prevMargin = messageElement.style.margin

          // Expand to show all content and remove margin so the border isn't clipped
          messageElement.style.overflow = 'visible'
          messageElement.style.overflowX = 'visible'
          messageElement.style.maxHeight = 'none'
          messageElement.style.padding =
            messageElement.style.padding || getComputedStyle(messageElement).padding
          messageElement.style.margin = '0'

          try {
            // Start importing the library and waiting for repaint in parallel
            const [htmlToImage] = await Promise.all([
              import('html-to-image'),
              new Promise<void>(resolve => {
                requestAnimationFrame(() => {
                  requestAnimationFrame(() => resolve())
                })
              }),
            ])

            const toBlob = htmlToImage.toBlob

            // Use the element's own computed background color to preserve the dark theme
            // This ensures the area behind the border-radius corners matches the element background
            const computedBg = getComputedStyle(messageElement).backgroundColor
            const backgroundColor =
              computedBg && computedBg !== 'transparent' && computedBg !== 'rgba(0, 0, 0, 0)'
                ? computedBg
                : getComputedStyle(document.documentElement)
                    .getPropertyValue('--bg-tertiary')
                    .trim() || '#151520'

            // Create screenshot of the message element
            const blob = await toBlob(messageElement, {
              pixelRatio: 2, // High quality
              backgroundColor,
              style: {
                overflow: 'visible',
                overflowX: 'visible',
                maxHeight: 'none',
                margin: '0',
              },
            })

            if (blob && navigator.clipboard && window.ClipboardItem) {
              try {
                // Try to write to clipboard with retry logic
                let copySuccess = false
                let lastError: Error | null = null

                for (let attempt = 0; attempt < 3; attempt++) {
                  try {
                    await navigator.clipboard.write([
                      new window.ClipboardItem({ 'image/png': blob }),
                    ])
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
                  copyingNotification.update('Screenshot copied to clipboard!', 'success')
                } else {
                  const errorMsg = lastError
                    ? `Clipboard copy failed: ${lastError.message || lastError.name || 'Unknown error'}. Image downloaded instead.`
                    : 'Clipboard copy failed. Image downloaded instead.'
                  copyingNotification.update(errorMsg, 'error')

                  // Fallback: download the image
                  const link = document.createElement('a')
                  link.download = `message_${safeId}_${messageSafeId}.png`
                  link.href = URL.createObjectURL(blob)
                  link.click()
                  URL.revokeObjectURL(link.href)
                }
              } catch (err) {
                const error = err instanceof Error ? err : new Error(String(err))
                copyingNotification.update(
                  `Clipboard copy failed: ${error.message || error.name || 'Unknown error'}. Image downloaded instead.`,
                  'error'
                )

                // Fallback: download the image
                const link = document.createElement('a')
                link.download = `message_${safeId}_${messageSafeId}.png`
                link.href = URL.createObjectURL(blob)
                link.click()
                URL.revokeObjectURL(link.href)
              }
            } else if (blob) {
              const reason = !navigator.clipboard
                ? 'Clipboard API not available'
                : !window.ClipboardItem
                  ? 'ClipboardItem not supported'
                  : 'Unknown reason'
              copyingNotification.update(`${reason}. Image downloaded.`, 'error')
              const link = document.createElement('a')
              link.download = `message_${safeId}_${messageSafeId}.png`
              link.href = URL.createObjectURL(blob)
              link.click()
              URL.revokeObjectURL(link.href)
            } else {
              copyingNotification.update('Could not create image blob.', 'error')
            }
          } catch (err) {
            copyingNotification.update('Screenshot failed: ' + (err as Error).message, 'error')
          } finally {
            // Restore original styles
            messageElement.style.overflow = prevOverflow
            messageElement.style.overflowX = prevOverflowX
            messageElement.style.maxHeight = prevMaxHeight
            messageElement.style.padding = prevPadding
            messageElement.style.margin = prevMargin
          }
        } else {
          // Raw mode: copy the raw content as text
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
