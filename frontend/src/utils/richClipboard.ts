/**
 * Plain-text clipboard writes for prompt copy.
 *
 * Uses writeText, then a textarea when that API is missing or rejected
 * (for example a non-HTTPS LAN address, or after the Proceed gesture ends).
 */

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
