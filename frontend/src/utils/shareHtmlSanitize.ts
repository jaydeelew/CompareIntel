/**
 * Sanitize HTML produced by LatexRenderer before it is inserted on a public
 * share page. The renderer is unchanged; this pass only drops markup and URLs
 * that must not run as untrusted content.
 */

export const SHARE_LINK_REL = 'noopener noreferrer nofollow'

const FORBIDDEN_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'form',
  'base',
  'meta',
  'link',
  'frame',
  'frameset',
  'applet',
  'foreignobject',
  'noscript',
])

/** Browsers ignore ASCII controls and spaces inside a scheme. */
function normalizeUrl(value: string): string {
  let out = ''
  for (const char of value) {
    if (char.charCodeAt(0) > 32) out += char
  }
  return out
}

function isFragmentHref(value: string): boolean {
  return value.startsWith('#') && !value.toLowerCase().includes('javascript')
}

function isHttpOrMailto(value: string): boolean {
  return /^(https?:|mailto:)/i.test(value)
}

/** http(s), mailto, or an in-page fragment. No javascript:, data:, or protocol-relative URLs. */
export function isSafeShareHref(value: string): boolean {
  const normalized = normalizeUrl(value.trim())
  if (!normalized || normalized.startsWith('//')) return false
  if (isFragmentHref(normalized)) return true
  return isHttpOrMailto(normalized)
}

function isSafeResourceUrl(value: string): boolean {
  const normalized = normalizeUrl(value.trim())
  if (!normalized || normalized.startsWith('//')) return false
  return /^https?:/i.test(normalized)
}

function isUrlAttribute(name: string): boolean {
  const lower = name.toLowerCase()
  return (
    lower === 'href' ||
    lower === 'src' ||
    lower === 'srcset' ||
    lower === 'action' ||
    lower === 'formaction' ||
    lower === 'poster' ||
    lower.endsWith(':href')
  )
}

function styleIsSafe(value: string): boolean {
  const compact = normalizeUrl(value).toLowerCase()
  return (
    !compact.includes('javascript:') &&
    !compact.includes('expression(') &&
    !compact.includes('expression\\') &&
    !compact.includes('@import') &&
    !compact.includes('behavior:') &&
    !/url\(/i.test(value)
  )
}

function unwrap(element: Element) {
  const parent = element.parentNode
  if (!parent) return
  while (element.firstChild) parent.insertBefore(element.firstChild, element)
  element.remove()
}

function sanitizeAttributes(element: Element) {
  for (const name of [...element.getAttributeNames()]) {
    const lower = name.toLowerCase()
    if (lower.startsWith('on') || lower === 'srcdoc') {
      element.removeAttribute(name)
      continue
    }
    if (lower === 'style') {
      const style = element.getAttribute(name) ?? ''
      if (!styleIsSafe(style)) element.removeAttribute(name)
      continue
    }
    if (lower === 'srcset' || lower === 'action' || lower === 'formaction') {
      element.removeAttribute(name)
      continue
    }
    if (!isUrlAttribute(name)) continue
    const value = element.getAttribute(name) ?? ''
    const tag = element.tagName.toLowerCase()
    const safe = tag === 'a' && lower === 'href' ? isSafeShareHref(value) : isSafeResourceUrl(value)
    if (!safe) element.removeAttribute(name)
  }
}

function sanitizeTree(node: Node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue
    const element = child as Element
    if (FORBIDDEN_TAGS.has(element.tagName.toLowerCase())) {
      element.remove()
      continue
    }
    sanitizeAttributes(element)
    sanitizeTree(element)
  }
}

function applyLinkPolicy(root: ParentNode) {
  for (const anchor of [...root.querySelectorAll('a')]) {
    const href = anchor.getAttribute('href')
    if (href == null || !isSafeShareHref(href)) {
      unwrap(anchor)
      continue
    }
    const normalized = normalizeUrl(href.trim())
    if (isFragmentHref(normalized)) continue
    anchor.setAttribute('href', normalized)
    anchor.setAttribute('target', '_blank')
    anchor.setAttribute('rel', SHARE_LINK_REL)
  }

  for (const image of [...root.querySelectorAll('img')]) {
    const src = image.getAttribute('src')
    if (src == null || !isSafeResourceUrl(src)) image.remove()
  }
}

/**
 * Return HTML that is safe to assign to innerHTML on a public share page.
 * Formatting tags, KaTeX, and http(s)/mailto links are kept.
 */
export function sanitizeShareHtml(dirty: string): string {
  if (!dirty) return ''
  const doc = new DOMParser().parseFromString(dirty, 'text/html')
  sanitizeTree(doc.body)
  applyLinkPolicy(doc.body)
  return doc.body.innerHTML
}
