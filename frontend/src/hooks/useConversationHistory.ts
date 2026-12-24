// Manages conversation history - API for logged-in users, localStorage for anon users

import { useState, useCallback, useEffect, useMemo } from 'react'

import { getHistoryEntryLimit } from '../config/constants'
import { apiClient } from '../services/api/client'
import { ApiError } from '../services/api/errors'
import {
  getConversations,
  deleteConversation as deleteConversationFromAPI,
  setConversationSaved as setConversationSavedOnAPI,
  importConversations,
} from '../services/conversationService'
import { createConversationId, createModelId } from '../types'
import type {
  ConversationSummary,
  ModelConversation,
  ConversationId,
  StoredMessage,
  User,
  TextComposerAdvancedSettings,
  ImageComposerAdvancedSettings,
} from '../types'
import type { StoredFileContentRecord } from '../utils/attachmentStorage'
import {
  deleteConversationAttachments,
  externalizeImageAttachmentsForStorage,
  loadLocalConversationRecord,
} from '../utils/conversationAttachmentStore'
import { trimHistoryEntries } from '../utils/historyRetention'
import logger from '../utils/logger'

export interface UseConversationHistoryOptions {
  isAuthenticated: boolean
  user: User | null
  authLoading?: boolean
  onDeleteActiveConversation?: () => void
}

export interface UseConversationHistoryReturn {
  conversationHistory: ConversationSummary[]
  setConversationHistory: React.Dispatch<React.SetStateAction<ConversationSummary[]>>
  isLoadingHistory: boolean
  setIsLoadingHistory: React.Dispatch<React.SetStateAction<boolean>>
  historyLimit: number
  currentVisibleComparisonId: string | null
  setCurrentVisibleComparisonId: React.Dispatch<React.SetStateAction<string | null>>
  showHistoryDropdown: boolean
  setShowHistoryDropdown: React.Dispatch<React.SetStateAction<boolean>>
  loadHistoryFromAPI: () => Promise<void>
  loadHistoryFromLocalStorage: () => ConversationSummary[]
  saveConversationToLocalStorage: (
    inputData: string,
    modelsUsed: string[],
    conversationsToSave: ModelConversation[],
    isUpdate?: boolean,
    fileContents?: StoredFileContentRecord[],
    conversationType?: 'comparison' | 'breakout',
    parentConversationId?: string | null,
    breakoutModelId?: string | null,
    textComposerAdvanced?: TextComposerAdvancedSettings,
    imageComposerAdvanced?: ImageComposerAdvancedSettings,
    composerWebSearchEnabled?: boolean,
    composerWebSearchMode?: import('../types/webSearch').WebSearchMode
  ) => Promise<string>
  deleteConversation: (summary: ConversationSummary, e: React.MouseEvent) => Promise<void>
  loadConversationFromAPI: (conversationId: ConversationId) => Promise<ModelConversation[] | null>
  loadConversationFromLocalStorage: (conversationId: string) => ModelConversation[]
  syncHistoryAfterComparison: (inputData: string, selectedModels: string[]) => Promise<void>
  toggleConversationSaved: (summary: ConversationSummary, saved: boolean) => Promise<void>
}

