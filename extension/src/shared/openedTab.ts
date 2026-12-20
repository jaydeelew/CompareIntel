export const ATTACH_OPENED_TAB = 'ATTACH_OPENED_TAB'

export function isAttachOpenedTabMessage(message: unknown): boolean {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as { type?: unknown }).type === ATTACH_OPENED_TAB
  )
}
