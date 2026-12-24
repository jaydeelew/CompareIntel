/**
 * Conversation-related types for CompareIntel
 *
 * These types define the structure of conversations, messages, and
 * conversation history throughout the application.
 */

import type { ConversationId, MessageId, ModelId } from './branded'

/**
 * Message type in a conversation
 */
export const MESSAGE_TYPE = {
  USER: 'user',
  ASSISTANT: 'assistant',
} as const

export type MessageType = (typeof MESSAGE_TYPE)[keyof typeof MESSAGE_TYPE]

/**
 * Role type for stored messages (aligns with API)
 */
export const MESSAGE_ROLE = {
  USER: 'user',
  ASSISTANT: 'assistant',
} as const

export type MessageRole = (typeof MESSAGE_ROLE)[keyof typeof MESSAGE_ROLE]

/**
 * A message in a conversation (client-side representation)
 */
export interface ConversationMessage {
  /** Unique identifier for the message */
  id: MessageId
  /** Type of message (user or assistant) */
  type: MessageType
  /** Content of the message */
  content: string
  /** Generated image URLs (for image-generation model responses) */
  images?: string[]
  /** ISO timestamp when the message was created */
  timestamp: string
  /** Input tokens for user messages (from API) */
  input_tokens?: number | null
  /** Output tokens for assistant messages (from API) */
  output_tokens?: number | null
  /** Reported OpenRouter USD cost for this assistant turn, when the stream provided it */
  cost_usd?: number | null
  /** Client-measured time from first token request to model done event */
  latency_ms?: number | null
  /** Web search queries and sources for this assistant turn */
  searchMetadata?: import('./webSearch').SearchMetadata | null
}

/**
 * A stored message (server-side representation)
 */
export interface StoredMessage {
  /** Role of the message sender */
  role: MessageRole
  /** Content of the message */
  content: string
  /** ISO timestamp when the message was created */
  created_at: string
  /** Optional model ID that generated this message (for assistant messages) */
  model_id?: ModelId
  /** Display name saved with this message, when the client stored one */
  model_name?: string | null
  /** Optional unique identifier */
  id?: MessageId | ConversationId
  /** Input tokens for user messages (from API) */
  input_tokens?: number | null
  /** Output tokens for assistant messages (from API) */
  output_tokens?: number | null
  /** Success flag (true if message was successful, false if failed) - only available from API */
  success?: boolean
  /** Generated image URLs (for image-generation model responses) */
  images?: string[]
  /** Web search queries and sources persisted with this assistant turn */
  search_metadata?: import('./webSearch').SearchMetadata | null
}

/**
 * Conversation for a specific model
 */
export interface ModelConversation {
  /** Model ID this conversation belongs to */
  modelId: ModelId
  /** Messages in this conversation */
  messages: ConversationMessage[]
  /**
   * Display name saved with the conversation, when the catalog no longer lists this model.
   * Absent for live models and for history saved before names were stored.
   */
  modelName?: string
}

/**
 * Conversation type for distinguishing comparisons from breakouts
 */
export const CONVERSATION_TYPE = {
  COMPARISON: 'comparison',
  BREAKOUT: 'breakout',
} as const

export type ConversationType = (typeof CONVERSATION_TYPE)[keyof typeof CONVERSATION_TYPE]

/**
 * Summary of a conversation (used in history)
 */
export interface ConversationSummary {
  /** Unique identifier for the conversation */
  id: ConversationId
  /** Initial input data for the conversation */
  input_data: string
  /** Array of model IDs used in this conversation */
  models_used: ModelId[]
  /** Type of conversation: 'comparison' or 'breakout' */
  conversation_type?: ConversationType
  /** ID of parent comparison (for breakout conversations) */
  parent_conversation_id?: number | null
  /** Model ID that was broken out (for breakout conversations) */
  breakout_model_id?: ModelId | null
  /** ISO timestamp when the conversation was created */
  created_at: string
  /** Optional count of messages in the conversation */
  message_count?: number
  /** Platform where the comparison was initiated */
  client_source?: 'web' | 'extension' | string
  /** Skip automatic history trimming */
  saved?: boolean
  /** Saved Text Models Advanced settings (from API); localStorage uses textComposerAdvanced on full payload */
  composer_temperature?: number | null
  composer_top_p?: number | null
  composer_max_tokens?: number | null
  composer_reasoning_effort?: string | null
  composer_aspect_ratio?: string | null
  composer_image_size?: string | null
  composer_web_search_enabled?: boolean | null
  composer_web_search_mode?: import('./webSearch').WebSearchMode | string | null
}

/**
 * A conversation round (user message + all assistant responses)
 */
export interface ConversationRound {
  /** The user message that started this round */
  user: StoredMessage
  /** All assistant responses in this round */
  assistants: StoredMessage[]
}
