import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useScreenshotCopy } from '../../hooks/useScreenshotCopy'
import { RESULT_TAB, createModelId, type ActiveResultTabs } from '../../types'
import { createMockConversationMessage, createMockModelConversation } from '../utils/test-factories'

const showNotification = vi.hoisted(() => vi.fn())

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
