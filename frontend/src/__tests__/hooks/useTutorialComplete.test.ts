/**
 * Tests for useTutorialComplete hook
 *
 * Tests the combined tutorial hook that merges useTutorial and useTutorialEffects.
 */

import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'

import { ONBOARDING_TUTORIAL_ACTIVE_ATTR } from '../../constants/onboardingTutorialEvents'
import { useTutorialComplete, type TutorialStep } from '../../hooks/useTutorialComplete'
import type { ModelConversation } from '../../types/conversation'

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {}
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key]
    }),
    clear: vi.fn(() => {
      store = {}
    }),
  }
})()

Object.defineProperty(window, 'localStorage', { value: localStorageMock })

describe('useTutorialComplete', () => {
  const defaultConfig = {
    currentView: 'main' as const,
    locationPathname: '/',
    conversations: [],
    isLoading: false,
    isFollowUpMode: false,
    isAuthenticated: false,
    authLoading: false,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorageMock.clear()
  })

  describe('initialization', () => {
    it('should initialize with tutorial inactive', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      expect(result.current.tutorialState.isActive).toBe(false)
      expect(result.current.tutorialState.currentStep).toBe(null)
      expect(result.current.tutorialState.completedSteps.size).toBe(0)
    })

    it('should initialize tutorial tracking flags as false', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      expect(result.current.tutorialHasCompletedComparison).toBe(false)
      expect(result.current.tutorialHasBreakout).toBe(false)
      expect(result.current.tutorialHasSavedSelection).toBe(false)
    })
  })

  describe('startTutorial', () => {
    it('should activate tutorial and set first step', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial()
      })

      expect(result.current.tutorialState.isActive).toBe(true)
      expect(result.current.tutorialState.currentStep).toBe('expand-provider')
      expect(localStorageMock.removeItem).toHaveBeenCalledWith('compareintel_tutorial_completed')
    })

    it('marks onboarding active on the document while tutorial runs', () => {
      const { result } = renderHook(() =>
        useTutorialComplete({ ...defaultConfig, isAuthenticated: true })
      )

      act(() => {
        result.current.startTutorial()
      })

      expect(document.documentElement.getAttribute(ONBOARDING_TUTORIAL_ACTIVE_ATTR)).toBe('')

      act(() => {
        result.current.skipTutorial()
      })

      expect(document.documentElement.hasAttribute(ONBOARDING_TUTORIAL_ACTIVE_ATTR)).toBe(false)
    })
  })

  describe('completeStep', () => {
    it('should advance to next step when completing current step', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial()
      })

      expect(result.current.tutorialState.currentStep).toBe('expand-provider')

      act(() => {
        result.current.completeStep('expand-provider')
      })

      expect(result.current.tutorialState.currentStep).toBe('select-models')
      expect(result.current.tutorialState.completedSteps.has('expand-provider')).toBe(true)
    })

    it('advances through split provider model steps when started with split sequence', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial([
          'expand-provider',
          'select-starter-model-1',
          'expand-starter-provider-2',
          'select-starter-model-2',
          'enter-prompt',
          'submit-comparison',
          'follow-up',
          'enter-prompt-2',
          'submit-comparison-2',
          'view-follow-up-results',
          'history-dropdown',
          'save-selection',
        ])
      })

      act(() => {
        result.current.completeStep('expand-provider')
      })
      expect(result.current.tutorialState.currentStep).toBe('select-starter-model-1')
      act(() => {
        result.current.completeStep('select-starter-model-1')
      })
      expect(result.current.tutorialState.currentStep).toBe('expand-starter-provider-2')
      act(() => {
        result.current.completeStep('expand-starter-provider-2')
      })
      expect(result.current.tutorialState.currentStep).toBe('select-starter-model-2')
    })

    it('should not advance when completing wrong step', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial()
      })

      act(() => {
        result.current.completeStep('select-models') // Wrong step
      })

      expect(result.current.tutorialState.currentStep).toBe('expand-provider')
    })

    it('should complete tutorial when all steps done', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      // Old steps 6–7 (second prompt/submit) are skipped when completing step 5; step 6 is review results
      const steps: TutorialStep[] = [
        'expand-provider',
        'select-models',
        'enter-prompt',
        'submit-comparison',
        'follow-up',
        'view-follow-up-results',
        'history-dropdown',
        'save-selection',
      ]

      act(() => {
        result.current.startTutorial()
      })

      steps.forEach(step => {
        act(() => {
          result.current.completeStep(step)
        })
      })

      expect(result.current.tutorialState.isActive).toBe(false)
      expect(result.current.tutorialState.currentStep).toBe(null)
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        'compareintel_tutorial_completed',
        'true'
      )
    })

    it('should skip enter-prompt-2 and submit-comparison-2 when completing follow-up, then show review step', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('follow-up')
      })

      act(() => {
        result.current.completeStep('follow-up')
      })

      expect(result.current.tutorialState.currentStep).toBe('view-follow-up-results')
      expect(result.current.tutorialState.completedSteps.has('enter-prompt-2')).toBe(true)
      expect(result.current.tutorialState.completedSteps.has('submit-comparison-2')).toBe(true)
      expect(result.current.tutorialState.completedSteps.has('view-follow-up-results')).toBe(false)
    })
  })

  describe('skipTutorial', () => {
    it('should deactivate tutorial and mark as completed', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial()
      })

      act(() => {
        result.current.skipTutorial()
      })

      expect(result.current.tutorialState.isActive).toBe(false)
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        'compareintel_tutorial_completed',
        'true'
      )
    })
  })

  describe('resetTutorial', () => {
    it('should reset tutorial state and clear storage', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial()
        result.current.completeStep('expand-provider')
      })

      act(() => {
        result.current.resetTutorial()
      })

      expect(result.current.tutorialState.isActive).toBe(false)
      expect(result.current.tutorialState.completedSteps.size).toBe(0)
      expect(localStorageMock.removeItem).toHaveBeenCalledWith('compareintel_tutorial_completed')
    })
  })

  describe('goToStep', () => {
    it('should directly set the current step', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.startTutorial()
      })

      act(() => {
        result.current.goToStep('enter-prompt')
      })

      expect(result.current.tutorialState.currentStep).toBe('enter-prompt')
    })
  })

  describe('welcome modal', () => {
    it('should show welcome modal for unauthenticated users on main view when not dismissed', () => {
      // The welcome modal is shown via an effect based on localStorage
      // When "don't show again" is not set and auth has loaded, the modal should appear
      const { result } = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: false,
          currentView: 'main',
        })
      )

      // The effect runs and sets showWelcomeModal based on localStorage
      // Since localStorage doesn't have 'compareintel_welcome_dont_show_again' = 'true',
      // the modal should be shown
      expect(result.current.showWelcomeModal).toBe(true)
    })

    it('should not show welcome modal when Playwright automation flags are set', () => {
      const prevPw = window.__PLAYWRIGHT__
      const prevTest = window.__TEST_ENV__
      window.__PLAYWRIGHT__ = true
      window.__TEST_ENV__ = true
      try {
        const { result } = renderHook(() =>
          useTutorialComplete({
            ...defaultConfig,
            isAuthenticated: false,
            authLoading: false,
            currentView: 'main',
          })
        )
        expect(result.current.showWelcomeModal).toBe(false)
      } finally {
        window.__PLAYWRIGHT__ = prevPw
        window.__TEST_ENV__ = prevTest
      }
    })

    it('should not show welcome modal while auth is loading', () => {
      // Prevents flash for logged-in users when auth resolves quickly in production
      const { result } = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: true,
          currentView: 'main',
        })
      )

      expect(result.current.showWelcomeModal).toBe(false)
    })

    it('should not show welcome modal when dismissed via localStorage', () => {
      // Set the "don't show again" flag
      localStorageMock.setItem('compareintel_welcome_dont_show_again', 'true')

      const { result } = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: false,
          currentView: 'main',
        })
      )

      // Modal should not be shown because user dismissed it
      expect(result.current.showWelcomeModal).toBe(false)
    })

    it('should not show welcome modal for authenticated users', () => {
      const { result } = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: true,
        })
      )

      expect(result.current.showWelcomeModal).toBe(false)
    })

    it('should allow setting welcome modal visibility', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.setShowWelcomeModal(true)
      })

      expect(result.current.showWelcomeModal).toBe(true)

      act(() => {
        result.current.setShowWelcomeModal(false)
      })

      expect(result.current.showWelcomeModal).toBe(false)
    })

    it('should not re-show welcome modal after dismiss within the same page load', () => {
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: {
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: false,
          currentView: 'main' as const,
        },
      })

      expect(result.current.showWelcomeModal).toBe(true)

      act(() => {
        result.current.setShowWelcomeModal(false)
      })

      rerender({
        ...defaultConfig,
        isAuthenticated: false,
        authLoading: false,
        currentView: 'main',
        conversations: [{ modelId: 'test', messages: [] }] as ModelConversation[],
      })

      expect(result.current.showWelcomeModal).toBe(false)
    })

    it('should show welcome modal again on a fresh page load when not dismissed via localStorage', () => {
      const first = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: false,
          currentView: 'main',
        })
      )
      expect(first.result.current.showWelcomeModal).toBe(true)
      act(() => {
        first.result.current.setShowWelcomeModal(false)
      })
      first.unmount()

      const second = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: false,
          currentView: 'main',
        })
      )
      expect(second.result.current.showWelcomeModal).toBe(true)
    })

    it('should not show welcome modal when arriving with ?showAuthModal=signup', () => {
      const { result } = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: false,
          currentView: 'main',
          locationSearch: '?showAuthModal=signup',
        })
      )

      expect(result.current.showWelcomeModal).toBe(false)
    })

    it('should not show welcome modal when arriving with ?showAuthModal=login', () => {
      const { result } = renderHook(() =>
        useTutorialComplete({
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: false,
          currentView: 'main',
          locationSearch: '?showAuthModal=login',
        })
      )

      expect(result.current.showWelcomeModal).toBe(false)
    })

    it('should keep the welcome modal hidden after the auth modal query param is stripped', () => {
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: {
          ...defaultConfig,
          isAuthenticated: false,
          authLoading: false,
          currentView: 'main' as const,
          locationSearch: '?showAuthModal=signup',
        },
      })

      expect(result.current.showWelcomeModal).toBe(false)

      rerender({
        ...defaultConfig,
        isAuthenticated: false,
        authLoading: false,
        currentView: 'main',
        locationSearch: '',
      })

      expect(result.current.showWelcomeModal).toBe(false)
    })
  })

  describe('tutorial tracking flags', () => {
    it('should allow setting tutorialHasCompletedComparison', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.setTutorialHasCompletedComparison(true)
      })

      expect(result.current.tutorialHasCompletedComparison).toBe(true)
    })

    it('should allow setting tutorialHasBreakout', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.setTutorialHasBreakout(true)
      })

      expect(result.current.tutorialHasBreakout).toBe(true)
    })

    it('should allow setting tutorialHasSavedSelection', () => {
      const { result } = renderHook(() => useTutorialComplete(defaultConfig))

      act(() => {
        result.current.setTutorialHasSavedSelection(true)
      })

      expect(result.current.tutorialHasSavedSelection).toBe(true)
    })
  })

  describe('comparison completion tracking effect', () => {
    it('should set tutorialHasCompletedComparison when submit-comparison step completes', () => {
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: defaultConfig,
      })

      // Start tutorial and go to submit step
      act(() => {
        result.current.startTutorial()
        result.current.goToStep('submit-comparison')
      })

      // Rerender with conversations (simulating comparison done)
      rerender({
        ...defaultConfig,
        conversations: [{ modelId: 'test', messages: [] }] as ModelConversation[],
        isLoading: false,
      })

      expect(result.current.tutorialHasCompletedComparison).toBe(true)
    })

    it('should mark the submit step complete when a reply is visible while loading', () => {
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: defaultConfig,
      })

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('submit-comparison')
      })

      rerender({
        ...defaultConfig,
        isLoading: true,
        conversations: [
          {
            modelId: 'm1',
            messages: [
              { type: 'user', role: 'user', content: 'hi' },
              { type: 'assistant', role: 'assistant', content: 'answer' },
            ],
          },
        ] as ModelConversation[],
      })

      expect(result.current.tutorialHasCompletedComparison).toBe(true)
      expect(result.current.followUpSubmitStarted).toBe(false)
    })

    it('should not treat the first comparison loading tail as a follow-up submit', () => {
      const firstRound = [
        {
          modelId: 'm1',
          messages: [
            { type: 'user', role: 'user', content: 'hi' },
            { type: 'assistant', role: 'assistant', content: 'first' },
          ],
        },
      ] as ModelConversation[]
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: { ...defaultConfig, isLoading: true, conversations: firstRound },
      })

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('follow-up')
      })

      expect(result.current.followUpSubmitStarted).toBe(false)

      rerender({ ...defaultConfig, isLoading: false, conversations: firstRound })
      expect(result.current.followUpSubmitStarted).toBe(false)
      expect(result.current.tutorialHasCompletedComparison).toBe(false)

      rerender({ ...defaultConfig, isLoading: true, conversations: firstRound })

      expect(result.current.followUpSubmitStarted).toBe(true)
      expect(result.current.tutorialHasCompletedComparison).toBe(false)
    })

    it('should not arm a follow-up submit before the first prompt is on screen', () => {
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: { ...defaultConfig, isLoading: true },
      })

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('follow-up')
      })

      rerender({ ...defaultConfig, isLoading: false })
      rerender({ ...defaultConfig, isLoading: true })

      expect(result.current.followUpSubmitStarted).toBe(false)
    })

    it('should set tutorialHasCompletedComparison on follow-up step after second assistant round', () => {
      const firstRound = [
        {
          modelId: 'm1',
          messages: [
            { type: 'user', role: 'user', content: 'hi' },
            { type: 'assistant', role: 'assistant', content: 'first' },
          ],
        },
      ] as ModelConversation[]
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: defaultConfig,
      })

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('follow-up')
      })

      // Record the first comparison while this step is idle. A later loading
      // edge is the follow-up submit; the first prompt must not count as one.
      rerender({
        ...defaultConfig,
        isFollowUpMode: true,
        isLoading: false,
        conversations: firstRound,
      })
      rerender({
        ...defaultConfig,
        isFollowUpMode: true,
        isLoading: true,
        conversations: firstRound,
      })

      rerender({
        ...defaultConfig,
        isFollowUpMode: true,
        isLoading: false,
        conversations: [
          {
            modelId: 'm1',
            messages: [
              { type: 'user', role: 'user', content: 'hi' },
              { type: 'assistant', role: 'assistant', content: 'first' },
              { type: 'user', role: 'user', content: 'follow' },
              { type: 'assistant', role: 'assistant', content: 'second' },
            ],
          },
        ] as ModelConversation[],
      })

      expect(result.current.tutorialHasCompletedComparison).toBe(true)
    })

    it('should ignore extra assistant nodes from the first comparison', () => {
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: defaultConfig,
      })
      const firstRound = [
        {
          modelId: 'm1',
          messages: [
            { type: 'user', role: 'user', content: 'hi' },
            { type: 'user', role: 'user', content: 'hi again' },
            { type: 'assistant', role: 'assistant', content: 'first' },
            { type: 'assistant', role: 'assistant', content: 'also first' },
          ],
        },
      ] as ModelConversation[]

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('follow-up')
      })
      rerender({
        ...defaultConfig,
        isFollowUpMode: true,
        isLoading: false,
        conversations: firstRound,
      })
      rerender({
        ...defaultConfig,
        isFollowUpMode: true,
        isLoading: true,
        conversations: firstRound,
      })
      rerender({
        ...defaultConfig,
        isFollowUpMode: true,
        isLoading: false,
        conversations: firstRound,
      })

      expect(result.current.tutorialHasCompletedComparison).toBe(false)
    })

    it('completes follow-up when the second round finished before the step opened', async () => {
      const answered = [
        {
          modelId: 'm1',
          messages: [
            { type: 'user', role: 'user', content: 'hi' },
            { type: 'assistant', role: 'assistant', content: 'first' },
            { type: 'user', role: 'user', content: 'follow' },
            { type: 'assistant', role: 'assistant', content: 'second' },
          ],
        },
      ] as ModelConversation[]
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: defaultConfig,
      })

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('submit-comparison')
      })
      rerender({
        ...defaultConfig,
        isFollowUpMode: true,
        isLoading: false,
        conversations: answered,
      })
      expect(result.current.tutorialHasCompletedComparison).toBe(true)

      act(() => {
        result.current.goToStep('follow-up')
      })
      expect(result.current.tutorialHasCompletedComparison).toBe(false)

      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0))
      })

      expect(result.current.tutorialState.currentStep).toBe('view-follow-up-results')
      expect(result.current.tutorialState.completedSteps.has('follow-up')).toBe(true)
    })

    it('should reset tutorialHasCompletedComparison when entering follow-up so step 5 can detect a new comparison', () => {
      const { result, rerender } = renderHook(props => useTutorialComplete(props), {
        initialProps: defaultConfig,
      })

      act(() => {
        result.current.startTutorial()
        result.current.goToStep('submit-comparison')
      })

      rerender({
        ...defaultConfig,
        conversations: [{ modelId: 'test', messages: [] }] as ModelConversation[],
        isLoading: false,
      })
      expect(result.current.tutorialHasCompletedComparison).toBe(true)

      act(() => {
        result.current.goToStep('follow-up')
      })
      expect(result.current.tutorialHasCompletedComparison).toBe(false)
    })
  })
})
