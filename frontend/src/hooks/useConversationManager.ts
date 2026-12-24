import { useCallback, useEffect } from 'react'

import type { AttachedFile, StoredAttachedFile } from '../components/comparison/FileUpload'
import { apiClient } from '../services/api/client'
import { getConversation } from '../services/conversationService'
import type {
  CompareResponse,
  ConversationMessage,
  ConversationRound,
  ConversationSummary,
  ImageComposerAdvancedSettings,
  ModelsByProvider,
  TextComposerAdvancedSettings,
} from '../types'
import { createConversationId, createMessageId, createModelId } from '../types'
import type { ModelConversation, StoredMessage } from '../types/conversation'
import type { WebSearchMode } from '../types/webSearch'
import { isWebSearchMode, webSearchModeFromLegacy } from '../types/webSearch'
import type { StoredFileContentRecord } from '../utils/attachmentStorage'
import { storedRecordsToAttachedFiles } from '../utils/attachmentStorage'
import {
  loadLocalConversationRecord,
  parseLocalConversationRecord,
} from '../utils/conversationAttachmentStore'
import { isErrorMessage, showNotification } from '../utils/error'
import logger from '../utils/logger'
import { inferModelModeForLoadedModels } from '../utils/modelModeInference'
import { normalizeReasoningEffort } from '../utils/reasoningEffort'
import { followUpModelIds, storedModelDisplayName } from '../utils/retiredConversationModels'
import { applyTextComposerAdvancedSettings } from '../utils/textComposerAdvancedRestore'

function extractTextComposerAdvancedFromLoaded(data: {
  textComposerAdvanced?: TextComposerAdvancedSettings
  composer_temperature?: number | null
  composer_top_p?: number | null
  composer_max_tokens?: number | null
  composer_reasoning_effort?: string | null
}): TextComposerAdvancedSettings | undefined {
  if (data.textComposerAdvanced) return data.textComposerAdvanced
  const hasAny =
    data.composer_temperature != null ||
    data.composer_top_p != null ||
    data.composer_max_tokens != null ||
    data.composer_reasoning_effort != null
  if (!hasAny) return undefined
  return {
    temperature: data.composer_temperature ?? 0.7,
    topP: data.composer_top_p ?? 1,
    maxTokens: data.composer_max_tokens ?? null,
    reasoningEffort: normalizeReasoningEffort(data.composer_reasoning_effort ?? null),
  }
}

function extractWebSearchFromLoaded(data: {
  composer_web_search_enabled?: boolean | null
  composer_web_search_mode?: string | null
  webSearchEnabled?: boolean
  webSearchMode?: string | null
}): WebSearchMode | undefined {
  if (isWebSearchMode(data.composer_web_search_mode)) return data.composer_web_search_mode
  if (isWebSearchMode(data.webSearchMode)) return data.webSearchMode
  if (data.composer_web_search_enabled != null) {
    return webSearchModeFromLegacy(Boolean(data.composer_web_search_enabled))
  }
  if (data.webSearchEnabled != null) {
    return webSearchModeFromLegacy(Boolean(data.webSearchEnabled))
  }
  return undefined
}

function extractImageComposerAdvancedFromLoaded(data: {
  imageComposerAdvanced?: ImageComposerAdvancedSettings
  composer_aspect_ratio?: string | null
  composer_image_size?: string | null
}): ImageComposerAdvancedSettings | undefined {
  if (data.imageComposerAdvanced) return data.imageComposerAdvanced
  const hasAny =
    (data.composer_aspect_ratio != null && data.composer_aspect_ratio !== '') ||
    (data.composer_image_size != null && data.composer_image_size !== '')
  if (!hasAny) return undefined
  return {
    aspectRatio: data.composer_aspect_ratio ?? '1:1',
    imageSize: data.composer_image_size ?? '1K',
  }
}

