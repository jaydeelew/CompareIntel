import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useTutorialProviderExpandReveal } from '../../hooks/useTutorialProviderExpandReveal'
import { getTutorialProviderStepLayout } from '../tutorialPositioning'
import {
  TUTORIAL_PROVIDER_REVEAL_CLOSED_MS,
  TUTORIAL_PROVIDER_REVEAL_EXPAND_MS,
  TUTORIAL_PROVIDER_REVEAL_REDUCED_CLOSED_MS,
  TUTORIAL_PROVIDER_REVEAL_REDUCED_EXPAND_MS,
  forwardExpandStepForProvider,
  isReverseProviderExpandHandoff,
  providerExpandRevealTiming,
  providerExpandScrollDelta,
  reverseProviderExpandHandoff,
} from '../tutorialProviderExpandReveal'

function endRevealAnimation(animationName: string): void {
  const event = new Event('animationend', { bubbles: true })
  Object.defineProperty(event, 'animationName', { value: animationName })
  document.querySelector('.provider-dropdown')?.dispatchEvent(event)
}

function dropdown(name: string, top: number, height: number): HTMLElement {
  const el = document.createElement('div')
  el.className = 'provider-dropdown'
  el.setAttribute('data-provider-name', name)
  el.getBoundingClientRect = () => new DOMRect(16, top, 360, height)
  const header = document.createElement('button')
  header.className = 'provider-header'
  header.getBoundingClientRect = () => new DOMRect(16, top, 360, 56)
  el.appendChild(header)
  document.body.appendChild(el)
  return el
}

describe('tutorial provider expand reveal', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-tutorial-provider-reveal')
    document.documentElement.removeAttribute('data-tutorial-reveal-spotlight')
    vi.useRealTimers()
  })

  it('keeps the animated handoff inside about a second and shortens reduced motion', () => {
    const full = providerExpandRevealTiming(false)
    expect(full.closedMs).toBe(TUTORIAL_PROVIDER_REVEAL_CLOSED_MS)
    expect(full.expandMs).toBe(TUTORIAL_PROVIDER_REVEAL_EXPAND_MS)
    expect(full.closedMs + full.expandMs).toBeGreaterThanOrEqual(600)
    expect(full.closedMs + full.expandMs).toBeLessThanOrEqual(1200)

    const reduced = providerExpandRevealTiming(true)
    expect(reduced.closedMs).toBe(TUTORIAL_PROVIDER_REVEAL_REDUCED_CLOSED_MS)
    expect(reduced.expandMs).toBe(TUTORIAL_PROVIDER_REVEAL_REDUCED_EXPAND_MS)
    expect(reduced.closedMs).toBeGreaterThan(0)
    expect(reduced.expandMs).toBeLessThan(full.expandMs)
  })

  it('names the two mobile expand handoffs and the reverse pairs', () => {
    expect(
      forwardExpandStepForProvider('expand-provider', 'Anthropic', 'Anthropic', 'OpenAI')
    ).toBe('expand-provider')
    expect(
      forwardExpandStepForProvider('expand-starter-provider-2', 'OpenAI', 'Anthropic', 'OpenAI')
    ).toBe('expand-starter-provider-2')
    expect(forwardExpandStepForProvider('expand-provider', 'OpenAI', 'Anthropic', 'OpenAI')).toBe(
      null
    )
    expect(
      reverseProviderExpandHandoff(
        'select-starter-model-1',
        'expand-provider',
        'Anthropic',
        'OpenAI'
      )
    ).toEqual({ provider: 'Anthropic', step: 'expand-provider' })
    expect(
      isReverseProviderExpandHandoff(
        'select-starter-model-2',
        'expand-starter-provider-2',
        'Anthropic',
        'OpenAI'
      )
    ).toBe(true)
    expect(
      isReverseProviderExpandHandoff(
        'select-starter-model-1',
        'enter-prompt',
        'Anthropic',
        'OpenAI'
      )
    ).toBe(false)
  })

  it('scrolls a short viewport so the header stays below the top limit', () => {
    const delta = providerExpandScrollDelta({
      dropdownTop: 420,
      dropdownHeight: 64,
      reserveBelowPx: 220,
      viewTop: 0,
      viewHeight: 500,
      topLimit: 96,
    })
    expect(delta).toBeGreaterThan(0)
    const nextTop = 420 - delta
    expect(nextTop).toBeGreaterThanOrEqual(96)
    expect(nextTop + 64).toBeLessThanOrEqual(500 - 12)
  })

  it('frames the closed header while the reveal spotlight is pinned', () => {
    const el = dropdown('Anthropic', 180, 220)
    el.setAttribute('data-tutorial-reveal-spotlight', 'header')
    const layout = getTutorialProviderStepLayout('expand-provider', ['Anthropic'])
    expect(layout.layoutRect?.height).toBe(56)
    expect(layout.layoutRect?.top).toBe(180)
    expect(layout.highlights[0]).toBe(el)
  })
})

