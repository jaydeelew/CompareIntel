import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { copyRichText } from '../richClipboard'

class MockClipboardItem {
  items: Record<string, Blob | Promise<Blob>>
  constructor(items: Record<string, Blob | Promise<Blob>>) {
    this.items = items
  }
  static supports(type: string) {
    return supportedTypes[type] !== false
  }
}

const supportedTypes: Record<string, boolean> = {}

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

describe('copyRichText', () => {
  const write = vi.fn()
  const writeText = vi.fn()
  let execCommand: ReturnType<typeof vi.fn>

  beforeEach(() => {
    write.mockReset()
    writeText.mockReset()
    supportedTypes['text/html'] = true
    supportedTypes['text/plain'] = true
    vi.stubGlobal('ClipboardItem', MockClipboardItem)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write, writeText },
    })
    Object.defineProperty(navigator, 'maxTouchPoints', {
      configurable: true,
      value: 0,
    })
    execCommand = vi.fn(() => false)
    document.execCommand = execCommand as typeof document.execCommand
    write.mockImplementation(async (items: MockClipboardItem[]) => {
      await Promise.all(Object.values(items[0].items))
    })
    writeText.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('writes rich HTML and plain text with ClipboardItem', async () => {
    const result = await copyRichText({
      plain: 'You:\nHello',
      html: '<meta charset="utf-8"><p>Hello <strong>there</strong></p>',
    })

    expect(result).toEqual({ ok: true, method: 'clipboard-item', rich: true })
    expect(write).toHaveBeenCalledTimes(1)
    const item = write.mock.calls[0][0][0] as MockClipboardItem
    expect(await blobText(item.items['text/html'])).toContain('<strong>there</strong>')
    expect(await blobText(item.items['text/plain'])).toBe('You:\nHello')
    expect(execCommand).not.toHaveBeenCalled()
  })

  it('falls back to execCommand when ClipboardItem write is rejected', async () => {
    write.mockRejectedValue(new DOMException('Document is not focused', 'NotAllowedError'))
    const setData = vi.fn()
    execCommand.mockImplementation((command: string) => {
      if (command !== 'copy') return false
      const event = new Event('copy', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { setData } })
      document.dispatchEvent(event)
      return false
    })

    const result = await copyRichText({
      plain: 'Assistant:\nAnswer',
      html: '<meta charset="utf-8"><p>Answer</p>',
    })

    expect(result).toEqual({ ok: true, method: 'exec-command', rich: true })
    expect(setData).toHaveBeenCalledWith('text/html', '<meta charset="utf-8"><p>Answer</p>')
    expect(setData).toHaveBeenCalledWith('text/plain', 'Assistant:\nAnswer')
  })

  it('uses execCommand on touch devices before ClipboardItem, without an error', async () => {
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 })
    execCommand.mockReturnValue(true)

    const result = await copyRichText({
      plain: 'You:\nHi',
      html: '<meta charset="utf-8"><p>Hi</p>',
    })

    expect(result).toEqual({ ok: true, method: 'exec-command', rich: true })
    expect(write).not.toHaveBeenCalled()
  })

  it('uses ClipboardItem on touch when the DOM selection copy fails', async () => {
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 })
    execCommand.mockReturnValue(false)

    const result = await copyRichText({
      plain: 'You:\nHi',
      html: '<meta charset="utf-8"><p>Hi</p>',
    })

    expect(result).toEqual({ ok: true, method: 'clipboard-item', rich: true })
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('copies plain text when rich HTML is unsupported', async () => {
    supportedTypes['text/html'] = false
    execCommand.mockReturnValue(false)

    const result = await copyRichText({
      plain: 'You:\nHi',
      html: '<meta charset="utf-8"><p>Hi</p>',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.rich).toBe(false)
      expect(['clipboard-item', 'write-text', 'exec-command']).toContain(result.method)
    }
  })

  it('reports failure when every clipboard path rejects', async () => {
    write.mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    writeText.mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    execCommand.mockReturnValue(false)

    const result = await copyRichText({
      plain: 'You:\nHi',
      html: '<meta charset="utf-8"><p>Hi</p>',
    })

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toMatch(/denied|NotAllowed/i)
  })

  it('keeps a deferred HTML write inside the clipboard call', async () => {
    let resolveHtml: (html: string) => void = () => {}
    const htmlPromise = new Promise<string>(resolve => {
      resolveHtml = resolve
    })

    const pending = copyRichText({ plain: 'You:\nLater', htmlPromise })
    expect(write).toHaveBeenCalledTimes(1)

    resolveHtml('<meta charset="utf-8"><p><em>Later</em></p>')
    const result = await pending
    const item = write.mock.calls[0][0][0] as MockClipboardItem
    await blobText(item.items['text/html'])

    expect(result).toEqual({ ok: true, method: 'clipboard-item', rich: true })
    expect(await blobText(item.items['text/html'])).toContain('<em>Later</em>')
    expect(await blobText(item.items['text/plain'])).toBe('You:\nLater')
  })
})