interface UseConversationManagerOptions {
  isAuthenticated: boolean
  showHistoryDropdown: boolean
  loadHistoryFromAPI: () => void
  loadHistoryFromLocalStorage: () => ConversationSummary[]
  setConversationHistory: (history: ConversationSummary[]) => void
  setIsLoadingHistory: (isLoading: boolean) => void
  setAlreadyBrokenOutModels: (models: Set<string>) => void
  setConversations: React.Dispatch<React.SetStateAction<ModelConversation[]>>
  setSelectedModels: (models: string[]) => void
  setOriginalSelectedModels: (models: string[]) => void
  setInput: (value: string) => void
  setIsFollowUpMode: (value: boolean) => void
  setClosedCards: (cards: Set<string>) => void
  setResponse: (response: CompareResponse | null) => void
  error: string | null
  setError: (value: string | null) => void
  setShowHistoryDropdown: (value: boolean) => void
  setIsModelsHidden: (value: boolean) => void
  collapseAllDropdowns: () => void
  justLoadedFromHistoryRef: React.MutableRefObject<boolean>
  setCurrentVisibleComparisonId: (value: string | null) => void
  setModelErrors: (errors: { [key: string]: boolean }) => void
  modelsByProvider: ModelsByProvider
  setModelMode: (mode: 'text' | 'image') => void
  allModels: Array<{ id: string; max_output_tokens?: number }>
  setTemperature: (v: number) => void
  setTopP: (v: number) => void
  setMaxTokens: (v: number | null) => void
  setReasoningEffort: (v: import('../utils/reasoningEffort').UserReasoningEffort | null) => void
  setAspectRatio: (v: string) => void
  setImageSize: (v: string) => void
  setAttachedFiles: React.Dispatch<React.SetStateAction<(AttachedFile | StoredAttachedFile)[]>>
  setWebSearchEnabled: (enabled: boolean) => void
  setConversationWebSearchEnabled: (enabled: boolean | null) => void
  setWebSearchMode?: (mode: WebSearchMode) => void
  setConversationWebSearchMode?: (mode: WebSearchMode | null) => void
}

