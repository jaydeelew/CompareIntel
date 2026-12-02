/**
 * Signed-out image mode unlocks tier_access unregistered models and keeps the rest locked.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ModelsSection } from '../../components/comparison/ModelsSection'
import type { Model, ModelsByProvider } from '../../types'
import { createModelId } from '../../types/branded'
import { renderWithProviders, screen } from '../utils/test-utils'

const mockUseResponsive = vi.fn()
vi.mock('../../hooks/useResponsive', () => ({
  useResponsive: () => mockUseResponsive(),
}))

function imageModel(
  id: string,
  name: string,
  tier: 'unregistered' | 'free' | 'paid'
): Model {
  return {
    id: createModelId(id),
    name,
    description: `${name} description`,
    category: 'Image',
    provider: 'Google',
    available: true,
    tier_access: tier,
    supports_image_generation: true,
  }
}

describe('ModelsSection signed-out image access', () => {
  const lite = imageModel(
    'google/gemini-3.1-flash-lite-image',
    'Gemini 3.1 Flash Lite Image',
    'unregistered'
  )
  const nano = imageModel(
    'google/gemini-2.5-flash-image',
    'Gemini 2.5 Flash Image',
    'unregistered'
  )
  const flash = imageModel('google/gemini-3.1-flash-image', 'Gemini 3.1 Flash Image', 'free')
  const pro = imageModel('google/gemini-3-pro-image', 'Gemini 3 Pro Image', 'paid')
  const modelsByProvider: ModelsByProvider = {
    Google: [lite, nano, flash, pro],
  }

  beforeEach(() => {
    mockUseResponsive.mockReturnValue({
      useModalForTooltips: false,
      isMobileLayout: false,
      isWideLayout: true,
    })
  })

  it('unlocks unregistered image models and locks free and paid ones', () => {
    const onToggleModel = vi.fn()
    renderWithProviders(
      <ModelsSection
        modelsByProvider={modelsByProvider}
        selectedModels={[]}
        originalSelectedModels={[]}
        openDropdowns={new Set(['Google'])}
        allModels={[lite, nano, flash, pro]}
        isLoadingModels={false}
        isFollowUpMode={false}
        maxModelsLimit={3}
        hidePremiumModels={false}
        isAuthenticated={false}
        user={null}
        imageModelsDisabledForUnregistered
        onToggleDropdown={vi.fn()}
        onToggleModel={onToggleModel}
        onToggleAllForProvider={vi.fn()}
        onError={vi.fn()}
      />
    )

    const liteBox = screen.getByTestId('model-checkbox-google/gemini-3.1-flash-lite-image')
    const nanoBox = screen.getByTestId('model-checkbox-google/gemini-2.5-flash-image')
    const flashBox = screen.getByTestId('model-checkbox-google/gemini-3.1-flash-image')
    const proBox = screen.getByTestId('model-checkbox-google/gemini-3-pro-image')

    expect(liteBox).toBeEnabled()
    expect(nanoBox).toBeEnabled()
    expect(flashBox).toBeDisabled()
    expect(proBox).toBeDisabled()
    expect(screen.getAllByText('With free registration')).toHaveLength(1)
    expect(screen.getAllByText('Premium')).toHaveLength(1)

    liteBox.click()
    expect(onToggleModel).toHaveBeenCalledWith('google/gemini-3.1-flash-lite-image')
  })
})
