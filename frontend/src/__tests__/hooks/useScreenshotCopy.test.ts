import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

import { useScreenshotCopy } from '../../hooks/useScreenshotCopy'
import { RESULT_TAB, createModelId, type ActiveResultTabs, type ResultTab } from '../../types'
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

function stubPngDownload() {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const createObjectURL = vi.fn(() => 'blob:screenshot')
  const revokeObjectURL = vi.fn()
  vi.spyOn(URL, 'createObjectURL').mockImplementation(createObjectURL)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObjectURL)
  return { click, createObjectURL, revokeObjectURL }
}

describe('useScreenshotCopy conversation screenshot', () => {
  const write = vi.fn()
  const writeText = vi.fn()
  const notification = {
    clearAutoRemove: vi.fn(),
    setIcon: vi.fn(),
    update: vi.fn(),
  }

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
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  function mountCard(safeId: string, html = '<p>Hello <strong>there</strong></p>') {
    const root = document.createElement('div')
    root.id = `conversation-content-${safeId}`
    root.innerHTML = html
    document.body.appendChild(root)
    return root
  }

  function renderScreenshot(
    modelId = createModelId('gpt-4'),
    tab: (typeof RESULT_TAB)[keyof typeof RESULT_TAB] = RESULT_TAB.FORMATTED,
    switchResultTab: Mock<(modelId: string, tab: ResultTab) => void> = vi.fn()
  ) {
    const conversation = createMockModelConversation({
      modelId,
      messages: [
        createMockConversationMessage({ type: 'user', content: 'Hello' }),
        createMockConversationMessage({ type: 'assistant', content: 'Hello **there**' }),
      ],
    })
    const view = renderHook(() =>
      useScreenshotCopy({
        conversations: [conversation],
        activeResultTabs: { [modelId]: tab } as ActiveResultTabs,
        switchResultTab,
      })
    )
    return { ...view, modelId, switchResultTab, conversation }
  }

  it('copies a PNG of the entire conversation', async () => {
    const modelId = createModelId('gpt-4')
    const root = mountCard('gpt-4')
    root.style.overflow = 'auto'
    root.style.maxHeight = '600px'
    root.style.paddingBottom = '916px'
    root.dataset.promptAlignPad = '896'
    const { result, switchResultTab } = renderScreenshot(modelId)
    toBlob.mockImplementation(async (node: HTMLElement) => {
      expect(node).toBe(root)
      expect(node.style.overflow).toBe('visible')
      expect(node.style.maxHeight).toBe('none')
      expect(node.style.paddingBottom).toBe('20px')
      expect(node.classList.contains('screenshot-mode')).toBe(true)
      return new Blob(['png-bytes'], { type: 'image/png' })
    })

    await result.current.handleScreenshot(modelId)

    expect(toBlob).toHaveBeenCalledTimes(1)
    const options = toBlob.mock.calls[0][1] as {
      pixelRatio: number
      style: { overflow: string; maxHeight: string }
      filter: (node: HTMLElement) => boolean
    }
    expect(options.pixelRatio).toBe(2)
    expect(options.style).toMatchObject({
      overflow: 'visible',
      maxHeight: 'none',
      paddingBottom: '20px',
    })
    const reasoning = document.createElement('div')
    reasoning.className = 'reasoning-collapsible'
    const message = document.createElement('div')
    message.className = 'conversation-message'
    expect(options.filter(reasoning)).toBe(false)
    expect(options.filter(message)).toBe(true)
    expect(write).toHaveBeenCalledTimes(1)
    const item = write.mock.calls[0][0][0] as MockClipboardItem
    expect(item.items['image/png']).toBeInstanceOf(Blob)
    expect(item.items['text/plain']).toBeUndefined()
    expect(item.items['text/html']).toBeUndefined()
    expect(showNotification).toHaveBeenCalledWith('Copying screenshot...', 'success')
    expect(notification.update).toHaveBeenCalledWith('Screenshot copied to clipboard!', 'success')
    expect(notification.update.mock.calls.some(call => call[1] === 'error')).toBe(false)
    expect(switchResultTab).not.toHaveBeenCalled()
    expect(root.style.overflow).toBe('auto')
    expect(root.style.maxHeight).toBe('600px')
    expect(root.style.paddingBottom).toBe('916px')
    expect(root.classList.contains('screenshot-mode')).toBe(false)
  })

  it('uses an info toast and downloads conversation_<id>.png when clipboard.write fails', async () => {
    write.mockRejectedValue(new DOMException('Not allowed', 'NotAllowedError'))
    const { click } = stubPngDownload()
    const modelId = createModelId('openai/gpt-4')
    mountCard('openai-gpt-4')
    const { result } = renderScreenshot(modelId)

    await result.current.handleScreenshot(modelId)

    expect(notification.update).toHaveBeenCalledWith(
      'Image downloaded — clipboard copy failed.',
      'info'
    )
    expect(notification.update.mock.calls.some(call => call[1] === 'error')).toBe(false)
    expect(click).toHaveBeenCalledTimes(1)
    const link = click.mock.instances[0] as HTMLAnchorElement
    expect(link.download).toBe('conversation_openai-gpt-4.png')
  })

  it('uses an info toast when the clipboard is unavailable and the PNG downloads', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    })
    const { click } = stubPngDownload()
    const modelId = createModelId('gpt-4')
    mountCard('gpt-4')
    const { result } = renderScreenshot(modelId)

    await result.current.handleScreenshot(modelId)

    expect(write).not.toHaveBeenCalled()
    expect(notification.update).toHaveBeenCalledWith(
      'Image downloaded — clipboard unavailable.',
      'info'
    )
    expect(click).toHaveBeenCalledTimes(1)
    const link = click.mock.instances[0] as HTMLAnchorElement
    expect(link.download).toBe('conversation_gpt-4.png')
  })

  it('switches to Formatted for the capture and restores Raw afterwards', async () => {
    const modelId = createModelId('openai/gpt-4')
    const root = mountCard('openai-gpt-4', '<pre class="raw-output">raw source</pre>')
    root.style.overflow = 'hidden'
    root.style.maxHeight = '320px'
    let formattedDuringCapture = false
    const switchResultTab = vi.fn((id: string, tab: string) => {
      formattedDuringCapture = tab === RESULT_TAB.FORMATTED
      if (tab === RESULT_TAB.FORMATTED) {
        root.innerHTML = '<div class="latex-content"><p><em>Rendered</em> thread</p></div>'
      }
      void id
    })
    toBlob.mockImplementation(async (node: HTMLElement) => {
      expect(formattedDuringCapture).toBe(true)
      expect(node.style.overflow).toBe('visible')
      expect(node.style.maxHeight).toBe('none')
      expect(node.innerHTML).toContain('Rendered')
      return new Blob(['png-bytes'], { type: 'image/png' })
    })
    const { result } = renderScreenshot(modelId, RESULT_TAB.RAW, switchResultTab)

    await result.current.handleScreenshot(modelId)

    expect(switchResultTab.mock.calls).toEqual([
      [modelId, RESULT_TAB.FORMATTED],
      [modelId, RESULT_TAB.RAW],
    ])
    expect(notification.update).toHaveBeenCalledWith('Screenshot copied to clipboard!', 'success')
    expect(root.style.overflow).toBe('hidden')
    expect(root.style.maxHeight).toBe('320px')
    expect(root.classList.contains('screenshot-mode')).toBe(false)
    expect(formattedDuringCapture).toBe(false)
  })

  it('restores the Raw tab when screenshot rendering throws', async () => {
    toBlob.mockRejectedValue(new Error('canvas tainted'))
    const modelId = createModelId('gpt-4')
    const root = mountCard('gpt-4')
    root.style.overflow = 'auto'
    root.style.maxHeight = '600px'
    const switchResultTab = vi.fn()
    const { result } = renderScreenshot(modelId, RESULT_TAB.RAW, switchResultTab)

    await result.current.handleScreenshot(modelId)

    expect(switchResultTab.mock.calls).toEqual([
      [modelId, RESULT_TAB.FORMATTED],
      [modelId, RESULT_TAB.RAW],
    ])
    expect(notification.update).toHaveBeenCalledWith('Screenshot failed: canvas tainted', 'error')
    expect(notification.update).not.toHaveBeenCalledWith(expect.any(String), 'info')
    expect(root.style.overflow).toBe('auto')
    expect(root.style.maxHeight).toBe('600px')
    expect(root.classList.contains('screenshot-mode')).toBe(false)
  })

  it('keeps an error toast when there are no messages', async () => {
    const modelId = createModelId('gpt-4')
    mountCard('gpt-4')
    const switchResultTab = vi.fn()
    const { result } = renderHook(() =>
      useScreenshotCopy({
        conversations: [createMockModelConversation({ modelId, messages: [] })],
        activeResultTabs: { [modelId]: RESULT_TAB.RAW } as ActiveResultTabs,
        switchResultTab,
      })
    )

    await result.current.handleScreenshot(modelId)

    expect(showNotification).toHaveBeenCalledWith('No messages to copy.', 'error')
    expect(toBlob).not.toHaveBeenCalled()
    expect(switchResultTab).not.toHaveBeenCalled()
    expect(notification.update).not.toHaveBeenCalled()
  })

  it('keeps an error toast when the conversation element is missing', async () => {
    const { result, switchResultTab } = renderScreenshot()

    await result.current.handleScreenshot(createModelId('gpt-4'))

    expect(showNotification).toHaveBeenCalledWith('Screenshot target not found.', 'error')
    expect(toBlob).not.toHaveBeenCalled()
    expect(switchResultTab).not.toHaveBeenCalled()
    expect(notification.update).not.toHaveBeenCalled()
  })

  it('keeps an error toast when the screenshot blob cannot be created', async () => {
    toBlob.mockResolvedValue(null)
    const { click } = stubPngDownload()
    const modelId = createModelId('gpt-4')
    mountCard('gpt-4')
    const { result } = renderScreenshot(modelId)

    await result.current.handleScreenshot(modelId)

    expect(notification.update).toHaveBeenCalledWith('Could not create image blob.', 'error')
    expect(notification.update).not.toHaveBeenCalledWith(expect.any(String), 'info')
    expect(click).not.toHaveBeenCalled()
  })

  it('keeps an error toast when screenshot rendering throws on the formatted tab', async () => {
    toBlob.mockRejectedValue(new Error('canvas tainted'))
    const { click } = stubPngDownload()
    const modelId = createModelId('gpt-4')
    mountCard('gpt-4')
    const { result } = renderScreenshot(modelId)

    await result.current.handleScreenshot(modelId)

    expect(notification.update).toHaveBeenCalledWith('Screenshot failed: canvas tainted', 'error')
    expect(click).not.toHaveBeenCalled()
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