describe('useTutorialProviderExpandReveal', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('holds the expand step, opens after the closed beat, then completes', async () => {
    vi.useFakeTimers()
    dropdown('Anthropic', 120, 64)
    const completeStep = vi.fn()
    const { result } = renderHook(() => {
      const [openDropdowns, setOpenDropdowns] = useState<Set<string>>(() => new Set())
      const api = useTutorialProviderExpandReveal({
        enabled: true,
        isActive: true,
        step: 'expand-provider',
        firstProvider: 'Anthropic',
        secondProvider: 'OpenAI',
        openDropdowns,
        setOpenDropdowns,
        completeStep,
      })
      return { openDropdowns, api }
    })

    act(() => {
      expect(result.current.api.interceptProviderToggle('Anthropic')).toBe(true)
    })
    expect(document.documentElement.getAttribute('data-tutorial-provider-reveal')).toBe('closed')
    expect(result.current.openDropdowns.has('Anthropic')).toBe(false)
    expect(result.current.api.deferProviderExpandCompletion).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TUTORIAL_PROVIDER_REVEAL_CLOSED_MS)
    })
    expect(result.current.openDropdowns.has('Anthropic')).toBe(true)
    expect(document.documentElement.getAttribute('data-tutorial-provider-reveal')).toBe('expanding')
    expect(completeStep).not.toHaveBeenCalled()

    act(() => {
      endRevealAnimation('tutorial-provider-models-expand')
    })
    expect(completeStep).toHaveBeenCalledWith('expand-provider')
    expect(document.documentElement.getAttribute('data-tutorial-provider-reveal')).toBeNull()
  })

  it('does not choreograph the desktop toggle', () => {
    dropdown('Anthropic', 40, 64)
    const { result } = renderHook(() => {
      const [openDropdowns, setOpenDropdowns] = useState<Set<string>>(() => new Set())
      const api = useTutorialProviderExpandReveal({
        enabled: false,
        isActive: true,
        step: 'expand-provider',
        firstProvider: 'Anthropic',
        secondProvider: 'OpenAI',
        openDropdowns,
        setOpenDropdowns,
        completeStep: vi.fn(),
      })
      return api
    })
    expect(result.current.interceptProviderToggle('Anthropic')).toBe(false)
    expect(document.documentElement.getAttribute('data-tutorial-provider-reveal')).toBeNull()
  })

  it('collapses an open provider when the tour steps backward', async () => {
    vi.useFakeTimers()
    dropdown('OpenAI', 200, 180)
    const { result, rerender } = renderHook(
      (props: { step: 'select-starter-model-2' | 'expand-starter-provider-2' }) => {
        const [openDropdowns, setOpenDropdowns] = useState<Set<string>>(() => new Set(['OpenAI']))
        const api = useTutorialProviderExpandReveal({
          enabled: true,
          isActive: true,
          step: props.step,
          firstProvider: 'Anthropic',
          secondProvider: 'OpenAI',
          openDropdowns,
          setOpenDropdowns,
          completeStep: vi.fn(),
        })
        return { openDropdowns, api }
      },
      { initialProps: { step: 'select-starter-model-2' as const } }
    )

    rerender({ step: 'expand-starter-provider-2' })
    expect(document.documentElement.getAttribute('data-tutorial-provider-reveal')).toBe('expanded')
    expect(result.current.openDropdowns.has('OpenAI')).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(TUTORIAL_PROVIDER_REVEAL_CLOSED_MS)
    })
    expect(document.documentElement.getAttribute('data-tutorial-provider-reveal')).toBe(
      'collapsing'
    )
    expect(result.current.openDropdowns.has('OpenAI')).toBe(true)

    act(() => {
      endRevealAnimation('tutorial-provider-models-collapse')
    })
    expect(result.current.openDropdowns.has('OpenAI')).toBe(false)
    expect(document.documentElement.getAttribute('data-tutorial-provider-reveal')).toBeNull()
  })
})
