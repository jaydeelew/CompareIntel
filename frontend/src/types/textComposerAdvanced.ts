import type { UserReasoningEffort } from '../utils/reasoningEffort'

/**
 * Text-model Advanced settings (temperature, top-p, max output tokens, reasoning effort).
 * Persisted with conversation history (API + localStorage) and saved model selections.
 */
export interface TextComposerAdvancedSettings {
  temperature: number
  topP: number
  maxTokens: number | null
  /** null / omitted = Default (model/provider default) */
  reasoningEffort?: UserReasoningEffort | null
}

/** Image-model Advanced (aspect ratio, output size); persisted with history and saved selections. */
export interface ImageComposerAdvancedSettings {
  aspectRatio: string
  imageSize: string
}
