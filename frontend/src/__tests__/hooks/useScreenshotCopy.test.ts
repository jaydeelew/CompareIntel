import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useScreenshotCopy } from '../../hooks/useScreenshotCopy'
import { RESULT_TAB, createModelId, type ActiveResultTabs } from '../../types'
import { getSafeId } from '../../utils'
import { createMockConversationMessage, createMockModelConversation } from '../utils/test-factories'

const showNotification = vi.hoisted(() => vi.fn())
const toBlob = vi.hoisted(() => vi.fn())

vi.mock('../../utils', async importOriginal => {
  const actual = await importOriginal<typeof import('../../utils')>()
  return {
    ...actual,
    showNotification: (...args: unknown[]) => showNotification(...args),
  }
})

vi.mock('../../utils/logger', () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('html-to-image', () => ({
  toBlob: (...args: unknown[]) => toBlob(...args),
}))

class MockClipboardItem {
  items: Record<string, Blob | Promise<Blob>>
  constructor(items: Record<string, Blob | Promise<Blob>>) {
    this.items = items
  }
  static supports() {
    return true
  }
}

function blobText(value: Blob | Promise<Blob>): Promise<string> {
  return Promise.resolve(value).then(
    blob =>
      new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsText(blob)
      })
  )
}

describe('useScreenshotCopy formatted chat', () => {
  const write = vi.fn()
  const writeText = vi.fn()

  beforeEach(() => {
    showNotification.mockReset()
    write.mockReset()
    writeText.mockReset()
    write.mockImplementation(async (items: MockClipboardItem[]) => {
      await Promise.all(Object.values(items[0].items))
    })
    writeText.mockResolvedValue(undefined)
    vi.stubGlobal('ClipboardItem', MockClipboardItem)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write, writeText },
    })
    Object.defineProperty(navigator, 'maxTouchPoints', {
      configurable: true,
      value: 0,
    })
    document.execCommand = vi.fn(() => false) as typeof document.execCommand
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  function mountCard(modelId: string, html: string) {
    const root = document.createElement('div')
    root.id = `conversation-content-${modelId}`
    root.innerHTML = html
    document.body.appendChild(root)
    return root
  }

  it('copies rendered HTML and plain text without an error toast', async () => {
    const modelId = createModelId('gpt-4')
    mountCard(modelId, '<div class="latex-content"><p>Hello <strong>there</strong></p></div>')
    const conversation = createMockModelConversation({
      modelId,
      messages: [
        createMockConversationMessage({ type: 'user', content: 'Hello' }),
        createMockConversationMessage({ type: 'assistant', content: 'Hello **there**' }),
      ],
    })

    const { result } = renderHook(() =>
      useScreenshotCopy({
        conversations: [conversation],
        activeResultTabs: { [modelId]: RESULT_TAB.FORMATTED } as ActiveResultTabs,
        switchResultTab: vi.fn(),
      })
    )

    await result.current.handleScreenshot(modelId)

    expect(write).toHaveBeenCalledTimes(1)
    const item = write.mock.calls[0][0][0] as MockClipboardItem
    expect(await blobText(item.items['text/html'])).toContain('<strong>there</strong>')
    expect(await blobText(item.items['text/plain'])).toContain('Hello **there**')
    expect(showNotification).toHaveBeenCalledWith('Formatted chat copied to clipboard!', 'success')
    expect(showNotification).not.toHaveBeenCalledWith(expect.stringMatching(/fail|error/i), 'error')
  })

  it('succeeds through execCommand when ClipboardItem write is rejected', async () => {
    const modelId = createModelId('gpt-4')
    mountCard(modelId, '<div class="latex-content"><p>Answer</p></div>')
    write.mockRejectedValue(new DOMException('NotAllowedError', 'NotAllowedError'))
    document.execCommand = vi.fn(() => true) as typeof document.execCommand
    const conversation = createMockModelConversation({
      modelId,
      messages: [createMockConversationMessage({ type: 'assistant', content: 'Answer' })],
    })

    const { result } = renderHook(() =>
      useScreenshotCopy({
        conversations: [conversation],
        activeResultTabs: { [modelId]: RESULT_TAB.FORMATTED } as ActiveResultTabs,
        switchResultTab: vi.fn(),
      })
    )

    await result.current.handleScreenshot(modelId)

    expect(showNotification).toHaveBeenCalledWith('Formatted chat copied to clipboard!', 'success')
    expect(showNotification.mock.calls.some(call => call[1] === 'error')).toBe(false)
  })

  it('copies from the formatted tab after Proceed-style invocation while the raw tab is showing', async () => {
    const modelId = createModelId('openai/gpt-4')
    const safeId = 'openai-gpt-4'
    mountCard(safeId, '<pre class="raw-output">raw source</pre>')
    const switchResultTab = vi.fn((id: string, tab: string) => {
      if (tab === RESULT_TAB.FORMATTED) {
        const root = document.getElementById(`conversation-content-${safeId}`)
        if (root) {
          root.innerHTML = '<div class="latex-content"><p><em>Rendered</em></p></div>'
        }
      }
      void id
    })
    const conversation = createMockModelConversation({
      modelId,
      messages: [createMockConversationMessage({ type: 'assistant', content: 'Rendered source' })],
    })

    const { result } = renderHook(() =>
      useScreenshotCopy({
        conversations: [conversation],
        activeResultTabs: { [modelId]: RESULT_TAB.RAW } as ActiveResultTabs,
        switchResultTab,
      })
    )

    await result.current.handleScreenshot(modelId)

    expect(switchResultTab).toHaveBeenCalledWith(modelId, RESULT_TAB.FORMATTED)
    expect(switchResultTab).toHaveBeenCalledWith(modelId, RESULT_TAB.RAW)
    const item = write.mock.calls[0][0][0] as MockClipboardItem
    expect(await blobText(item.items['text/html'])).toContain('<em>Rendered</em>')
    expect(showNotification).toHaveBeenCalledWith('Formatted chat copied to clipboard!', 'success')
  })

  it('shows an error only when rich and plain clipboard writes both fail', async () => {
    const modelId = createModelId('gpt-4')
    mountCard(modelId, '<div class="latex-content"><p>Answer</p></div>')
    write.mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    writeText.mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    document.execCommand = vi.fn(() => false) as typeof document.execCommand
    const conversation = createMockModelConversation({
      modelId,
      messages: [createMockConversationMessage({ type: 'assistant', content: 'Answer' })],
    })

    const { result } = renderHook(() =>
      useScreenshotCopy({
        conversations: [conversation],
        activeResultTabs: { [modelId]: RESULT_TAB.FORMATTED } as ActiveResultTabs,
        switchResultTab: vi.fn(),
      })
    )

    await result.current.handleScreenshot(modelId)

    expect(showNotification).toHaveBeenCalledWith(
      expect.stringMatching(/Couldn't copy the formatted chat/),
      'error'
    )
    expect(showNotification).not.toHaveBeenCalledWith(
      'Formatted chat copied to clipboard!',
      'success'
    )
  })

  it('uses the DOM copy path on touch and still reports success', async () => {
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 })
    document.execCommand = vi.fn(() => true) as typeof document.execCommand
    const modelId = createModelId('gpt-4')
    mountCard(modelId, '<div class="latex-content"><p>Mobile</p></div>')
    const conversation = createMockModelConversation({
      modelId,
      messages: [createMockConversationMessage({ type: 'assistant', content: 'Mobile' })],
    })

    const { result } = renderHook(() =>
      useScreenshotCopy({
        conversations: [conversation],
        activeResultTabs: { [modelId]: RESULT_TAB.FORMATTED } as ActiveResultTabs,
        switchResultTab: vi.fn(),
      })
    )

    await result.current.handleScreenshot(modelId)

    expect(write).not.toHaveBeenCalled()
    expect(showNotification).toHaveBeenCalledWith('Formatted chat copied to clipboard!', 'success')
  })
})

