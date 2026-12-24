/**
 * AdvancedSettings - Collapsible section for advanced comparison options.
 *
 * Contains temperature, top_p, and max_tokens controls with
 * rich tooltips on desktop and info modals on mobile.
 */

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { useResponsive } from '../../hooks'
import {
  formatMandatoryReasoningNotice,
  formatReasoningEffortIgnoredNotice,
  modelsIgnoringReasoningEffort,
  modelsWithMandatoryReasoning,
  REASONING_EFFORT_CHIPS,
  REASONING_EFFORT_HELP,
  REASONING_EFFORT_UNSUPPORTED,
  selectionSupportsReasoningControl,
  type ReasoningCapabilityModel,
  type UserReasoningEffort,
} from '../../utils/reasoningEffort'
import { maxOutputTokensSliderStep } from '../../utils/textComposerAdvancedRestore'

import './DisabledButtonInfoModal.css'

export interface AdvancedSettingsProps {
  temperature: number
  onTemperatureChange: (temp: number) => void
  topP: number
  onTopPChange: (v: number) => void
  maxTokens: number | null
  onMaxTokensChange: (v: number | null) => void
  /** null = Default (model/provider default) */
  reasoningEffort?: UserReasoningEffort | null
  onReasoningEffortChange?: (v: UserReasoningEffort | null) => void
  /** Selected text models used for reasoning-effort notices and disable state */
  reasoningModels?: ReasoningCapabilityModel[]
  /** Cap based on selected models' max_output_tokens (min across selection) */
  maxTokensCap: number
  disabled?: boolean
  /** Controlled expanded state (when set, parent controls open/close) */
  isExpanded?: boolean
  /** Called when expand state should change (for mutual exclusivity with other dropdowns) */
  onExpandChange?: (expanded: boolean) => void
  /** When true, show aspect ratio and image size only; hide temp/topP/maxTokens */
  showImageConfig?: boolean
  aspectRatio?: string
  onAspectRatioChange?: (v: string) => void
  imageSize?: string
  onImageSizeChange?: (v: string) => void
  /** Aspect ratios supported by ALL selected models (intersection); options not in this list are disabled */
  supportedAspectRatios?: string[]
  /** Image sizes supported by ALL selected models (intersection); options not in this list are disabled */
  supportedImageSizes?: string[]
  /** Full list of aspect ratio options to display (from registry); when omitted, uses supported or defaults */
  allAspectRatios?: string[]
  /** Full list of image size options to display (from registry); when omitted, uses supported or defaults */
  allImageSizes?: string[]
  /** Compatible defaults for reset (from getDefaultCompatibleConfig); when provided, Reset uses these */
  defaultAspectRatio?: string
  defaultImageSize?: string
}

const DEFAULTS = {
  temperature: 0.7,
  topP: 1.0,
  maxTokens: null as number | null,
  reasoningEffort: null as UserReasoningEffort | null,
}
const MAX_TOKENS_MIN = 256

/** Ordered by width/height ascending (portrait to landscape) */
const IMAGE_ASPECT_RATIOS = [
  '9:16',
  '2:3',
  '3:4',
  '4:5',
  '1:1',
  '5:4',
  '4:3',
  '3:2',
  '16:9',
  '21:9',
]
const IMAGE_SIZES = ['1K', '2K', '4K']

const PARAM_INFO: Record<string, { title: string; description: string }> = {
  temperature: {
    title: 'Temperature',
    description:
      'Controls how random or creative a response is. Low values (e.g. 0.2) produce focused, predictable output. High values (e.g. 1.5) produce more varied, creative responses. Some reasoning models, including current GPT-5/6 and Claude models, ignore this setting.',
  },
  topP: {
    title: 'Top P (Nucleus Sampling)',
    description:
      'Limits the model to only consider tokens whose cumulative probability exceeds this threshold. Lower values make output more focused and deterministic. 1.0 means no filtering — the model considers all tokens. Generally, adjust either Temperature or Top P, not both.',
  },
  maxTokens: {
    title: 'Max Output Tokens',
    description:
      'Sets the maximum length of the generated response in tokens (roughly ¾ of a word each). "Auto" lets the system choose the limit. Lower values produce shorter responses and use fewer credits. The slider maximum is CompareIntel\'s per-response cap (16,384 tokens by default). If a selected model supports fewer output tokens than that cap, the slider uses the lowest of those model limits so every selected model can honor the setting.',
  },
  reasoningEffort: {
    title: 'Reasoning effort',
    description:
      "Default uses each model's usual reasoning behavior. Off, Low, Medium, and High ask supporting models to reason less or more. Higher effort can use more of the response token budget and more credits. Some models ignore this setting, and some always reason.",
  },
  aspectRatio: {
    title: 'Aspect Ratio',
    description:
      'Shape of the generated image. Common choices: 1:1 (square), 16:9 (landscape), 9:16 (portrait). Options vary by model.',
  },
  imageSize: {
    title: 'Image Size',
    description:
      'Output resolutions: 1K, 2K, or 4K.\nHigher resolution uses more credits. Some models do not support 4K.',
  },
}

function InfoIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  )
}

function ParamInfoModal({ paramKey, onClose }: { paramKey: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const info = PARAM_INFO[paramKey]

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEscape)
    closeRef.current?.focus()
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.body.style.overflow = ''
    }
  }, [onClose])

  if (!info) return null

  return (
    <div
      className="disabled-button-info-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="param-info-title"
    >
      <div
        className="disabled-button-info-modal"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <div className="disabled-button-info-header">
          <h3 id="param-info-title">{info.title}</h3>
          <button
            ref={closeRef}
            className="disabled-button-info-close"
            onClick={onClose}
            aria-label="Close"
            type="button"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="disabled-button-info-content">
          <p className="param-info-description">{info.description}</p>
          <p className="param-info-methodology-link">
            <Link to="/faq#advanced-settings" onClick={onClose}>
              Learn more about advanced settings
            </Link>
          </p>
        </div>
        <div className="disabled-button-info-footer">
          <button className="disabled-button-info-button" onClick={onClose} type="button" autoFocus>
            Got it
          </button>
        </div>
      </div>
    </div>
  )
}

export function AdvancedSettings({
  temperature,
  onTemperatureChange,
  topP,
  onTopPChange,
  maxTokens,
  onMaxTokensChange,
  reasoningEffort = null,
  onReasoningEffortChange,
  reasoningModels = [],
  maxTokensCap,
  disabled = false,
  isExpanded: controlledExpanded,
  onExpandChange,
  showImageConfig = false,
  aspectRatio = '1:1',
  onAspectRatioChange,
  imageSize = '1K',
  onImageSizeChange,
  supportedAspectRatios = IMAGE_ASPECT_RATIOS,
  supportedImageSizes = IMAGE_SIZES,
  allAspectRatios,
  allImageSizes,
  defaultAspectRatio,
  defaultImageSize,
}: AdvancedSettingsProps) {
  const aspectRatioOptions = allAspectRatios ?? supportedAspectRatios ?? IMAGE_ASPECT_RATIOS
  const imageSizeOptions = allImageSizes ?? supportedImageSizes ?? IMAGE_SIZES
  const supportedRatiosSet = new Set(supportedAspectRatios)
  const supportedSizesSet = new Set(supportedImageSizes)
  /** No aspect ratio or size is shared by every selected image model */
  const imageConfigImpossible =
    showImageConfig && (supportedAspectRatios.length === 0 || supportedImageSizes.length === 0)
  const effectiveMax = Math.max(MAX_TOKENS_MIN, maxTokensCap)
  const [internalExpanded, setInternalExpanded] = useState(false)
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded
  const setIsExpanded =
    onExpandChange !== undefined
      ? (v: boolean) => onExpandChange(v)
      : (v: boolean) => setInternalExpanded(v)
  const [infoKey, setInfoKey] = useState<string | null>(null)
  const { isMobileLayout, useModalForTooltips } = useResponsive()

  const clampedTemp = Math.max(0, Math.min(2, temperature))
  const clampedTopP = Math.max(0, Math.min(1, topP))
  const displayTemp = clampedTemp.toFixed(1)
  const displayTopP = clampedTopP.toFixed(2)

  const imageDefaultRatio = defaultAspectRatio ?? '1:1'
  const imageDefaultSize = defaultImageSize ?? '1K'
  const isNonDefault = showImageConfig
    ? (aspectRatio !== imageDefaultRatio || imageSize !== imageDefaultSize) &&
      !imageConfigImpossible
    : temperature !== DEFAULTS.temperature ||
      topP !== DEFAULTS.topP ||
      maxTokens !== DEFAULTS.maxTokens ||
      reasoningEffort !== DEFAULTS.reasoningEffort

  const FADE_MS = 160
  const [displayImageConfig, setDisplayImageConfig] = useState(showImageConfig)
  const [panelFadeOpacity, setPanelFadeOpacity] = useState(1)

  useEffect(() => {
    if (!isExpanded) {
      setDisplayImageConfig(showImageConfig)
      setPanelFadeOpacity(1)
      return
    }
    if (showImageConfig === displayImageConfig) {
      setPanelFadeOpacity(1)
      return
    }
    setPanelFadeOpacity(0)
    const fadeOutTimer = window.setTimeout(() => {
      setDisplayImageConfig(showImageConfig)
    }, FADE_MS)
    const fadeInTimer = window.setTimeout(() => {
      setPanelFadeOpacity(1)
    }, FADE_MS + 24)
    return () => {
      window.clearTimeout(fadeOutTimer)
      window.clearTimeout(fadeInTimer)
    }
  }, [showImageConfig, isExpanded, displayImageConfig])

  const imageConfigImpossibleDisplayed =
    displayImageConfig && (supportedAspectRatios.length === 0 || supportedImageSizes.length === 0)
  const isNonDefaultDisplayed = displayImageConfig
    ? (aspectRatio !== imageDefaultRatio || imageSize !== imageDefaultSize) &&
      !imageConfigImpossibleDisplayed
    : temperature !== DEFAULTS.temperature ||
      topP !== DEFAULTS.topP ||
      maxTokens !== DEFAULTS.maxTokens ||
      reasoningEffort !== DEFAULTS.reasoningEffort

  const handleReset = () => {
    if (displayImageConfig) {
      const targetRatio = defaultAspectRatio ?? '1:1'
      const targetSize = defaultImageSize ?? '1K'
      onAspectRatioChange?.(targetRatio)
      onImageSizeChange?.(targetSize)
    } else {
      onTemperatureChange(DEFAULTS.temperature)
      onTopPChange(DEFAULTS.topP)
      onMaxTokensChange(DEFAULTS.maxTokens)
      onReasoningEffortChange?.(DEFAULTS.reasoningEffort)
    }
  }

  const handleMaxTokensInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.trim()
    if (v === '') {
      onMaxTokensChange(null)
      return
    }
    const n = parseInt(v, 10)
    if (!Number.isNaN(n)) {
      onMaxTokensChange(Math.max(MAX_TOKENS_MIN, Math.min(effectiveMax, n)))
    }
  }

  const handleMaxTokensSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseInt(e.target.value, 10)
    if (v <= MAX_TOKENS_MIN) {
      onMaxTokensChange(null)
    } else {
      onMaxTokensChange(v)
    }
  }

  const maxTokensSliderValue = maxTokens ?? MAX_TOKENS_MIN

  const renderInfoTrigger = (paramKey: string) => {
    const openModal = () => setInfoKey(paramKey)
    if (useModalForTooltips) {
      return (
        <button
          type="button"
          className="advanced-settings-info-btn"
          onClick={openModal}
          aria-label={`Learn about ${PARAM_INFO[paramKey].title}`}
        >
          <InfoIcon />
        </button>
      )
    }
    return (
      <button
        type="button"
        className="advanced-settings-info-trigger"
        onClick={openModal}
        aria-label={`Learn about ${PARAM_INFO[paramKey].title}`}
      >
        <InfoIcon />
        <span className="advanced-settings-tooltip" role="tooltip">
          {PARAM_INFO[paramKey].description}
        </span>
      </button>
    )
  }

  return (
    <div className={`advanced-settings${isExpanded ? ' advanced-settings-expanded' : ''}`}>
      <button
        type="button"
        className="advanced-settings-toggle"
        onClick={() => setIsExpanded(!isExpanded)}
        disabled={disabled}
        aria-expanded={isExpanded}
        aria-haspopup="true"
        aria-controls="advanced-settings-content"
        title={isNonDefault && !isExpanded ? 'Advanced: custom settings applied' : undefined}
      >
        <span className="advanced-settings-toggle-text">
          {isMobileLayout ? 'Adv' : 'Advanced'}
          {isNonDefault && !isExpanded && (
            <span className="advanced-settings-custom-badge">(custom)</span>
          )}
        </span>
        <svg
          className={`advanced-settings-chevron ${isExpanded ? 'expanded' : ''}`}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden
        >
          <path
            d="M7 10l5 5 5-5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isExpanded && (
        <div id="advanced-settings-content" className="advanced-settings-content">
          <div className="advanced-settings-panel-fade" style={{ opacity: panelFadeOpacity }}>
            {displayImageConfig ? (
              <>
                {/* Aspect Ratio - checkbox-style single-select */}
                <div className="advanced-settings-row">
                  <div className="advanced-settings-label-row">
                    <span id="aspect-ratio-label" className="advanced-settings-label">
                      Aspect ratio
                    </span>
                    {renderInfoTrigger('aspectRatio')}
                  </div>
                  <div
                    className="advanced-settings-option-grid advanced-settings-option-grid--image"
                    role="radiogroup"
                    aria-labelledby="aspect-ratio-label"
                    aria-label="Aspect ratio"
                  >
                    {aspectRatioOptions.map(r => {
                      const isSupported =
                        supportedRatiosSet.has(r) && !imageConfigImpossibleDisplayed
                      const isSelected = aspectRatio === r
                      return (
                        <button
                          key={r}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          aria-disabled={disabled || !isSupported}
                          disabled={disabled || !isSupported}
                          className={`advanced-settings-option-chip ${!isSupported ? 'disabled' : ''} ${isSelected ? 'selected' : ''}`}
                          onClick={() => isSupported && onAspectRatioChange?.(r)}
                        >
                          <span className="advanced-settings-option-chip-label">{r}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
                {/* Image Size - checkbox-style single-select */}
                <div className="advanced-settings-row">
                  <div className="advanced-settings-label-row">
                    <span id="image-size-label" className="advanced-settings-label">
                      Image size
                    </span>
                    {renderInfoTrigger('imageSize')}
                  </div>
                  <div
                    className="advanced-settings-option-grid advanced-settings-option-grid--image"
                    role="radiogroup"
                    aria-labelledby="image-size-label"
                    aria-label="Image size"
                  >
                    {imageSizeOptions.map(s => {
                      const isSupported =
                        supportedSizesSet.has(s) && !imageConfigImpossibleDisplayed
                      const isSelected = imageSize === s
                      return (
                        <button
                          key={s}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          aria-disabled={disabled || !isSupported}
                          disabled={disabled || !isSupported}
                          className={`advanced-settings-option-chip ${!isSupported ? 'disabled' : ''} ${isSelected ? 'selected' : ''}`}
                          onClick={() => isSupported && onImageSizeChange?.(s)}
                        >
                          <span className="advanced-settings-option-chip-label">{s}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Temperature */}
                <div className="advanced-settings-row">
                  <div className="advanced-settings-label-row">
                    <label htmlFor="temperature-slider" className="advanced-settings-label">
                      Temperature
                      <span className="advanced-settings-hint">(0–2)</span>
                    </label>
                    {renderInfoTrigger('temperature')}
                  </div>
                  <div className="advanced-settings-slider-wrap">
                    <input
                      id="temperature-slider"
                      type="range"
                      min="0"
                      max="2"
                      step="0.1"
                      value={clampedTemp}
                      onChange={e => onTemperatureChange(parseFloat(e.target.value))}
                      disabled={disabled}
                      className="advanced-settings-slider"
                      aria-valuemin={0}
                      aria-valuemax={2}
                      aria-valuenow={clampedTemp}
                      aria-valuetext={displayTemp}
                    />
                    <span
                      className={`advanced-settings-value ${temperature !== DEFAULTS.temperature ? 'modified' : ''}`}
                    >
                      {displayTemp}
                    </span>
                  </div>
                </div>

                {/* Top P */}
                <div className="advanced-settings-row">
                  <div className="advanced-settings-label-row">
                    <label htmlFor="top-p-slider" className="advanced-settings-label">
                      Top P<span className="advanced-settings-hint">(0–1)</span>
                    </label>
                    {renderInfoTrigger('topP')}
                  </div>
                  <div className="advanced-settings-slider-wrap">
                    <input
                      id="top-p-slider"
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={clampedTopP}
                      onChange={e => onTopPChange(parseFloat(e.target.value))}
                      disabled={disabled}
                      className="advanced-settings-slider"
                      aria-valuemin={0}
                      aria-valuemax={1}
                      aria-valuenow={clampedTopP}
                      aria-valuetext={displayTopP}
                    />
                    <span
                      className={`advanced-settings-value ${topP !== DEFAULTS.topP ? 'modified' : ''}`}
                    >
                      {displayTopP}
                    </span>
                  </div>
                </div>

                {/* Max Tokens */}
                <div className="advanced-settings-row">
                  <div className="advanced-settings-label-row">
                    <label htmlFor="max-tokens-slider" className="advanced-settings-label">
                      Max output tokens
                      <span className="advanced-settings-hint">
                        (Auto or 256–{effectiveMax.toLocaleString()})
                      </span>
                    </label>
                    {renderInfoTrigger('maxTokens')}
                  </div>
                  <div className="advanced-settings-slider-wrap">
                    <input
                      id="max-tokens-slider"
                      type="range"
                      min={MAX_TOKENS_MIN}
                      max={effectiveMax}
                      step={maxOutputTokensSliderStep(MAX_TOKENS_MIN, effectiveMax)}
                      value={Math.min(maxTokensSliderValue, effectiveMax)}
                      onChange={handleMaxTokensSlider}
                      disabled={disabled}
                      className="advanced-settings-slider"
                      aria-valuemin={MAX_TOKENS_MIN}
                      aria-valuemax={effectiveMax}
                      aria-valuenow={Math.min(maxTokensSliderValue, effectiveMax)}
                      aria-valuetext={maxTokens ? String(maxTokens) : 'Auto'}
                    />
                    <input
                      id="max-tokens-input"
                      type="number"
                      min={MAX_TOKENS_MIN}
                      max={effectiveMax}
                      step={maxOutputTokensSliderStep(MAX_TOKENS_MIN, effectiveMax)}
                      value={maxTokens ?? ''}
                      onChange={handleMaxTokensInput}
                      disabled={disabled}
                      placeholder="Auto"
                      className="advanced-settings-number-input"
                      aria-label="Max output tokens value"
                    />
                  </div>
                </div>

                {/* Reasoning effort */}
                {(() => {
                  const reasoningControlApplies = selectionSupportsReasoningControl(reasoningModels)
                  const ignoredModels = modelsIgnoringReasoningEffort(
                    reasoningModels,
                    reasoningEffort
                  )
                  const mandatoryModels = modelsWithMandatoryReasoning(
                    reasoningModels,
                    reasoningEffort
                  )
                  const chipsDisabled = disabled || !reasoningControlApplies
                  return (
                    <div className="advanced-settings-row">
                      <div className="advanced-settings-label-row">
                        <span id="reasoning-effort-label" className="advanced-settings-label">
                          Reasoning effort
                        </span>
                        {renderInfoTrigger('reasoningEffort')}
                      </div>
                      <div
                        className="advanced-settings-option-grid advanced-settings-option-grid--effort"
                        role="radiogroup"
                        aria-labelledby="reasoning-effort-label"
                        aria-label="Reasoning effort"
                        aria-disabled={chipsDisabled}
                      >
                        {REASONING_EFFORT_CHIPS.map(chip => {
                          const isSelected = reasoningEffort === chip.value
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              aria-disabled={chipsDisabled}
                              disabled={chipsDisabled}
                              className={`advanced-settings-option-chip ${chipsDisabled ? 'disabled' : ''} ${isSelected ? 'selected' : ''}`}
                              onClick={() => {
                                if (!chipsDisabled) onReasoningEffortChange?.(chip.value)
                              }}
                            >
                              <span className="advanced-settings-option-chip-label">
                                {chip.label}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                      <p className="advanced-settings-effort-help">{REASONING_EFFORT_HELP}</p>
                      {!reasoningControlApplies && (
                        <p className="advanced-settings-effort-note" role="status">
                          {REASONING_EFFORT_UNSUPPORTED}
                        </p>
                      )}
                      {reasoningControlApplies && ignoredModels.length > 0 && (
                        <p className="advanced-settings-effort-note" role="status">
                          {formatReasoningEffortIgnoredNotice(ignoredModels.map(m => m.name))}
                        </p>
                      )}
                      {mandatoryModels.length > 0 && (
                        <p className="advanced-settings-effort-note" role="status">
                          {formatMandatoryReasoningNotice(mandatoryModels.map(m => m.name))}
                        </p>
                      )}
                    </div>
                  )
                })()}
              </>
            )}

            {/* Reset to defaults - always visible; disabled when already at defaults */}
            <div className="advanced-settings-reset-row">
              <button
                type="button"
                className="advanced-settings-reset-btn"
                onClick={handleReset}
                disabled={disabled || !isNonDefaultDisplayed || imageConfigImpossibleDisplayed}
                title={
                  isNonDefaultDisplayed
                    ? displayImageConfig
                      ? 'Restore aspect ratio 1:1, image size 1K'
                      : 'Restore Temperature 0.7, Top P 1.0, Max output tokens Auto, Reasoning effort Default'
                    : 'Already using default values'
                }
              >
                Reset to defaults
              </button>
            </div>
          </div>
        </div>
      )}

      {infoKey && <ParamInfoModal paramKey={infoKey} onClose={() => setInfoKey(null)} />}
    </div>
  )
}
