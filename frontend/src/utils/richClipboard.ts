/**
 * Copy rendered chat as text/html + text/plain.
 *
 * navigator.clipboard.write must be called in the same turn as the user
 * gesture (the Proceed tap). Awaiting a screenshot first drops that gesture,
 * and image/png ClipboardItem is rejected on iOS Safari and many Android
 * Chrome versions. This helper writes HTML and plain text immediately, and
 * falls back to execCommand('copy') or writeText when rich write is missing
 * or rejected.
 */

import { plainChatToSimpleHtml } from './formattedChatClipboard'

export type RichCopyMethod = 'clipboard-item' | 'exec-command' | 'write-text'

export type RichCopyResult =
  { ok: true; method: RichCopyMethod; rich: boolean } | { ok: false; reason: string }

export interface CopyRichTextOptions {
  plain: string
  /** Rendered HTML already in hand. Copied synchronously. */
  html?: string
  /**
   * HTML that is not ready yet (for example the formatted tab still has to
   * paint). Passed into ClipboardItem so write() itself stays inside the
   * user gesture.
   */
  htmlPromise?: Promise<string>
  /**
   * False when `html` is only a plain-text wrapper, not the rendered chat.
   * Defaults to true when html is non-empty.
   */
  rich?: boolean
}

type ClipboardItemCtor = {
  new (items: Record<string, Blob | Promise<Blob>>): ClipboardItem
  supports?: (type: string) => boolean
}

function clipboardItemConstructor(): ClipboardItemCtor | null {
  const ctor = window.ClipboardItem as ClipboardItemCtor | undefined
  return ctor ?? null
}

function clipboardItemSupports(type: string): boolean {
  const ctor = clipboardItemConstructor()
  if (!ctor) return false
  if (typeof ctor.supports !== 'function') return true
  try {
    return ctor.supports(type)
  } catch {
    return false
  }
}

/** True when a touch browser should copy from a DOM selection before write(). */
export function preferSynchronousDomCopy(): boolean {
  if (!clipboardItemSupports('text/html')) return true
  return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0
}

export function canDeferRichHtmlWrite(): boolean {
  return typeof navigator.clipboard?.write === 'function' && clipboardItemSupports('text/html')
}

function describeClipboardError(error: unknown): string {
  if (error instanceof DOMException) return error.message || error.name || 'Clipboard unavailable'
  if (error instanceof Error) return error.message || error.name || 'Clipboard unavailable'
  return 'Clipboard unavailable'
}

function blobFor(value: string, type: string): Blob {
  return new Blob([value], { type })
}

function startClipboardWrite(
  html: string,
  plain: string
): { promise: Promise<void>; rich: boolean } | null {
  const ctor = clipboardItemConstructor()
  const write = navigator.clipboard?.write
  if (!ctor || typeof write !== 'function') return null

  const includeHtml = clipboardItemSupports('text/html')
  const includePlain = clipboardItemSupports('text/plain') || !includeHtml
  if (!includeHtml && !includePlain) return null

  const promised: Record<string, Promise<Blob>> = {}
  const blobs: Record<string, Blob> = {}
  if (includePlain) {
    const plainBlob = blobFor(plain, 'text/plain')
    promised['text/plain'] = Promise.resolve(plainBlob)
    blobs['text/plain'] = plainBlob
  }
  if (includeHtml) {
    const htmlBlob = blobFor(html, 'text/html')
    promised['text/html'] = Promise.resolve(htmlBlob)
    blobs['text/html'] = htmlBlob
  }

  try {
    return { promise: write.call(navigator.clipboard, [new ctor(promised)]), rich: includeHtml }
  } catch {
    try {
      return { promise: write.call(navigator.clipboard, [new ctor(blobs)]), rich: includeHtml }
    } catch {
      return null
    }
  }
}

function startDeferredClipboardWrite(
  htmlPromise: Promise<string>,
  plain: string
): { promise: Promise<boolean> } | null {
  const ctor = clipboardItemConstructor()
  const write = navigator.clipboard?.write
  if (!ctor || typeof write !== 'function' || !clipboardItemSupports('text/html')) return null

  let rich = false
  const data: Record<string, Promise<Blob>> = {
    'text/plain': Promise.resolve(blobFor(plain, 'text/plain')),
    'text/html': htmlPromise.then(html => {
      const trimmed = html.trim()
      rich = trimmed.length > 0
      return blobFor(trimmed || `<meta charset="utf-8"><p></p>`, 'text/html')
    }),
  }

  try {
    const promise = write.call(navigator.clipboard, [new ctor(data)]).then(() => rich)
    return { promise }
  } catch {
    return null
  }
}

/**
 * Select an on-screen (but invisible) node and copy it.
 * Off-screen nodes are ignored by iOS Safari. A copy listener sets both MIME
 * types when clipboardData exists; otherwise the selection itself is copied.
 */
