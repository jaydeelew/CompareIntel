import type { ImgHTMLAttributes } from 'react'

import { usePrefersReducedMotion } from '../../hooks/useExpandFromOrigin'

const LOGO_SRC = '/brand/logo.svg'

export interface LogoExpandFlashProps {
  /** Play the expand. Reduced motion leaves the mark hidden (the flash has no resting frame). */
  active: boolean
  className?: string
  imgClassName?: string
  testId?: string
  imgProps?: ImgHTMLAttributes<HTMLImageElement>
}

/**
 * React 18.2 warns on the camelCase `fetchPriority` prop and tells you to use
 * the lowercase DOM attribute. @types/react still types the camelCase name.
 */
function toDomImgProps(
  props: ImgHTMLAttributes<HTMLImageElement> | undefined
): ImgHTMLAttributes<HTMLImageElement> | undefined {
  if (!props) return undefined
  const { fetchPriority, ...rest } = props
  if (fetchPriority != null && rest.fetchpriority == null) {
    return { ...rest, fetchpriority: fetchPriority }
  }
  return rest
}

/**
 * CompareIntel logo expand from a hero capability-tile click.
 * `.logo-expand-flash.active` runs `logoFlashOpacity` / `logoFlashScale`
 * (phone widths use the mobile keyframes). The result-card modifier replaces
 * that timing and size in results.css without changing the hero rules.
 */
export function LogoExpandFlash({
  active,
  className = '',
  imgClassName = '',
  testId,
  imgProps,
}: LogoExpandFlashProps) {
  const reducedMotion = usePrefersReducedMotion()
  const play = active && !reducedMotion
  const classes = [
    'logo-expand-flash',
    className,
    play ? 'active' : '',
    reducedMotion ? 'logo-expand-flash--reduced' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes} aria-hidden="true" data-testid={testId}>
      <img
        src={LOGO_SRC}
        alt=""
        className={['logo-expand-flash-img', imgClassName].filter(Boolean).join(' ')}
        {...toDomImgProps(imgProps)}
      />
    </div>
  )
}
