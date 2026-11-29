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
        {...imgProps}
      />
    </div>
  )
}