export function copyHtmlWithExecCommand(html: string, plain: string): boolean {
  const host = document.createElement('div')
  host.contentEditable = 'true'
  host.setAttribute('aria-hidden', 'true')
  host.style.position = 'fixed'
  host.style.top = '0'
  host.style.left = '0'
  host.style.width = '2px'
  host.style.height = '2px'
  host.style.opacity = '0'
  host.style.pointerEvents = 'none'
  host.style.userSelect = 'text'
  host.style.setProperty('-webkit-user-select', 'text')
  host.innerHTML = html
  document.body.appendChild(host)

  const selection = document.getSelection()
  const previous: Range[] = []
  if (selection) {
    for (let i = 0; i < selection.rangeCount; i += 1) {
      previous.push(selection.getRangeAt(i).cloneRange())
    }
    selection.removeAllRanges()
    const range = document.createRange()
    range.selectNodeContents(host)
    selection.addRange(range)
  }

  let wrote = false
  const onCopy = (event: ClipboardEvent) => {
    const data = event.clipboardData
    if (!data) return
    try {
      data.setData('text/plain', plain)
      data.setData('text/html', html)
      event.preventDefault()
      wrote = true
    } catch {
      // Keep the browser's default copy of the selected node.
    }
  }

  document.addEventListener('copy', onCopy, true)
  let commandOk = false
  try {
    commandOk = document.execCommand('copy')
  } catch {
    commandOk = false
  }
  document.removeEventListener('copy', onCopy, true)

  selection?.removeAllRanges()
  if (selection) {
    for (const range of previous) selection.addRange(range)
  }
  host.remove()
  return wrote || commandOk
}

function copyPlainWithTextarea(plain: string): boolean {
  const textarea = document.createElement('textarea')
  textarea.value = plain
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '0'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  textarea.remove()
  return ok
}

/** Plain text only. Uses writeText, then a textarea when that API is missing or rejected. */
export async function copyPlainText(plain: string): Promise<boolean> {
  const writeText = navigator.clipboard?.writeText
  if (typeof writeText === 'function') {
    try {
      await writeText.call(navigator.clipboard, plain)
      return true
    } catch {
      // writeText can reject once the Proceed gesture has ended. The textarea
      // path still succeeds on some browsers.
    }
  }
  return copyPlainWithTextarea(plain)
}

export async function copyRichText(options: CopyRichTextOptions): Promise<RichCopyResult> {
  const plain = options.plain
  const immediateHtml = options.html?.trim() ? options.html : undefined
  const wantsRich = options.rich !== false && Boolean(immediateHtml)

  if (immediateHtml) {
    if (preferSynchronousDomCopy()) {
      if (copyHtmlWithExecCommand(immediateHtml, plain)) {
        return { ok: true, method: 'exec-command', rich: wantsRich }
      }
    }

    const started = startClipboardWrite(immediateHtml, plain)
    if (started) {
      try {
        await started.promise
        return { ok: true, method: 'clipboard-item', rich: started.rich && wantsRich }
      } catch (error) {
        if (!preferSynchronousDomCopy() && copyHtmlWithExecCommand(immediateHtml, plain)) {
          return { ok: true, method: 'exec-command', rich: wantsRich }
        }
        if (await copyPlainText(plain)) {
          return { ok: true, method: 'write-text', rich: false }
        }
        return { ok: false, reason: describeClipboardError(error) }
      }
    }

    if (!preferSynchronousDomCopy() && copyHtmlWithExecCommand(immediateHtml, plain)) {
      return { ok: true, method: 'exec-command', rich: wantsRich }
    }
    if (await copyPlainText(plain)) {
      return { ok: true, method: 'write-text', rich: false }
    }
    return { ok: false, reason: 'Clipboard unavailable' }
  }

  if (options.htmlPromise) {
    const started = startDeferredClipboardWrite(options.htmlPromise, plain)
    if (started) {
      try {
        const rich = await started.promise
        return { ok: true, method: 'clipboard-item', rich }
      } catch (error) {
        if (copyHtmlWithExecCommand(plainChatToSimpleHtml(plain), plain)) {
          return { ok: true, method: 'exec-command', rich: false }
        }
        if (await copyPlainText(plain)) {
          return { ok: true, method: 'write-text', rich: false }
        }
        return { ok: false, reason: describeClipboardError(error) }
      }
    }
  }

  if (await copyPlainText(plain)) {
    return { ok: true, method: 'write-text', rich: false }
  }
  if (copyHtmlWithExecCommand(plainChatToSimpleHtml(plain), plain)) {
    return { ok: true, method: 'exec-command', rich: false }
  }
  return { ok: false, reason: 'Clipboard unavailable' }
}