describe('useScreenshotCopy per-message copy', () => {
  const write = vi.fn()
  const writeText = vi.fn()
  const notification = {
    clearAutoRemove: vi.fn(),
    setIcon: vi.fn(),
    update: vi.fn(),
  }
  const prompt = 'Compare **this** prompt'

  beforeEach(() => {
    showNotification.mockReset()
    showNotification.mockImplementation(() => notification)
    notification.clearAutoRemove.mockClear()
    notification.setIcon.mockClear()
    notification.update.mockClear()
    write.mockReset()
    writeText.mockReset()
    toBlob.mockReset()
    write.mockImplementation(async (items: MockClipboardItem[]) => {
      await Promise.all(Object.values(items[0].items))
    })
    writeText.mockResolvedValue(undefined)
    toBlob.mockResolvedValue(new Blob(['png-bytes'], { type: 'image/png' }))
    vi.stubGlobal('ClipboardItem', MockClipboardItem)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write, writeText },
    })
    Object.defineProperty(navigator, 'maxTouchPoints', {
      configurable: true,
      value: 0,
    })
    document.execCommand = vi.fn(() => false) as typeof document.execCommand
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  function renderCopy(tab: (typeof RESULT_TAB)[keyof typeof RESULT_TAB] = RESULT_TAB.FORMATTED) {
    const modelId = createModelId('gpt-4')
    const switchResultTab = vi.fn()
    const view = renderHook(() =>
      useScreenshotCopy({
        conversations: [],
        activeResultTabs: { [modelId]: tab } as ActiveResultTabs,
        switchResultTab,
      })
    )
    return { ...view, modelId, switchResultTab }
  }

  function mountMessage(modelId: string, messageId: string) {
    const el = document.createElement('div')
    el.id = `message-content-${getSafeId(modelId)}-${getSafeId(messageId)}`
    el.innerHTML = '<p><strong>Rendered</strong> reply</p>'
    document.body.appendChild(el)
    return el
  }

  it('copies only the raw prompt text on the formatted tab', async () => {
    const { result, modelId, switchResultTab } = renderCopy(RESULT_TAB.FORMATTED)
    mountMessage(modelId, 'user-1')

    await result.current.handleCopyMessage(modelId, 'user-1', prompt, 'user')

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(prompt)
    expect(write).not.toHaveBeenCalled()
    expect(toBlob).not.toHaveBeenCalled()
    expect(switchResultTab).not.toHaveBeenCalled()
    expect(showNotification).toHaveBeenCalledWith('Prompt copied to clipboard!', 'success')
    expect(showNotification).not.toHaveBeenCalledWith('Copying screenshot...', 'success')
  })

  it('copies the raw prompt on the raw tab without the assistant text toast', async () => {
    const { result, modelId } = renderCopy(RESULT_TAB.RAW)

    await result.current.handleCopyMessage(modelId, 'user-1', prompt, 'user')

    expect(writeText).toHaveBeenCalledWith(prompt)
    expect(toBlob).not.toHaveBeenCalled()
    expect(showNotification).toHaveBeenCalledWith('Prompt copied to clipboard!', 'success')
    expect(showNotification).not.toHaveBeenCalledWith('Message copied to clipboard!', 'success')
  })

  it('falls back to execCommand when writeText is missing', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    })
    let copied = ''
    document.execCommand = vi.fn(() => {
      copied = document.querySelector('textarea')?.value ?? ''
      return true
    }) as typeof document.execCommand
    const { result, modelId } = renderCopy()

    await result.current.handleCopyMessage(modelId, 'user-1', prompt, 'user')

    expect(copied).toBe(prompt)
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(writeText).not.toHaveBeenCalled()
    expect(toBlob).not.toHaveBeenCalled()
    expect(showNotification).toHaveBeenCalledWith('Prompt copied to clipboard!', 'success')
  })

  it('falls back to execCommand when clipboard exists without writeText', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write },
    })
    document.execCommand = vi.fn(() => true) as typeof document.execCommand
    const { result, modelId } = renderCopy()

    await result.current.handleCopyMessage(modelId, 'user-1', prompt, 'user')

    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(write).not.toHaveBeenCalled()
    expect(showNotification).toHaveBeenCalledWith('Prompt copied to clipboard!', 'success')
  })

  it('reports a failure when writeText and the textarea fallback both fail', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    })
    const { result, modelId } = renderCopy()

    await result.current.handleCopyMessage(modelId, 'user-1', prompt, 'user')

    expect(showNotification).toHaveBeenCalledWith('Failed to copy prompt.', 'error')
    expect(toBlob).not.toHaveBeenCalled()
  })

  it('still screenshots a formatted model response', async () => {
    const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)
    mountMessage(modelId, 'assistant-1')

    await result.current.handleCopyMessage(
      modelId,
      'assistant-1',
      'Rendered **reply**',
      'assistant'
    )

    expect(toBlob).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledTimes(1)
    const item = write.mock.calls[0][0][0] as MockClipboardItem
    expect(item.items['image/png']).toBeInstanceOf(Blob)
    expect(item.items['text/plain']).toBeUndefined()
    expect(item.items['text/html']).toBeUndefined()
    expect(writeText).not.toHaveBeenCalled()
    expect(showNotification).toHaveBeenCalledWith('Copying screenshot...', 'success')
    expect(notification.update).toHaveBeenCalledWith('Screenshot copied to clipboard!', 'success')
    expect(showNotification).not.toHaveBeenCalledWith('Prompt copied to clipboard!', 'success')
  })

  it('still screenshots a formatted model response when the message type is omitted', async () => {
    const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)
    mountMessage(modelId, 'assistant-1')

    await result.current.handleCopyMessage(modelId, 'assistant-1', 'Rendered **reply**')

    expect(toBlob).toHaveBeenCalledTimes(1)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('still copies a raw model response with writeText and the existing toast', async () => {
    const { result, modelId } = renderCopy(RESULT_TAB.RAW)
    const reply = 'Rendered **reply**'

    await result.current.handleCopyMessage(modelId, 'assistant-1', reply, 'assistant')

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(reply)
    expect(toBlob).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(document.execCommand).not.toHaveBeenCalled()
    expect(showNotification).toHaveBeenCalledWith('Message copied to clipboard!', 'success')
  })

  it('keeps the existing failure toast when a raw model response cannot be copied', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const { result, modelId } = renderCopy(RESULT_TAB.RAW)

    await result.current.handleCopyMessage(modelId, 'assistant-1', 'reply', 'assistant')

    expect(showNotification).toHaveBeenCalledWith('Failed to copy message.', 'error')
    expect(showNotification).not.toHaveBeenCalledWith('Failed to copy prompt.', 'error')
    expect(toBlob).not.toHaveBeenCalled()
  })

  function stubPngDownload() {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const createObjectURL = vi.fn(() => 'blob:screenshot')
    const revokeObjectURL = vi.fn()
    vi.spyOn(URL, 'createObjectURL').mockImplementation(createObjectURL)
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObjectURL)
    return { click, createObjectURL, revokeObjectURL }
  }

  it('uses an info toast when clipboard.write fails and the PNG downloads', async () => {
    write.mockRejectedValue(new DOMException('Not allowed', 'NotAllowedError'))
    const { click } = stubPngDownload()
    const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)
    mountMessage(modelId, 'assistant-1')

    await result.current.handleCopyMessage(
      modelId,
      'assistant-1',
      'Rendered **reply**',
      'assistant'
    )

    expect(notification.update).toHaveBeenCalledWith(
      'Image downloaded — clipboard copy failed.',
      'info'
    )
    expect(notification.update.mock.calls.some(call => call[1] === 'error')).toBe(false)
    expect(click).toHaveBeenCalledTimes(1)
    const link = click.mock.instances[0] as HTMLAnchorElement
    expect(link.download).toBe('message_gpt-4_assistant-1.png')
  })

  it('uses an info toast when an unexpected clipboard error still downloads the PNG', async () => {
    const denied = new Error('denied')
    Object.defineProperty(denied, 'message', {
      get() {
        throw new Error('message access failed')
      },
    })
    write.mockRejectedValue(denied)
    const { click } = stubPngDownload()
    const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)
    mountMessage(modelId, 'assistant-1')

    await result.current.handleCopyMessage(
      modelId,
      'assistant-1',
      'Rendered **reply**',
      'assistant'
    )

    expect(notification.update).toHaveBeenCalledWith(
      'Image downloaded — clipboard copy failed.',
      'info'
    )
    expect(notification.update.mock.calls.some(call => call[1] === 'error')).toBe(false)
    expect(click).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      'navigator.clipboard',
      () => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: undefined,
        })
      },
    ],
    [
      'ClipboardItem',
      () => {
        vi.stubGlobal('ClipboardItem', undefined)
      },
    ],
  ])(
    'uses an info toast when %s is unavailable and the PNG downloads',
    async (_label, hideClipboard) => {
      hideClipboard()
      const { click } = stubPngDownload()
      const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)
      mountMessage(modelId, 'assistant-1')

      await result.current.handleCopyMessage(
        modelId,
        'assistant-1',
        'Rendered **reply**',
        'assistant'
      )

      expect(write).not.toHaveBeenCalled()
      expect(notification.update).toHaveBeenCalledWith(
        'Image downloaded — clipboard unavailable.',
        'info'
      )
      expect(notification.update.mock.calls.some(call => call[1] === 'error')).toBe(false)
      expect(click).toHaveBeenCalledTimes(1)
      const link = click.mock.instances[0] as HTMLAnchorElement
      expect(link.download).toBe('message_gpt-4_assistant-1.png')
    }
  )

  it('keeps an error toast when the screenshot blob cannot be created', async () => {
    toBlob.mockResolvedValue(null)
    const { click } = stubPngDownload()
    const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)
    mountMessage(modelId, 'assistant-1')

    await result.current.handleCopyMessage(
      modelId,
      'assistant-1',
      'Rendered **reply**',
      'assistant'
    )

    expect(notification.update).toHaveBeenCalledWith('Could not create image blob.', 'error')
    expect(notification.update).not.toHaveBeenCalledWith(expect.any(String), 'info')
    expect(click).not.toHaveBeenCalled()
  })

  it('keeps an error toast when screenshot rendering throws', async () => {
    toBlob.mockRejectedValue(new Error('canvas tainted'))
    const { click } = stubPngDownload()
    const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)
    mountMessage(modelId, 'assistant-1')

    await result.current.handleCopyMessage(
      modelId,
      'assistant-1',
      'Rendered **reply**',
      'assistant'
    )

    expect(notification.update).toHaveBeenCalledWith('Screenshot failed: canvas tainted', 'error')
    expect(notification.update).not.toHaveBeenCalledWith(expect.any(String), 'info')
    expect(click).not.toHaveBeenCalled()
  })

  it('keeps an error toast when the formatted message element is missing', async () => {
    const { click } = stubPngDownload()
    const { result, modelId } = renderCopy(RESULT_TAB.FORMATTED)

    await result.current.handleCopyMessage(
      modelId,
      'assistant-1',
      'Rendered **reply**',
      'assistant'
    )

    expect(showNotification).toHaveBeenCalledWith('Message element not found.', 'error')
    expect(notification.update).not.toHaveBeenCalled()
    expect(toBlob).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
  })
})
