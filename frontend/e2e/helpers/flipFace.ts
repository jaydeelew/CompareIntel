import { expect, type Locator } from '@playwright/test'

export type FlipFaceName = 'front' | 'back'

export interface FlipFaceReading {
  ok: boolean
  detail: string
  hitFace: FlipFaceName | 'none'
  expectedM11: number | null
  expectedM22: number | null
  expectedM33: number | null
  otherM33: number | null
}

/**
 * The face a 3D flip card should be showing.
 *
 * Hit-testing: both faces are temporarily `pointer-events: auto` (the unflipped
 * back face is `pointer-events: none`, which would hide it from elementFromPoint).
 * elementFromPoint at the tile center must land inside the expected face.
 *
 * Transform: multiply computed matrices from the face up through its ancestors
 * (parent applied after the face). The expected face must face the camera
 * (m33 > 0) and read upright (m11 > 0 and m22 > 0, so it is not mirrored or
 * upside down). The other face, when it is actually rendered, must face away.
 */
export async function readFlipFace(tile: Locator, face: FlipFaceName): Promise<FlipFaceReading> {
  await tile.scrollIntoViewIfNeeded()
  return tile.evaluate((tileEl, expected): FlipFaceReading => {
    const facingEpsilon = 0.15

    const chainMatrix = (el: Element): DOMMatrix => {
      let acc = new DOMMatrix()
      const transforms: DOMMatrix[] = []
      let current: Element | null = el
      while (current) {
        const value = getComputedStyle(current).transform
        if (value && value !== 'none') transforms.push(new DOMMatrix(value))
        current = current.parentElement
      }
      for (let i = transforms.length - 1; i >= 0; i -= 1) {
        acc = acc.multiply(transforms[i])
      }
      return acc
    }

    const isRendered = (el: Element | null): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      const rect = el.getBoundingClientRect()
      return rect.width > 1 && rect.height > 1
    }

    tileEl.scrollIntoView({ block: 'center', inline: 'center' })
    const rect = tileEl.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const front = tileEl.querySelector('.capability-tile-front')
    const back = tileEl.querySelector('.capability-tile-back')
    const expectedEl = expected === 'front' ? front : back
    const otherEl = expected === 'front' ? back : front

    const previous = new Map<HTMLElement, string>()
    const forceAuto = (el: Element | null) => {
      if (!(el instanceof HTMLElement)) return
      previous.set(el, el.style.pointerEvents)
      el.style.pointerEvents = 'auto'
    }

    let hitFace: FlipFaceReading['hitFace'] = 'none'
    try {
      forceAuto(front)
      forceAuto(back)
      const hit = document.elementFromPoint(x, y)
      if (hit instanceof Element && tileEl.contains(hit)) {
        if (hit.closest('.capability-tile-front')) hitFace = 'front'
        else if (hit.closest('.capability-tile-back')) hitFace = 'back'
      }
    } finally {
      for (const [el, value] of previous) el.style.pointerEvents = value
    }

    const expectedMatrix = isRendered(expectedEl) ? chainMatrix(expectedEl) : null
    const otherMatrix = isRendered(otherEl) ? chainMatrix(otherEl) : null
    const expectedM11 = expectedMatrix?.m11 ?? null
    const expectedM22 = expectedMatrix?.m22 ?? null
    const expectedM33 = expectedMatrix?.m33 ?? null
    const otherM33 = otherMatrix?.m33 ?? null

    const hitOk = hitFace === expected
    const facesCamera = expectedM33 !== null && expectedM33 > facingEpsilon
    const upright =
      expectedM11 !== null &&
      expectedM22 !== null &&
      expectedM11 > facingEpsilon &&
      expectedM22 > facingEpsilon
    const otherAway = otherM33 === null || otherM33 < -facingEpsilon
    const ok = hitOk && facesCamera && upright && otherAway

    const fmt = (value: number | null) => (value === null ? 'n/a' : value.toFixed(3))
    const detail = [
      `expected ${expected} face`,
      `elementFromPoint hit ${hitFace} at (${x.toFixed(1)}, ${y.toFixed(1)})`,
      `expected matrix m11=${fmt(expectedM11)} m22=${fmt(expectedM22)} m33=${fmt(expectedM33)}`,
      `other face m33=${fmt(otherM33)}`,
      hitOk ? 'hit matches' : 'hit does not match',
      facesCamera ? 'faces camera' : 'does not face camera',
      upright ? 'upright' : 'mirrored or upside down',
      otherAway ? 'other face is hidden or facing away' : 'other face also faces the camera',
    ].join('; ')

    return {
      ok,
      detail,
      hitFace,
      expectedM11,
      expectedM22,
      expectedM33,
      otherM33,
    }
  }, face)
}

export async function expectFlipFace(tile: Locator, face: FlipFaceName): Promise<void> {
  const reading = await readFlipFace(tile, face)
  expect(reading.ok, reading.detail).toBe(true)
}
