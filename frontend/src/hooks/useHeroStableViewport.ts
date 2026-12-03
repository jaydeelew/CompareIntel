import { useLayoutEffect } from 'react'

import {
  HERO_STABLE_PHONE_WIDTH_PX,
  HERO_STABLE_VIEWPORT_VAR,
  readSmallViewportHeightPx,
  shouldUpdateHeroStableViewport,
  type ViewportSnapshot,
} from './heroStableViewport'

/**
 * Pin the phone hero to the small viewport measured at load.
 *
 * `100dvh` follows Chrome's address bar, so the blue hero grew and shrank
 * while the page scrolled. Height-only resizes keep the pin. A width change
 * or an orientation change measures again.
 */
export function useHeroStableViewport(): void {
  useLayoutEffect(() => {
    const root = document.documentElement
    const phoneQuery = window.matchMedia(`(max-width: ${HERO_STABLE_PHONE_WIDTH_PX}px)`)
    const portraitQuery = window.matchMedia('(orientation: portrait)')
    let snapshot: ViewportSnapshot | null = null

    const apply = () => {
      if (!phoneQuery.matches) {
        root.style.removeProperty(HERO_STABLE_VIEWPORT_VAR)
        snapshot = null
        return
      }
      const next = { width: window.innerWidth, portrait: portraitQuery.matches }
      if (!shouldUpdateHeroStableViewport(snapshot, next)) return
      snapshot = next
      const height = readSmallViewportHeightPx()
      if (height > 0) {
        root.style.setProperty(HERO_STABLE_VIEWPORT_VAR, `${Math.round(height)}px`)
      }
    }

    apply()
    window.addEventListener('resize', apply)
    phoneQuery.addEventListener('change', apply)
    portraitQuery.addEventListener('change', apply)
    return () => {
      window.removeEventListener('resize', apply)
      phoneQuery.removeEventListener('change', apply)
      portraitQuery.removeEventListener('change', apply)
      root.style.removeProperty(HERO_STABLE_VIEWPORT_VAR)
    }
  }, [])
}
