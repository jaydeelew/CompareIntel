import { isAttachOpenedTabMessage } from '../shared/openedTab'

/** Re-read the toolbar tab when the service worker says the icon just opened the panel. */
export function subscribeToOpenedTab(onOpen: () => void): () => void {
  const runtime = globalThis.chrome?.runtime
  if (!runtime?.onMessage?.addListener) return () => undefined

  const listener = (message: unknown) => {
    if (isAttachOpenedTabMessage(message)) onOpen()
  }
  runtime.onMessage.addListener(listener)
  return () => {
    runtime.onMessage.removeListener(listener)
  }
}