export function useConversationManager(options: UseConversationManagerOptions) {
  const {
    isAuthenticated,
    showHistoryDropdown,
    loadHistoryFromAPI,
    loadHistoryFromLocalStorage,
    setConversationHistory,
    setIsLoadingHistory,
    setAlreadyBrokenOutModels,
    setConversations,
    setSelectedModels,
    setOriginalSelectedModels,
    setInput,
    setIsFollowUpMode,
    setClosedCards,
    setResponse,
    error,
    setError,
    setShowHistoryDropdown,
    setIsModelsHidden,
    collapseAllDropdowns,
    justLoadedFromHistoryRef,
    setCurrentVisibleComparisonId,
    setModelErrors,
    modelsByProvider,
    setModelMode,
    allModels,
    setTemperature,
    setTopP,
    setMaxTokens,
    setReasoningEffort,
    setAspectRatio,
    setImageSize,
    setAttachedFiles,
    setWebSearchEnabled,
    setConversationWebSearchEnabled,
    setWebSearchMode,
    setConversationWebSearchMode,
  } = options

  const loadConversationFromLocalStorage = useCallback(
    (
      id: string
    ): {
      input_data: string
      models_used: string[]
      messages: StoredMessage[]
      file_contents?: StoredFileContentRecord[]
      conversation_type?: 'comparison' | 'breakout'
      parent_conversation_id?: string | null
      breakout_model_id?: string | null
      already_broken_out_models?: string[]
    } | null => {
      const parsed = parseLocalConversationRecord(id)
      if (!parsed) {
        logger.warn('No conversation found in localStorage for id:', id)
        return null
      }

      const already_broken_out_models: string[] = []
      if (parsed.conversation_type !== 'breakout') {
        const historyJson = localStorage.getItem('compareintel_conversation_history')
        if (historyJson) {
          try {
            const history = JSON.parse(historyJson) as ConversationSummary[]
            const conversationIdNum = parseInt(id, 10)
            const existingBreakouts = history.filter(
              conv =>
                conv.parent_conversation_id === conversationIdNum &&
                conv.conversation_type === 'breakout' &&
                conv.breakout_model_id
            )
            already_broken_out_models.push(
              ...existingBreakouts.map(conv => String(conv.breakout_model_id)).filter(Boolean)
            )
          } catch (error) {
            logger.warn('Failed to compute breakout models for conversation:', error)
          }
        }
      }

      return {
        ...parsed,
        already_broken_out_models,
      }
    },
    []
  )

  const loadConversationFromAPI = useCallback(
    async (
      id: number
    ): Promise<{
      input_data: string
      models_used: string[]
      messages: StoredMessage[]
      file_contents?: StoredFileContentRecord[]
      composer_temperature?: number | null
      composer_top_p?: number | null
      composer_max_tokens?: number | null
      composer_reasoning_effort?: string | null
      composer_aspect_ratio?: string | null
      composer_image_size?: string | null
      composer_web_search_enabled?: boolean | null
      composer_web_search_mode?: string | null
    } | null> => {
      if (!isAuthenticated) return null

      try {
        const conversationId = createConversationId(id)
        // Clear cache for this specific conversation to ensure we get the latest data
        apiClient.deleteCache(`GET:/conversations/${id}`)
        const data = await getConversation(conversationId)
        return {
          input_data: data.input_data,
          models_used: data.models_used,
          file_contents: data.file_contents,
          composer_temperature: data.composer_temperature,
          composer_top_p: data.composer_top_p,
          composer_max_tokens: data.composer_max_tokens,
          composer_reasoning_effort: data.composer_reasoning_effort,
          composer_aspect_ratio: data.composer_aspect_ratio,
          composer_image_size: data.composer_image_size,
          composer_web_search_enabled: data.composer_web_search_enabled,
          composer_web_search_mode: data.composer_web_search_mode,
          messages: await (async () => {
            const { parseSearchMetadata } = await import('../utils/webSearch')
            return data.messages.map(msg => {
              const storedMessage: StoredMessage = {
                role: msg.role,
                content: msg.content,
                created_at: msg.created_at,
              }
              if (msg.model_id !== null && msg.model_id !== undefined) {
                storedMessage.model_id = createModelId(msg.model_id)
              }
              if (msg.id !== undefined && msg.id !== null) {
                storedMessage.id = createMessageId(String(msg.id))
              }
              // Preserve token fields from API response
              if (msg.input_tokens !== undefined && msg.input_tokens !== null) {
                storedMessage.input_tokens = msg.input_tokens
              }
              if (msg.output_tokens !== undefined && msg.output_tokens !== null) {
                storedMessage.output_tokens = msg.output_tokens
              }
              // Preserve success field from API response
              if (msg.success !== undefined) {
                storedMessage.success = msg.success
              }
              if (msg.images !== undefined && msg.images !== null) {
                storedMessage.images = msg.images
              }
              const parsedSearch = parseSearchMetadata(
                (msg as { search_metadata?: unknown }).search_metadata
              )
              if (parsedSearch) {
                storedMessage.search_metadata = parsedSearch
              }
              const savedName = (msg as { model_name?: string | null }).model_name
              if (typeof savedName === 'string' && savedName.trim()) {
                storedMessage.model_name = savedName
              }
              return storedMessage
            })
          })(),
        }
      } catch (error) {
        if (error instanceof Error) {
          logger.error('Failed to load conversation:', error.message)
        } else {
          logger.error('Failed to load conversation from API:', error)
        }
      }
      return null
    },
    [isAuthenticated]
  )

  const loadConversation = useCallback(
    async (summary: ConversationSummary) => {
      setIsLoadingHistory(true)
      try {
        let conversationData: {
          input_data: string
          models_used: string[]
          messages: StoredMessage[]
          file_contents?: StoredFileContentRecord[]
          conversation_type?: 'comparison' | 'breakout'
          parent_conversation_id?: string | null
          breakout_model_id?: string | null
          already_broken_out_models?: string[]
          textComposerAdvanced?: TextComposerAdvancedSettings
          composer_temperature?: number | null
          composer_top_p?: number | null
          composer_max_tokens?: number | null
          composer_reasoning_effort?: string | null
          composer_aspect_ratio?: string | null
          composer_image_size?: string | null
          composer_web_search_enabled?: boolean | null
          composer_web_search_mode?: string | null
          webSearchEnabled?: boolean
          webSearchMode?: string | null
          imageComposerAdvanced?: ImageComposerAdvancedSettings
        } | null = null

        if (isAuthenticated && typeof summary.id === 'number') {
          conversationData = await loadConversationFromAPI(summary.id)
        } else if (!isAuthenticated && typeof summary.id === 'string') {
          conversationData = await loadLocalConversationRecord(summary.id)
          if (conversationData) {
            const already_broken_out_models: string[] = []
            if (conversationData.conversation_type !== 'breakout') {
              const historyJson = localStorage.getItem('compareintel_conversation_history')
              if (historyJson) {
                try {
                  const history = JSON.parse(historyJson) as ConversationSummary[]
                  const conversationIdNum = parseInt(summary.id, 10)
                  const existingBreakouts = history.filter(
                    conv =>
                      conv.parent_conversation_id === conversationIdNum &&
                      conv.conversation_type === 'breakout' &&
                      conv.breakout_model_id
                  )
                  already_broken_out_models.push(
                    ...existingBreakouts.map(conv => String(conv.breakout_model_id)).filter(Boolean)
                  )
                } catch (error) {
                  logger.warn('Failed to compute breakout models when loading conversation:', error)
                }
              }
            }
            conversationData = { ...conversationData, already_broken_out_models }
          }
        }

        if (!conversationData) {
          logger.error('Failed to load conversation data', { summary, isAuthenticated })
          showNotification(
            'Could not load this conversation. It may have been cleared from browser storage.',
            'error'
          )
          return
        }

        const modelsUsed = conversationData.models_used

        if (conversationData.already_broken_out_models) {
          setAlreadyBrokenOutModels(new Set(conversationData.already_broken_out_models))
        } else {
          setAlreadyBrokenOutModels(new Set())
        }

        const messagesByModel: { [key: string]: ConversationMessage[] } = {}
        modelsUsed.forEach((modelId: string) => {
          messagesByModel[modelId] = []
        })

        const sortedMessages = [...conversationData.messages].sort(
          (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
        )

        const rounds: ConversationRound[] = []
        let currentRound: ConversationRound | null = null

        sortedMessages.forEach((msg: StoredMessage) => {
          if (msg.role === 'user') {
            if (currentRound && currentRound.user) {
              rounds.push(currentRound)
            }
            currentRound = { user: msg, assistants: [] }
          } else if (msg.role === 'assistant' && msg.model_id) {
            if (currentRound) {
              const isDuplicate = currentRound.assistants.some(
                asm =>
                  asm.model_id &&
                  msg.model_id &&
                  String(asm.model_id) === String(msg.model_id) &&
                  asm.content === msg.content &&
                  Math.abs(
                    new Date(asm.created_at).getTime() - new Date(msg.created_at).getTime()
                  ) < 1000
              )

              if (!isDuplicate) {
                currentRound.assistants.push(msg)
              }
            } else {
              logger.warn('Assistant message without preceding user message:', msg)
            }
          }
        })

        if (currentRound) {
          rounds.push(currentRound)
        }

        // Only add a round (user + assistant) to a model's conversation if that model responded.
        // Failed models should not have the follow-up prompt in their conversation.
        const { parseSearchMetadata } = await import('../utils/webSearch')
        rounds.forEach(round => {
          modelsUsed.forEach((modelId: string) => {
            const modelAssistant = round.assistants.find(asm => {
              if (!asm.model_id) return false
              return String(asm.model_id) === String(modelId)
            })
            if (!modelAssistant) return // Don't add follow-up to failed models

            messagesByModel[modelId].push({
              id: round.user.id
                ? typeof round.user.id === 'string'
                  ? createMessageId(round.user.id)
                  : createMessageId(String(round.user.id))
                : createMessageId(`${Date.now()}-user-${Math.random()}`),
              type: 'user' as const,
              content: round.user.content,
              timestamp: round.user.created_at || new Date().toISOString(),
              input_tokens: round.user.input_tokens,
            })
            messagesByModel[modelId].push({
              id: modelAssistant.id
                ? typeof modelAssistant.id === 'string'
                  ? createMessageId(modelAssistant.id)
                  : createMessageId(String(modelAssistant.id))
                : createMessageId(`${Date.now()}-${Math.random()}`),
              type: 'assistant' as const,
              content: modelAssistant.content,
              timestamp: modelAssistant.created_at || new Date().toISOString(),
              output_tokens: modelAssistant.output_tokens,
              images: modelAssistant.images,
              searchMetadata: parseSearchMetadata(modelAssistant.search_metadata) ?? undefined,
            })
          })
        })

        const nameSource = conversationData as {
          model_names?: Record<string, string> | null
          modelNames?: Record<string, string> | null
          messages?: StoredMessage[]
        }
        const loadedConversations: ModelConversation[] = modelsUsed.map((modelId: string) => {
          const storedName = storedModelDisplayName(modelId, nameSource)
          return {
            modelId: createModelId(modelId),
            messages: messagesByModel[modelId] || [],
            ...(storedName ? { modelName: storedName } : {}),
          }
        })

        const loadedModelErrors: { [key: string]: boolean } = {}
        modelsUsed.forEach((modelId: string) => {
          const createdModelId = createModelId(modelId)
          const conv = loadedConversations.find(c => c.modelId === createdModelId)

          if (!conv) {
            loadedModelErrors[createdModelId] = true
            return
          }

          const assistantMessages = conv.messages.filter(msg => msg.type === 'assistant')
          if (assistantMessages.length === 0) {
            loadedModelErrors[createdModelId] = true
            return
          }

          const latestMessage = assistantMessages[assistantMessages.length - 1]
          if (latestMessage) {
            if (isErrorMessage(latestMessage.content)) {
              loadedModelErrors[createdModelId] = true
              return
            }

            const modelStoredMessages =
              conversationData?.messages?.filter(
                msg =>
                  msg.role === 'assistant' &&
                  msg.model_id &&
                  String(msg.model_id) === String(modelId)
              ) || []
            if (modelStoredMessages.length > 0) {
              const latestStoredMessage = modelStoredMessages[modelStoredMessages.length - 1]
              if (latestStoredMessage.success === false) {
                loadedModelErrors[createdModelId] = true
              }
            }
          }
        })
        setModelErrors(loadedModelErrors)

        setConversations(loadedConversations)
        const followUpModels = followUpModelIds(modelsUsed, modelsByProvider)
        setSelectedModels(followUpModels)
        setOriginalSelectedModels(followUpModels)
        const textAdvanced = extractTextComposerAdvancedFromLoaded(conversationData)
        const imageAdvanced = extractImageComposerAdvancedFromLoaded(conversationData)
        const targetMode = inferModelModeForLoadedModels([...modelsUsed], modelsByProvider, {
          textComposerAdvanced: textAdvanced,
          imageComposerAdvanced: imageAdvanced,
        })
        setModelMode(targetMode)
        if (targetMode === 'text' && textAdvanced) {
          applyTextComposerAdvancedSettings(
            textAdvanced,
            [...modelsUsed],
            allModels,
            setTemperature,
            setTopP,
            setMaxTokens,
            setReasoningEffort
          )
        }
        if (targetMode === 'image' && imageAdvanced) {
          setAspectRatio(imageAdvanced.aspectRatio)
          setImageSize(imageAdvanced.imageSize)
        }
        const restoredWebSearch = extractWebSearchFromLoaded(conversationData)
        if (restoredWebSearch != null) {
          setConversationWebSearchMode?.(restoredWebSearch)
          setWebSearchMode?.(restoredWebSearch)
          setConversationWebSearchEnabled(restoredWebSearch !== 'off')
          setWebSearchEnabled(restoredWebSearch !== 'off')
        } else {
          setConversationWebSearchEnabled(null)
          setConversationWebSearchMode?.(null)
        }
        setInput('')
        setAttachedFiles(storedRecordsToAttachedFiles(conversationData.file_contents))
        setIsFollowUpMode(loadedConversations.some(conv => conv.messages.length > 0))
        setClosedCards(new Set())
        setResponse(null)
        if (
          error &&
          error.includes('Your input is too long for one or more of the selected models')
        ) {
          setError(null)
        }
        setShowHistoryDropdown(false)
        setIsModelsHidden(true)
        collapseAllDropdowns()

        justLoadedFromHistoryRef.current = true
        setCurrentVisibleComparisonId(String(summary.id))
      } catch (e) {
        logger.error('Failed to load conversation:', e)
      } finally {
        setIsLoadingHistory(false)
      }
    },
    [
      collapseAllDropdowns,
      error,
      isAuthenticated,
      justLoadedFromHistoryRef,
      loadConversationFromAPI,
      loadConversationFromLocalStorage,
      modelsByProvider,
      setModelMode,
      allModels,
      setTemperature,
      setTopP,
      setMaxTokens,
      setReasoningEffort,
      setAspectRatio,
      setImageSize,
      setWebSearchEnabled,
      setConversationWebSearchEnabled,
      setWebSearchMode,
      setConversationWebSearchMode,
      setAlreadyBrokenOutModels,
      setClosedCards,
      setConversations,
      setCurrentVisibleComparisonId,
      setError,
      setInput,
      setIsFollowUpMode,
      setIsLoadingHistory,
      setIsModelsHidden,
      setModelErrors,
      setOriginalSelectedModels,
      setResponse,
      setSelectedModels,
      setShowHistoryDropdown,
      setAttachedFiles,
    ]
  )

  useEffect(() => {
    setCurrentVisibleComparisonId(null)

    if (isAuthenticated) {
      loadHistoryFromAPI()
    } else {
      const history = loadHistoryFromLocalStorage()
      setConversationHistory(history)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, loadHistoryFromAPI, loadHistoryFromLocalStorage])

  useEffect(() => {
    if (showHistoryDropdown) {
      if (isAuthenticated) {
        loadHistoryFromAPI()
      } else {
        const history = loadHistoryFromLocalStorage()
        setConversationHistory(history)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHistoryDropdown, isAuthenticated, loadHistoryFromAPI, loadHistoryFromLocalStorage])

  return {
    loadConversation,
    loadConversationFromAPI,
    loadConversationFromLocalStorage,
  }
}
