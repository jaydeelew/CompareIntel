/**
 * Hydrate the server-rendered /c/{slug} page with the same response
 * component the in-app share route uses.
 */
import { createRoot } from 'react-dom/client'

import css from '../components/pages/SharedComparison.css?inline'

import { ShareResponseBody } from './ShareResponseBody'

const style = document.createElement('style')
style.setAttribute('data-share-response-css', 'true')
style.textContent = css
document.head.appendChild(style)

function readSource(section: Element): string {
  const node = section.querySelector('script.share-response-source')
  if (!node?.textContent) return ''
  try {
    const parsed: unknown = JSON.parse(node.textContent)
    return typeof parsed === 'string' ? parsed : ''
  } catch {
    return ''
  }
}

function mountShareResponses() {
  document.querySelectorAll('[data-share-response]').forEach(section => {
    const host = section.querySelector('.share-response-mount')
    if (!(host instanceof HTMLElement) || host.dataset.mounted === 'true') return
    const content = readSource(section)
    host.dataset.mounted = 'true'
    createRoot(host).render(<ShareResponseBody content={content} />)
  })
}

mountShareResponses()
