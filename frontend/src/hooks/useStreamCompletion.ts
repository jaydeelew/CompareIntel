/**
 * useStreamCompletion - Post-stream result application for comparisons.
 * Applies model errors, tabs, response, conversations, history save, usage tracking.
 */

import { useCallback } from 'react'

import type { AttachedFile, StoredAttachedFile } from '../components/comparison'
import { apiClient } from '../services/api/client'
import { isCancellationError } from '../services/api/errors'
import { getRateLimitStatus } from '../services/compareService'
import { createStreamingMessage, estimateTokensSimple } from '../services/sseProcessor'
import type { ProcessStreamResult } from '../services/sseProcessor'
import type { ActiveResultTabs, ModelConversation } from '../types'
import { RESULT_TAB, createModelId } from '../types'
import {
  collectFileContentsForStorage,
  type StoredFileContentRecord,
} from '../utils/attachmentStorage'
import { isErrorMessage } from '../utils/error'
import logger from '../utils/logger'
import { latencyMsBetween, lookupPerModelUsage } from '../utils/verdictMetrics'

export interface UseStreamCompletionConfig {
  selectedModels: string[]
  input: string
  isFollowUpMode: boolean
  isAuthenticated: boolean
  attachedFiles: (AttachedFile | StoredAttachedFile)[]
  browserFingerprint: string
  lastSubmittedInputRef: React.MutableRefObject<string>
  userCancelledRef: React.MutableRefObject<boolean>
  modelMode: 'text' | 'image'
  temperature: number
  topP: number
  maxTokens: number | null
  reasoningEffort?: import('../utils/reasoningEffort').UserReasoningEffort | null
  aspectRatio: string
  imageSize: string
  conversationWebSearchEnabled: boolean | null
  webSearchEnabled: boolean
  webSearchMode?: import('../types/webSearch').WebSearchMode
  conversationWebSearchMode?: import('../types/webSearch').WebSearchMode | null
  suppressResultsAutoScroll?: boolean
}

export interface UseStreamCompletionCallbacks {
  setError: React.Dispatch<React.SetStateAction<string | null>>
  setModelErrors: React.Dispatch<React.SetStateAction<{ [key: string]: boolean }>>
  setActiveResultTabs: React.Dispatch<React.SetStateAction<ActiveResultTabs>>
  setResponse: (response: import('../types').CompareResponse | null) => void
  setConversations: React.Dispatch<React.SetStateAction<ModelConversation[]>>
  setInput: (input: string) => void
  setCurrentVisibleComparisonId: React.Dispatch<React.SetStateAction<string | null>>
  setUsageCount: React.Dispatch<React.SetStateAction<number>>
  extractFileContentForStorage: (files: AttachedFile[]) => Promise<StoredFileContentRecord[]>
  saveConversationToLocalStorage: (
    inputData: string,
    models: string[],
    conversations: ModelConversation[],
    isUpdate: boolean,
    fileContents?: StoredFileContentRecord[],
    conversationType?: 'comparison' | 'breakout',
    parentConversationId?: string | null,
    breakoutModelId?: string | null,
    textComposerAdvanced?: import('../types').TextComposerAdvancedSettings,
    imageComposerAdvanced?: import('../types').ImageComposerAdvancedSettings,
    composerWebSearchEnabled?: boolean,
    composerWebSearchMode?: import('../types/webSearch').WebSearchMode
  ) => Promise<string | null>
  syncHistoryAfterComparison: (input: string, models: string[]) => Promise<void>
  getFirstUserMessage: () => import('../types/conversation').ConversationMessage | undefined
  scrollConversationsToBottom: () => void
  refreshUser: () => Promise<void>
}