export function useConversationHistory({
  isAuthenticated,
  user,
  authLoading = false,
  onDeleteActiveConversation,
}: UseConversationHistoryOptions): UseConversationHistoryReturn {
  const [conversationHistory, setConversationHistory] = useState<ConversationSummary[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [currentVisibleComparisonId, setCurrentVisibleComparisonId] = useState<string | null>(null)
  const [showHistoryDropdown, setShowHistoryDropdown] = useState(false)

  const historyLimit = useMemo(() => {
    if (!isAuthenticated || !user) return getHistoryEntryLimit('unregistered')
    return getHistoryEntryLimit(user.subscription_tier || 'free')
  }, [isAuthenticated, user])

  // Load conversation history from localStorage (unregistered users)
  const loadHistoryFromLocalStorage = useCallback((): ConversationSummary[] => {
    try {
      const historyJson = localStorage.getItem('compareintel_conversation_history')
      if (!historyJson) return []
      const history = JSON.parse(historyJson) as ConversationSummary[]
      // Sort by created_at descending (most recent first)
      return history.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
    } catch (e) {
      logger.error('Failed to load conversation history from localStorage:', e)
      return []
    }
  }, [])

  const applyLocalHistoryCap = useCallback((): ConversationSummary[] => {
    const history = loadHistoryFromLocalStorage()
    const limited = trimHistoryEntries(history, historyLimit)
    if (limited.length === history.length) return limited

    localStorage.setItem('compareintel_conversation_history', JSON.stringify(limited))
    const kept = new Set(limited.map(item => String(item.id)))
    for (const item of history) {
      if (!kept.has(String(item.id))) {
        localStorage.removeItem(`compareintel_conversation_${item.id}`)
        void deleteConversationAttachments(String(item.id))
      }
    }
    return limited
  }, [historyLimit, loadHistoryFromLocalStorage])

  // Save conversation to localStorage (unregistered users)
  // Returns the conversationId of the saved conversation
  const saveConversationToLocalStorage = useCallback(
    async (
      inputData: string,
      modelsUsed: string[],
      conversationsToSave: ModelConversation[],
      isUpdate: boolean = false,
      fileContents?: StoredFileContentRecord[],
      conversationType: 'comparison' | 'breakout' = 'comparison',
      parentConversationId?: string | null,
      breakoutModelId?: string | null,
      textComposerAdvanced?: TextComposerAdvancedSettings,
      imageComposerAdvanced?: ImageComposerAdvancedSettings,
      composerWebSearchEnabled?: boolean,
      composerWebSearchMode?: import('../types/webSearch').WebSearchMode
    ): Promise<string> => {
      try {
        const history = loadHistoryFromLocalStorage()

        // Calculate total messages across all models
        const totalMessages = conversationsToSave.reduce(
          (sum, conv) => sum + conv.messages.length,
          0
        )

        let conversationId: string
        let existingConversation: ConversationSummary | undefined

        if (isUpdate) {
          // Find existing conversation by matching first user message and models
          existingConversation = history.find(conv => {
            if (typeof conv.id !== 'string') return false
            const modelsMatch =
              JSON.stringify([...conv.models_used].sort()) ===
              JSON.stringify([...modelsUsed].sort())
            // Check if the input_data matches (first query)
            // OR check if any stored conversation has a first user message matching this inputData
            if (modelsMatch) {
              // Load the conversation to check its first user message
              try {
                const storedData = localStorage.getItem(`compareintel_conversation_${conv.id}`)
                if (storedData) {
                  const parsed = JSON.parse(storedData) as {
                    messages?: StoredMessage[]
                    input_data?: string
                  }
                  // Check if the first user message in stored data matches our inputData
                  const firstStoredUserMsg = parsed.messages?.find(
                    (m: StoredMessage) => m.role === 'user'
                  )
                  if (firstStoredUserMsg && firstStoredUserMsg.content === inputData) {
                    return true
                  }
                  // Also check if input_data field matches
                  if (parsed.input_data === inputData) {
                    return true
                  }
                }
              } catch {
                // If we can't parse, fall back to input_data match
                return conv.input_data === inputData
              }
            }
            return false
          })

          if (existingConversation) {
            conversationId = String(existingConversation.id)
          } else {
            // Couldn't find existing, create new (shouldn't happen)
            conversationId = Date.now().toString()
            isUpdate = false
          }
        } else {
          // Create new conversation
          conversationId = Date.now().toString()
        }

        // Create or update conversation summary
        // When updating, preserve existing breakout fields unless explicitly changing conversation type
        const isChangingConversationType =
          existingConversation &&
          (parentConversationId !== undefined || breakoutModelId !== undefined)

        const conversationSummary: ConversationSummary = existingConversation
          ? {
              ...existingConversation,
              message_count: totalMessages,
              // Preserve existing conversation_type unless explicitly changing it (creating breakout)
              conversation_type: isChangingConversationType
                ? conversationType
                : existingConversation.conversation_type || conversationType,
              // Only update parent_conversation_id and breakout_model_id if explicitly provided
              parent_conversation_id:
                parentConversationId !== undefined
                  ? parentConversationId
                    ? parseInt(parentConversationId, 10)
                    : null
                  : existingConversation.parent_conversation_id,
              breakout_model_id:
                breakoutModelId !== undefined
                  ? breakoutModelId
                    ? createModelId(breakoutModelId)
                    : null
                  : existingConversation.breakout_model_id,
              saved: existingConversation.saved === true,
            }
          : {
              id: createConversationId(conversationId),
              input_data: inputData,
              models_used: modelsUsed.map(id => createModelId(id)),
              conversation_type: conversationType,
              parent_conversation_id: parentConversationId
                ? parseInt(parentConversationId, 10)
                : null,
              breakout_model_id: breakoutModelId ? createModelId(breakoutModelId) : null,
              created_at: new Date().toISOString(),
              message_count: totalMessages,
              saved: false,
            }

        // Update history list
        let updatedHistory: ConversationSummary[]
        if (isUpdate && existingConversation) {
          // Update existing entry in place
          // Compare IDs as strings to handle both ConversationId branded types and raw strings
          updatedHistory = history.map(conv =>
            String(conv.id) === String(conversationId) ? conversationSummary : conv
          )
        } else {
          // Remove any existing conversation with the same input and models (to prevent duplicates)
          // For breakout conversations, allow multiple breakouts with the same model from the same parent
          // Each breakout gets a unique ID (timestamp-based) so they can diverge independently
          const filteredHistory = history.filter(conv => {
            // For breakout conversations, don't filter - allow multiple breakouts with same model/parent
            if (conversationType === 'breakout') {
              // Keep all conversations - each breakout is unique even if same model/parent
              return true
            }
            // For regular comparisons, check input_data and models_used to prevent duplicates
            return !(
              conv.input_data === inputData &&
              JSON.stringify([...conv.models_used].sort()) ===
                JSON.stringify([...modelsUsed].sort())
            )
          })

          filteredHistory.unshift(conversationSummary)
          updatedHistory = filteredHistory
        }

        // Sort by created_at DESC
        const sorted = updatedHistory.sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
        const limited = trimHistoryEntries(sorted, historyLimit)

        // Store full conversation data with ID as key
        // Format: messages with role and model_id for proper reconstruction
        const conversationMessages: StoredMessage[] = []
        const seenUserMessages = new Set<string>() // Track user messages to avoid duplicates

        // Simple token estimation function (1 token ≈ 4 chars) for when token counts are missing
        const estimateTokensSimple = (text: string): number => {
          if (!text.trim()) {
            return 0
          }
          return Math.max(1, Math.ceil(text.length / 4))
        }

        // Group messages from conversations by model
        conversationsToSave.forEach(conv => {
          conv.messages.forEach(msg => {
            if (msg.type === 'user') {
              // Deduplicate user messages - same content and timestamp (within 1 second) = same message
              const userKey = `${msg.content}-${new Date(msg.timestamp).getTime()}`
              if (!seenUserMessages.has(userKey)) {
                seenUserMessages.add(userKey)
                const userMessage: StoredMessage = {
                  role: 'user',
                  content: msg.content,
                  created_at: msg.timestamp,
                }
                // Preserve token counts if available, otherwise estimate
                userMessage.input_tokens =
                  msg.input_tokens !== undefined && msg.input_tokens !== null
                    ? msg.input_tokens
                    : estimateTokensSimple(msg.content)
                conversationMessages.push(userMessage)
              }
            } else {
              const assistantMessage: StoredMessage = {
                role: 'assistant',
                model_id: conv.modelId,
                content: msg.content,
                created_at: msg.timestamp,
              }
              // Preserve token counts if available, otherwise estimate
              assistantMessage.output_tokens =
                msg.output_tokens !== undefined && msg.output_tokens !== null
                  ? msg.output_tokens
                  : estimateTokensSimple(msg.content)
              if (msg.searchMetadata) {
                assistantMessage.search_metadata = msg.searchMetadata
              }
              conversationMessages.push(assistantMessage)
            }
          })
        })

        // Get existing conversation data to preserve created_at if updating
        const existingData =
          isUpdate && existingConversation
            ? JSON.parse(
                localStorage.getItem(`compareintel_conversation_${conversationId}`) || '{}'
              )
            : null

        let storedTextAdvanced: TextComposerAdvancedSettings | undefined
        if (textComposerAdvanced !== undefined) {
          storedTextAdvanced = textComposerAdvanced
        } else if (isUpdate && existingData?.textComposerAdvanced) {
          storedTextAdvanced = existingData.textComposerAdvanced as TextComposerAdvancedSettings
        }

        let storedImageAdvanced: ImageComposerAdvancedSettings | undefined
        if (imageComposerAdvanced !== undefined) {
          storedImageAdvanced = imageComposerAdvanced
        } else if (isUpdate && existingData?.imageComposerAdvanced) {
          storedImageAdvanced = existingData.imageComposerAdvanced as ImageComposerAdvancedSettings
        }

        let storedWebSearch: boolean | undefined
        if (composerWebSearchEnabled !== undefined) {
          storedWebSearch = composerWebSearchEnabled
        } else if (isUpdate && existingData?.webSearchEnabled != null) {
          storedWebSearch = Boolean(existingData.webSearchEnabled)
        }

        let storedWebSearchMode = composerWebSearchMode
        if (!storedWebSearchMode && isUpdate && existingData?.webSearchMode) {
          storedWebSearchMode = existingData.webSearchMode
        }

        const externalizedFileContents = await externalizeImageAttachmentsForStorage(
          conversationId,
          fileContents || []
        )

        localStorage.setItem(
          `compareintel_conversation_${conversationId}`,
          JSON.stringify({
            input_data: inputData, // Always keep first query as input_data (with placeholders)
            models_used: modelsUsed,
            conversation_type: conversationType,
            parent_conversation_id: parentConversationId || null,
            breakout_model_id: breakoutModelId || null,
            created_at: existingData?.created_at || conversationSummary.created_at,
            messages: conversationMessages,
            file_contents: externalizedFileContents,
            ...(storedTextAdvanced != null ? { textComposerAdvanced: storedTextAdvanced } : {}),
            ...(storedImageAdvanced != null ? { imageComposerAdvanced: storedImageAdvanced } : {}),
            ...(storedWebSearch != null ? { webSearchEnabled: storedWebSearch } : {}),
            ...(storedWebSearchMode != null ? { webSearchMode: storedWebSearchMode } : {}),
          })
        )

        // Store summary list only after full conversation payload succeeds
        localStorage.setItem('compareintel_conversation_history', JSON.stringify(limited))

        // Delete full conversation data for any conversations that are no longer in the limited list
        const limitedIds = new Set(limited.map(conv => conv.id))
        const keysToDelete: string[] = []
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)
          if (
            key &&
            key.startsWith('compareintel_conversation_') &&
            key !== 'compareintel_conversation_history'
          ) {
            // Extract the conversation ID from the key (format: compareintel_conversation_{id})
            const convId = key.replace('compareintel_conversation_', '')
            if (!limitedIds.has(createConversationId(convId))) {
              keysToDelete.push(key)
            }
          }
        }
        // Delete the old conversation data
        keysToDelete.forEach(key => {
          localStorage.removeItem(key)
          const evictedId = key.replace('compareintel_conversation_', '')
          void deleteConversationAttachments(evictedId)
        })

        setConversationHistory(loadHistoryFromLocalStorage())

        return conversationId
      } catch (e) {
        logger.error('Failed to save conversation to localStorage:', e)
        return ''
      }
    },
    [loadHistoryFromLocalStorage, historyLimit]
  )

  // Load conversation history from API (authenticated users)
  const loadHistoryFromAPI = useCallback(async () => {
    if (!isAuthenticated) return

    setIsLoadingHistory(true)
    try {
      const data = await getConversations()
      // Ensure created_at is a string if it's not already, and models_used is always an array
      const formattedData: ConversationSummary[] = Array.isArray(data)
        ? data.map(item => {
            const summary: ConversationSummary = {
              ...item,
              created_at:
                typeof item.created_at === 'string'
                  ? item.created_at
                  : new Date(item.created_at).toISOString(),
              models_used: Array.isArray(item.models_used) ? item.models_used : [],
              composer_temperature: item.composer_temperature ?? undefined,
              composer_top_p: item.composer_top_p ?? undefined,
              composer_max_tokens: item.composer_max_tokens ?? undefined,
              composer_reasoning_effort: item.composer_reasoning_effort ?? undefined,
              composer_aspect_ratio: item.composer_aspect_ratio ?? undefined,
              composer_image_size: item.composer_image_size ?? undefined,
              composer_web_search_enabled: item.composer_web_search_enabled ?? undefined,
            }
            return summary
          })
        : []
      setConversationHistory(formattedData)
    } catch (error) {
      const ctx = error instanceof ApiError ? `${error.status}: ${error.message}` : error
      logger.error('Failed to load conversation history:', ctx)
      setConversationHistory([])
    } finally {
      setIsLoadingHistory(false)
    }
  }, [isAuthenticated])

  // Delete conversation from API (authenticated users) or localStorage (unregistered users)
  const deleteConversation = useCallback(
    async (summary: ConversationSummary, e: React.MouseEvent) => {
      e.stopPropagation() // Prevent triggering the loadConversation onClick

      // Check if the deleted item is the currently active comparison
      const isActiveItem =
        currentVisibleComparisonId && String(summary.id) === currentVisibleComparisonId

      // If this was the active item, call the callback to reset UI state
      if (isActiveItem && onDeleteActiveConversation) {
        onDeleteActiveConversation()
      }
      if (isActiveItem) {
        setCurrentVisibleComparisonId(null)
      }

      // Optimistically remove from UI immediately
      setConversationHistory(prev => prev.filter(conv => conv.id !== summary.id))

      if (isAuthenticated && typeof summary.id === 'number') {
        try {
          await deleteConversationFromAPI(summary.id)
          apiClient.deleteCache('GET:/conversations')
        } catch (error) {
          setConversationHistory(prev => {
            if (prev.some(conv => conv.id === summary.id)) return prev
            return [summary, ...prev].sort(
              (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            )
          })
          if (isActiveItem) {
            setCurrentVisibleComparisonId(String(summary.id))
          }
          const ctx = error instanceof ApiError ? error.message : error
          logger.error('Failed to delete conversation:', ctx)
        }
      } else if (!isAuthenticated && typeof summary.id === 'string') {
        try {
          localStorage.removeItem(`compareintel_conversation_${summary.id}`)
          void deleteConversationAttachments(String(summary.id))

          const history = loadHistoryFromLocalStorage()
          const updatedHistory = history.filter(conv => conv.id !== summary.id)
          localStorage.setItem('compareintel_conversation_history', JSON.stringify(updatedHistory))
        } catch (error) {
          setConversationHistory(prev => {
            if (prev.some(conv => conv.id === summary.id)) return prev
            return [summary, ...prev].sort(
              (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            )
          })
          if (isActiveItem) {
            setCurrentVisibleComparisonId(String(summary.id))
          }
          logger.error('Failed to delete conversation from localStorage:', error)
        }
      }
    },
    [
      isAuthenticated,
      currentVisibleComparisonId,
      loadHistoryFromLocalStorage,
      onDeleteActiveConversation,
    ]
  )

  // Load full conversation from API (authenticated users)
  // Note: This is a simplified version. The actual loading logic is in App.tsx
  // because it requires complex data transformation that depends on App.tsx types
  const loadConversationFromAPI = useCallback(
    async (_conversationId: ConversationId): Promise<ModelConversation[] | null> => {
      try {
        // This is a placeholder - actual implementation is in App.tsx
        logger.warn('loadConversationFromAPI called from hook - should use App.tsx version')
        return null
      } catch (error) {
        const ctx = error instanceof ApiError ? error.message : error
        logger.error('Failed to load conversation:', ctx)
        return null
      }
    },
    []
  )

  // Load full conversation from localStorage (unregistered users)
  const loadConversationFromLocalStorage = useCallback(
    (conversationId: string): ModelConversation[] => {
      try {
        const conversationJson = localStorage.getItem(`compareintel_conversation_${conversationId}`)
        if (!conversationJson) {
          logger.error('Conversation not found in localStorage:', conversationId)
          return []
        }
        const conversationData = JSON.parse(conversationJson) as {
          conversations: ModelConversation[]
        }
        return conversationData.conversations.map((conv: ModelConversation) => ({
          ...conv,
          isStreaming: false,
        }))
      } catch (e) {
        logger.error('Failed to load conversation from localStorage:', e)
        return []
      }
    },
    []
  )

  // Load conversation history on mount and when auth status changes
  useEffect(() => {
    if (authLoading) return
    if (isAuthenticated) {
      loadHistoryFromAPI()
    } else {
      setConversationHistory(applyLocalHistoryCap())
    }
  }, [authLoading, isAuthenticated, loadHistoryFromAPI, applyLocalHistoryCap])

  useEffect(() => {
    if (authLoading || !isAuthenticated) return
    let cancelled = false

    const migrateDeviceHistory = async () => {
      const local = loadHistoryFromLocalStorage()
      if (local.length === 0) return

      const conversations = []
      for (const summary of local) {
        const record = await loadLocalConversationRecord(String(summary.id))
        if (!record?.messages?.length) continue
        conversations.push({
          input_data: record.input_data || summary.input_data,
          models_used: (record.models_used || summary.models_used).map(String),
          messages: record.messages.map(message => ({
            role: message.role,
            content: message.content,
            model_id: message.model_id ?? null,
            created_at: message.created_at,
          })),
          client_source: summary.client_source || 'web',
          created_at: record.created_at || summary.created_at,
          saved: summary.saved === true,
        })
      }
      if (cancelled || conversations.length === 0) return

      await importConversations(conversations)
      if (cancelled) return

      for (const summary of local) {
        localStorage.removeItem(`compareintel_conversation_${summary.id}`)
        void deleteConversationAttachments(String(summary.id))
      }
      localStorage.removeItem('compareintel_conversation_history')
      await loadHistoryFromAPI()
    }

    void migrateDeviceHistory().catch(error => {
      logger.error('Failed to move device history onto the account:', error)
    })

    return () => {
      cancelled = true
    }
  }, [authLoading, isAuthenticated, loadHistoryFromAPI, loadHistoryFromLocalStorage])

  // Refresh history when dropdown is opened for authenticated users
  useEffect(() => {
    if (!showHistoryDropdown || authLoading) return
    if (isAuthenticated) {
      loadHistoryFromAPI()
    } else {
      setIsLoadingHistory(false)
      setConversationHistory(applyLocalHistoryCap())
    }
  }, [showHistoryDropdown, authLoading, isAuthenticated, loadHistoryFromAPI, applyLocalHistoryCap])

  /**
   * Sync conversation history after a comparison completes
   * For authenticated users: reload from API and set the new comparison as active
   * This ensures the new comparison shows up immediately in the history dropdown
   *
   * @param inputData - The input text from the comparison
   * @param selectedModels - The models that were compared
   */
  const syncHistoryAfterComparison = useCallback(
    async (inputData: string, selectedModels: string[]) => {
      if (!isAuthenticated) {
        // For unregistered users, saveConversationToLocalStorage already updates state immediately
        return
      }

      // Clear cache for conversations endpoint to force fresh data
      apiClient.deleteCache('GET:/conversations')

      // Helper function to normalize model IDs for comparison
      const normalizeModels = (models: string[]): string[] => {
        return [...models].sort().map(m => m.trim().toLowerCase())
      }

      // Helper function to fetch and find the matching conversation
      const fetchAndFindConversation = async (): Promise<ConversationSummary | null> => {
        const data = await getConversations()

        // Format the data to ensure consistency
        const formattedData: ConversationSummary[] = Array.isArray(data)
          ? data.map(item => {
              const summary: ConversationSummary = {
                ...item,
                created_at:
                  typeof item.created_at === 'string'
                    ? item.created_at
                    : new Date(item.created_at).toISOString(),
                models_used: Array.isArray(item.models_used) ? item.models_used : [],
                composer_temperature: item.composer_temperature ?? undefined,
                composer_top_p: item.composer_top_p ?? undefined,
                composer_max_tokens: item.composer_max_tokens ?? undefined,
                composer_reasoning_effort: item.composer_reasoning_effort ?? undefined,
                composer_aspect_ratio: item.composer_aspect_ratio ?? undefined,
                composer_image_size: item.composer_image_size ?? undefined,
                composer_web_search_enabled: item.composer_web_search_enabled ?? undefined,
              }
              return summary
            })
          : []

        // Update state with the fresh data
        setConversationHistory(formattedData)

        // Normalize selected models for comparison
        const normalizedSelectedModels = normalizeModels(selectedModels)

        // Find the newly saved comparison and set it as active
        // Match by models and input_data to find the conversation we just created
        // Use more lenient matching to handle potential format differences
        const matchingConversation = formattedData.find((summary: ConversationSummary) => {
          // Normalize models from API response
          const normalizedSummaryModels = normalizeModels(
            Array.isArray(summary.models_used) ? summary.models_used : []
          )

          // Compare normalized model arrays
          const modelsMatch =
            JSON.stringify(normalizedSummaryModels) === JSON.stringify(normalizedSelectedModels)

          // Compare input data (exact match required)
          const inputMatches = summary.input_data === inputData

          return modelsMatch && inputMatches
        })

        return matchingConversation || null
      }

      // Try to find the conversation with retries (in case backend is still saving)
      const maxRetries = 5 // Increased retries
      const retryDelay = 800 // Increased delay to give backend more time

      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          const matchingConversation = await fetchAndFindConversation()

          if (matchingConversation) {
            // Clear cache for this specific conversation to ensure fresh data on reload
            apiClient.deleteCache(`GET:/conversations/${matchingConversation.id}`)
            // Set this as the active comparison so it shows as highlighted in dropdown
            setCurrentVisibleComparisonId(String(matchingConversation.id))
            return // Success - found the conversation
          }

          // If not found and we have retries left, wait and try again
          if (attempt < maxRetries - 1) {
            await new Promise(resolve => setTimeout(resolve, retryDelay))
          }
        } catch (_error) {
          // If fetch fails, try again if retries remain
          if (attempt === maxRetries - 1) {
            // Last attempt failed, fall back to loadHistoryFromAPI
            await loadHistoryFromAPI()
          } else {
            // Wait before retrying
            await new Promise(resolve => setTimeout(resolve, retryDelay))
          }
        }
      }
    },
    [isAuthenticated, loadHistoryFromAPI]
  )

  const toggleConversationSaved = useCallback(
    async (summary: ConversationSummary, saved: boolean) => {
      setConversationHistory(current =>
        current.map(item => (item.id === summary.id ? { ...item, saved } : item))
      )

      if (isAuthenticated && typeof summary.id === 'number') {
        try {
          const updated = await setConversationSavedOnAPI(summary.id, saved)
          setConversationHistory(current =>
            current.map(item => (item.id === updated.id ? { ...item, saved: updated.saved } : item))
          )
        } catch (error) {
          setConversationHistory(current =>
            current.map(item => (item.id === summary.id ? { ...item, saved: summary.saved } : item))
          )
          logger.error('Failed to update saved conversation:', error)
        }
        return
      }

      if (typeof summary.id !== 'string') return
      try {
        const history = loadHistoryFromLocalStorage()
        const next = trimHistoryEntries(
          history.map(item => (String(item.id) === String(summary.id) ? { ...item, saved } : item)),
          historyLimit
        )
        localStorage.setItem('compareintel_conversation_history', JSON.stringify(next))
        const kept = new Set(next.map(item => String(item.id)))
        for (const item of history) {
          if (!kept.has(String(item.id))) {
            localStorage.removeItem(`compareintel_conversation_${item.id}`)
            void deleteConversationAttachments(String(item.id))
          }
        }
        setConversationHistory(next)
      } catch (error) {
        logger.error('Failed to update saved conversation in localStorage:', error)
        setConversationHistory(loadHistoryFromLocalStorage())
      }
    },
    [historyLimit, isAuthenticated, loadHistoryFromLocalStorage]
  )

  return {
    conversationHistory,
    setConversationHistory,
    isLoadingHistory,
    setIsLoadingHistory,
    historyLimit,
    currentVisibleComparisonId,
    setCurrentVisibleComparisonId,
    showHistoryDropdown,
    setShowHistoryDropdown,
    loadHistoryFromAPI,
    loadHistoryFromLocalStorage,
    saveConversationToLocalStorage,
    deleteConversation,
    loadConversationFromAPI,
    loadConversationFromLocalStorage,
    syncHistoryAfterComparison,
    toggleConversationSaved,
  }
}