export function useStreamCompletion(
  config: UseStreamCompletionConfig,
  callbacks: UseStreamCompletionCallbacks
) {
  const {
    selectedModels,
    input,
    isFollowUpMode,
    isAuthenticated,
    attachedFiles,
    browserFingerprint,
    lastSubmittedInputRef,
    userCancelledRef,
    modelMode,
    temperature,
    topP,
    maxTokens,
    reasoningEffort = null,
    aspectRatio,
    imageSize,
    conversationWebSearchEnabled,
    webSearchEnabled,
    webSearchMode = 'auto',
    conversationWebSearchMode = null,
    suppressResultsAutoScroll = false,
  } = config

  const {
    setError,
    setModelErrors,
    setActiveResultTabs,
    setResponse,
    setConversations,
    setInput,
    setCurrentVisibleComparisonId,
    setUsageCount,
    extractFileContentForStorage,
    saveConversationToLocalStorage,
    syncHistoryAfterComparison,
    getFirstUserMessage,
    scrollConversationsToBottom,
    refreshUser,
  } = callbacks

  const applyStreamCompletion = useCallback(
    async (
      streamResult: ProcessStreamResult,
      startTime: number,
      userTimestamp: string
    ): Promise<void> => {
      const {
        streamingResults,
        streamingImages = {},
        completedModels,
        localModelErrors,
        modelStartTimes,
        modelCompletionTimes,
        streamingMetadata,
        streamError,
        searchMetadataByModel = {},
      } = streamResult

      const textComposerSnapshot =
        modelMode === 'text'
          ? { temperature, topP, maxTokens, reasoningEffort: reasoningEffort ?? null }
          : undefined
      const imageComposerSnapshot = modelMode === 'image' ? { aspectRatio, imageSize } : undefined
      const composerWebSearchSnapshot = conversationWebSearchEnabled ?? webSearchEnabled

      if (streamError) {
        const errorModelErrors: { [key: string]: boolean } = { ...localModelErrors }
        selectedModels.forEach(modelId => {
          const createdModelId = createModelId(modelId)
          if (!completedModels.has(createdModelId)) {
            errorModelErrors[createdModelId] = true
          }
        })
        setModelErrors(errorModelErrors)
        setError(`Streaming error: ${streamError.message}. Partial results have been saved.`)
        setTimeout(() => setError(null), 10000)
      }

      const hasContentOrImages = (modelId: string) => {
        const content = (streamingResults[modelId] || '').trim()
        const images = streamingImages[modelId] || []
        return content.length > 0 || images.length > 0
      }

      const finalModelErrors: { [key: string]: boolean } = { ...localModelErrors }
      selectedModels.forEach(modelId => {
        const createdModelId = createModelId(modelId)
        if (!completedModels.has(createdModelId)) {
          if (!hasContentOrImages(createdModelId)) {
            finalModelErrors[createdModelId] = true
          }
        }
      })
      setModelErrors(finalModelErrors)

      const formattedTabs: ActiveResultTabs = {} as ActiveResultTabs
      selectedModels.forEach(modelId => {
        const createdModelId = createModelId(modelId)
        const content = streamingResults[createdModelId] || ''
        const hasError = finalModelErrors[createdModelId] === true || isErrorMessage(content)
        if (!hasError && hasContentOrImages(createdModelId)) {
          formattedTabs[createdModelId] = RESULT_TAB.FORMATTED
        }
      })
      setActiveResultTabs(prev => ({ ...prev, ...formattedTabs }))

      const allModelIds = [
        ...new Set([...Object.keys(streamingResults), ...Object.keys(streamingImages)]),
      ]
      const perModelUsage = streamingMetadata?.per_model_usage
      const turnMetrics = (modelId: string) => {
        const usage = lookupPerModelUsage(perModelUsage, modelId)
        return {
          cost_usd: usage?.cost_usd ?? null,
          latency_ms: latencyMsBetween(modelStartTimes[modelId], modelCompletionTimes[modelId]),
          usageOutputTokens: usage?.completion_tokens,
        }
      }
      setResponse({
        results: { ...streamingResults },
        metadata: {
          input_length: input.length,
          models_requested: selectedModels.length,
          models_successful: allModelIds.filter(
            modelId => !isErrorMessage(streamingResults[modelId]) && hasContentOrImages(modelId)
          ).length,
          models_failed: allModelIds.filter(
            modelId => isErrorMessage(streamingResults[modelId]) || !hasContentOrImages(modelId)
          ).length,
          timestamp: new Date().toISOString(),
          processing_time_ms: Date.now() - startTime,
          conversation_id: streamingMetadata?.conversation_id,
          per_model_usage: perModelUsage,
          verdict_token: streamingMetadata?.verdict_token,
          comparison_id: streamingMetadata?.comparison_id,
          verdict_category: streamingMetadata?.verdict_category,
        },
      })

      if (isAuthenticated && streamingMetadata?.conversation_id) {
        setCurrentVisibleComparisonId(String(streamingMetadata.conversation_id))
      }

      if (!isFollowUpMode) {
        setConversations(prevConversations => {
          const updated = prevConversations.map(conv => {
            let content = streamingResults[conv.modelId] || ''
            const images = streamingImages[conv.modelId] || []
            if (!content.trim() && images.length === 0) content = 'Error: No response received'
            const startT = modelStartTimes[conv.modelId]
            const completionTime = modelCompletionTimes[conv.modelId]
            return {
              ...conv,
              messages: conv.messages.map((msg, idx) => {
                if (idx === 0 && msg.type === 'user') {
                  return { ...msg, timestamp: startT || msg.timestamp }
                }
                if (idx === 1 && msg.type === 'assistant') {
                  const metrics = turnMetrics(conv.modelId)
                  return {
                    ...msg,
                    content,
                    images: images.length > 0 ? images : undefined,
                    timestamp: completionTime || msg.timestamp,
                    output_tokens:
                      metrics.usageOutputTokens ??
                      msg.output_tokens ??
                      estimateTokensSimple(content),
                    cost_usd: metrics.cost_usd,
                    latency_ms: metrics.latency_ms,
                    searchMetadata:
                      searchMetadataByModel[conv.modelId] || msg.searchMetadata || undefined,
                  }
                }
                return msg
              }),
            }
          })
          return updated
        })
      } else {
        setConversations(prevConversations => {
          const updated = prevConversations.map(conv => {
            const content = streamingResults[conv.modelId]
            const contentStr = content ?? ''
            const images = streamingImages[conv.modelId] || []
            const isFailed =
              content === undefined ||
              isErrorMessage(contentStr) ||
              (!contentStr.trim() && images.length === 0)
            if (isFailed) return conv

            const completionTime = modelCompletionTimes[conv.modelId]
            const outputTokens = estimateTokensSimple(contentStr)
            const hasNewUserMessage = conv.messages.some(
              (msg, idx) =>
                msg.type === 'user' && msg.content === input && idx >= conv.messages.length - 2
            )
            if (!hasNewUserMessage) {
              const startT = modelStartTimes[conv.modelId]
              const metrics = turnMetrics(conv.modelId)
              const assistantMessage = createStreamingMessage(
                'assistant',
                contentStr,
                completionTime || new Date().toISOString()
              )
              assistantMessage.output_tokens = metrics.usageOutputTokens ?? outputTokens
              assistantMessage.cost_usd = metrics.cost_usd
              assistantMessage.latency_ms = metrics.latency_ms
              if (images.length > 0) assistantMessage.images = images
              if (searchMetadataByModel[conv.modelId]) {
                assistantMessage.searchMetadata = searchMetadataByModel[conv.modelId]
              }
              return {
                ...conv,
                messages: [
                  ...conv.messages,
                  createStreamingMessage('user', input, startT || userTimestamp),
                  assistantMessage,
                ],
              }
            }
            return {
              ...conv,
              messages: conv.messages.map((msg, idx) => {
                if (idx === conv.messages.length - 1 && msg.type === 'assistant') {
                  const metrics = turnMetrics(conv.modelId)
                  return {
                    ...msg,
                    content: contentStr || msg.content,
                    images: images.length > 0 ? images : msg.images,
                    timestamp: completionTime || msg.timestamp,
                    output_tokens: metrics.usageOutputTokens ?? outputTokens,
                    cost_usd: metrics.cost_usd,
                    latency_ms: metrics.latency_ms,
                    searchMetadata:
                      searchMetadataByModel[conv.modelId] || msg.searchMetadata || undefined,
                  }
                }
                return msg
              }),
            }
          })
          return updated
        })
      }

      const saveToHistoryAfterStream = () => {
        if (!isAuthenticated && !isFollowUpMode) {
          setTimeout(() => {
            setConversations(currentConversations => {
              const conversationsWithMessages = currentConversations.filter(
                conv => selectedModels.includes(conv.modelId) && conv.messages.length > 0
              )
              const hasCompleteMessages = conversationsWithMessages.some(conv => {
                const assistantMessages = conv.messages.filter(msg => msg.type === 'assistant')
                return (
                  assistantMessages.length > 0 &&
                  assistantMessages.some(
                    msg => msg.content.trim().length > 0 || (msg.images?.length ?? 0) > 0
                  )
                )
              })
              if (hasCompleteMessages && conversationsWithMessages.length > 0) {
                const firstUserMessage = conversationsWithMessages
                  .flatMap(conv => conv.messages)
                  .filter(msg => msg.type === 'user')
                  .sort(
                    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                  )[0]
                if (firstUserMessage) {
                  const inputData = firstUserMessage.content
                  ;(async () => {
                    const fileContentsForSave = await collectFileContentsForStorage(
                      attachedFiles,
                      extractFileContentForStorage
                    )
                    const savedId = await saveConversationToLocalStorage(
                      inputData,
                      selectedModels,
                      conversationsWithMessages,
                      false,
                      fileContentsForSave,
                      'comparison',
                      undefined,
                      undefined,
                      textComposerSnapshot,
                      imageComposerSnapshot,
                      composerWebSearchSnapshot,
                      conversationWebSearchMode ?? webSearchMode
                    )
                    if (savedId) setCurrentVisibleComparisonId(savedId)
                  })()
                }
              }
              return currentConversations
            })
          }, 200)
        } else if (isAuthenticated && !isFollowUpMode) {
          setTimeout(async () => {
            const inputToMatch =
              lastSubmittedInputRef.current || getFirstUserMessage()?.content || input
            if (inputToMatch) await syncHistoryAfterComparison(inputToMatch, selectedModels)
          }, 500)
        } else if (!isAuthenticated && isFollowUpMode) {
          setTimeout(() => {
            setConversations(currentConversations => {
              const conversationsWithMessages = currentConversations.filter(
                conv => selectedModels.includes(conv.modelId) && conv.messages.length > 0
              )
              const hasCompleteMessages = conversationsWithMessages.some(conv => {
                const assistantMessages = conv.messages.filter(msg => msg.type === 'assistant')
                return (
                  assistantMessages.length > 0 &&
                  assistantMessages.some(
                    msg => msg.content.trim().length > 0 || (msg.images?.length ?? 0) > 0
                  )
                )
              })
              if (hasCompleteMessages && conversationsWithMessages.length > 0) {
                const firstUserMessage = conversationsWithMessages
                  .flatMap(conv => conv.messages)
                  .filter(msg => msg.type === 'user')
                  .sort(
                    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                  )[0]
                if (firstUserMessage) {
                  const inputData = firstUserMessage.content
                  ;(async () => {
                    const fileContentsForSave = await collectFileContentsForStorage(
                      attachedFiles,
                      extractFileContentForStorage
                    )
                    const savedId = await saveConversationToLocalStorage(
                      inputData,
                      selectedModels,
                      conversationsWithMessages,
                      true,
                      fileContentsForSave,
                      'comparison',
                      undefined,
                      undefined,
                      textComposerSnapshot,
                      imageComposerSnapshot,
                      composerWebSearchSnapshot,
                      conversationWebSearchMode ?? webSearchMode
                    )
                    if (savedId) setCurrentVisibleComparisonId(savedId)
                  })()
                }
              }
              return currentConversations
            })
          }, 200)
        } else if (isAuthenticated && isFollowUpMode) {
          setTimeout(async () => {
            const inputToMatch =
              lastSubmittedInputRef.current || getFirstUserMessage()?.content || input
            if (inputToMatch) await syncHistoryAfterComparison(inputToMatch, selectedModels)
          }, 500)
        }
      }
      saveToHistoryAfterStream()

      const filteredData = {
        results: streamingResults,
        metadata: streamingMetadata || {
          input_length: input.length,
          models_requested: selectedModels.length,
          models_successful: Object.keys(streamingResults).filter(
            modelId =>
              !isErrorMessage(streamingResults[modelId]) &&
              (streamingResults[modelId] || '').trim().length > 0
          ).length,
          models_failed: Object.keys(streamingResults).filter(
            modelId =>
              isErrorMessage(streamingResults[modelId]) ||
              (streamingResults[modelId] || '').trim().length === 0
          ).length,
          timestamp: new Date().toISOString(),
          processing_time_ms: Date.now() - startTime,
        },
      }

      setResponse(filteredData)

      const hadSuccessfulModel = selectedModels.some(modelId => {
        const createdModelId = createModelId(modelId)
        return hasContentOrImages(createdModelId)
      })

      // Stale banner: anonymous image-gate 402 can show if session refresh matching failed; clear once we have results.
      if (hadSuccessfulModel) {
        setError(prev => {
          if (typeof prev !== 'string') return prev
          const isAnonymousImageGate =
            prev.includes('Sign up for a free account') &&
            (prev.includes('use image generation') ||
              (prev.includes('to run') && prev.includes('image comparison')))
          return isAnonymousImageGate ? null : prev
        })
      }

      if (
        !suppressResultsAutoScroll &&
        !isFollowUpMode &&
        hadSuccessfulModel &&
        !userCancelledRef.current
      ) {
        const scrollResultsIntoView = (behavior: ScrollBehavior) => {
          document.querySelector('.results-section')?.scrollIntoView({
            behavior,
            block: 'start',
          })
        }

        // Align cards and then pin the results header near the top.
        setTimeout(() => {
          scrollConversationsToBottom()
        }, 300)

        requestAnimationFrame(() => {
          scrollResultsIntoView('instant')
          setTimeout(() => {
            scrollResultsIntoView('smooth')
          }, 120)
        })

        // Image cards can still shift layout after decode/load; add a few follow-up repins.
        const repinDelays = modelMode === 'image' ? [450, 1000, 1800, 3000] : [450, 1000]
        repinDelays.forEach(delay => {
          setTimeout(() => {
            if (!userCancelledRef.current) scrollResultsIntoView('instant')
          }, delay)
        })
      }

      if (filteredData.metadata.models_successful > 0) {
        setInput('')
      }

      if (filteredData.metadata.models_successful > 0) {
        if (isAuthenticated) {
          try {
            await refreshUser()
          } catch (error) {
            logger.error('Failed to refresh user data:', error)
          }
        }

        try {
          const cacheKey = browserFingerprint
            ? `GET:/rate-limit-status?fingerprint=${encodeURIComponent(browserFingerprint)}`
            : 'GET:/rate-limit-status'
          apiClient.deleteCache(cacheKey)

          const data = await getRateLimitStatus(browserFingerprint)
          const newCount = data.fingerprint_usage || data.daily_usage || 0
          setUsageCount(newCount)

          const today = new Date().toDateString()
          localStorage.setItem(
            'compareintel_usage',
            JSON.stringify({
              count: newCount,
              date: today,
            })
          )
        } catch (error) {
          if (!isCancellationError(error)) {
            logger.error('Failed to sync usage count after comparison:', error)
          }
        }
      } else {
        setError(
          'All models failed to respond. This comparison did not use credits. Please try again in a moment.'
        )
        setTimeout(() => {
          setError(null)
        }, 8000)
      }
    },
    [
      selectedModels,
      input,
      isFollowUpMode,
      isAuthenticated,
      attachedFiles,
      browserFingerprint,
      lastSubmittedInputRef,
      userCancelledRef,
      modelMode,
      temperature,
      topP,
      maxTokens,
      reasoningEffort,
      aspectRatio,
      imageSize,
      conversationWebSearchEnabled,
      webSearchEnabled,
      webSearchMode,
      conversationWebSearchMode,
      setError,
      setModelErrors,
      setActiveResultTabs,
      setResponse,
      setConversations,
      setInput,
      setCurrentVisibleComparisonId,
      setUsageCount,
      extractFileContentForStorage,
      saveConversationToLocalStorage,
      syncHistoryAfterComparison,
      getFirstUserMessage,
      scrollConversationsToBottom,
      refreshUser,
      suppressResultsAutoScroll,
    ]
  )

  return { applyStreamCompletion }
}
