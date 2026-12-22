import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { RESULT_TAB, type ResultTab } from '../../types'
import { formatTime, getSafeId } from '../../utils'
import {
  COPY_RESPONSE_FORMATTED_HINT,
  COPY_RESPONSE_RAW_HINT,
  COPY_USER_PROMPT_HINT,
  COPY_USER_PROMPT_HINT_TITLE,
} from '../comparison/messageCopyActionHints'
import { ResultCardHeaderButton } from '../comparison/ResultCardHeaderButton'

import { getLoadedLatexRenderer, loadLatexRenderer } from './latexRendererCache'

interface LazyLatexRendererProps {
  children: string
  className?: string
  modelId?: string
  streaming?: boolean
  citationSources?: import('../../types/webSearch').SearchSource[]
}

type LatexRendererComponent = React.ComponentType<LazyLatexRendererProps>

// The renderer (and KaTeX) sits past the app-main gzip budget, so it stays a
// separate chunk. Start that fetch as soon as this module evaluates — waiting
// for an idle callback left the formatted tab painting the raw reply (LaTeX
// delimiters and **bold**) after the stream had already finished.
// Skip the preload under Vitest — an async import after env teardown fails the suite.
if (typeof window !== 'undefined' && !import.meta.env.VITEST) {
  void loadLatexRenderer().catch(() => {
    // The bubble effect retries. Swallow this so a 404 does not reject the page.
  })
}

const BRAND_LOGO_SRC = '/brand/logo.svg'

function BreathingBrandLogo() {
  return (
    <img
      src={BRAND_LOGO_SRC}
      alt=""
      className="result-generated-image-logo-breathing"
      width={96}
      height={96}
      loading="eager"
      decoding="async"
    />
  )
}

/** Shown while the model runs but no image URL exists yet (SSE has not emitted image). */
function AwaitingImageUrlSlot() {
  return (
    <div className="result-generated-image-frame" aria-busy="true" aria-label="Generating image">
      <div className="result-generated-image-placeholder" aria-hidden="true">
        <BreathingBrandLogo />
      </div>
    </div>
  )
}

type GeneratedImageSlotProps = {
  url: string
  index: number
  onImageError: (index: number) => void
}

/** Loading state: breathing logo until the generated image has loaded. */
function GeneratedImageSlot({ url, index, onImageError }: GeneratedImageSlotProps) {
  const [loaded, setLoaded] = useState(false)
  const imgRef = useRef<HTMLImageElement>(null)

  // After `url` changes, sync overlay visibility with the real <img> element. Cached / decoded
  // images often skip `load` after remount (Strict Mode, or swapping awaiting slot → URL).
  // Must run in layout (not useEffect) so we reset before paint and avoid stale `loaded: true`.
  useLayoutEffect(() => {
    const el = imgRef.current
    if (!el) return
    if (el.complete && el.naturalHeight > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [url])

  const handleLoad = () => setLoaded(true)

  return (
    <div
      className={`result-generated-image-frame${loaded ? ' is-loaded' : ''}`}
      aria-busy={!loaded}
      aria-label={loaded ? undefined : 'Loading generated image'}
    >
      <img
        ref={imgRef}
        src={url}
        alt={`Generated image ${index + 1}`}
        className={`result-generated-image${loaded ? ' is-loaded' : ''}`}
        decoding="async"
        onLoad={handleLoad}
        onError={() => onImageError(index)}
      />
      {!loaded && (
        <div className="result-generated-image-placeholder" aria-hidden="true">
          <BreathingBrandLogo />
        </div>
      )}
    </div>
  )
}

export interface MessageBubbleProps {
  id: string
  type: 'user' | 'assistant'
  content: string
  /** Generated image URLs (for image-generation model responses) */
  images?: string[]
  timestamp: string | Date
  activeTab?: ResultTab
  className?: string
  modelId?: string
  /** Display name for assistant messages (e.g. model name). Falls back to "AI" if not provided. */
  modelName?: string
  /** Callback when copy button is clicked - receives message content */
  onCopyMessage?: (content: string) => void
  /** When true, copy button is visible but disabled */
  copyButtonDisabled?: boolean
  /**
   * Image-generation models: show breathing logo while the stream has not yet produced an image URL.
   * (Once URLs exist, {@link GeneratedImageSlot} covers decode/network loading.)
   */
  pendingGeneratedImage?: boolean
  /** Web-search inline link preview cards (formatted tab, assistant only). */
  linkPreviewsEnabled?: boolean
  deferLinkPreviews?: boolean
  /** Latest assistant reply is still receiving tokens. */
  streaming?: boolean
  citationSources?: import('../../types/webSearch').SearchSource[]
}

// Displays a single message in a conversation with formatted/raw rendering
export const MessageBubble: React.FC<MessageBubbleProps> = ({
  id,
  type,
  content,
  images,
  timestamp,
  activeTab = RESULT_TAB.FORMATTED,
  className = '',
  modelId,
  modelName,
  onCopyMessage,
  copyButtonDisabled = false,
  pendingGeneratedImage = false,
  linkPreviewsEnabled = false,
  deferLinkPreviews = false,
  streaming = false,
  citationSources,
}) => {
  const [failedImageIndices, setFailedImageIndices] = useState<Set<number>>(new Set())
  const [LatexView, setLatexView] = useState<LatexRendererComponent | null>(() =>
    getLoadedLatexRenderer()
  )
  const [FormattedWithPreviews, setFormattedWithPreviews] = useState<React.ComponentType<
    import('../comparison/FormattedAnswerWithInlinePreviews').FormattedAnswerWithInlinePreviewsProps
  > | null>(null)

  useEffect(() => {
    if (LatexView) return
    let cancelled = false
    let retry: ReturnType<typeof setTimeout> | undefined
    let delay = 300
    const run = () => {
      void loadLatexRenderer()
        .then(Renderer => {
          if (!cancelled) setLatexView(() => Renderer)
        })
        .catch(() => {
          if (cancelled) return
          retry = setTimeout(run, delay)
          delay = Math.min(delay * 2, 4000)
        })
    }
    run()
    return () => {
      cancelled = true
      if (retry) clearTimeout(retry)
    }
  }, [LatexView])

  useEffect(() => {
    if (!linkPreviewsEnabled || type !== 'assistant') return
    let cancelled = false
    void import('../comparison/FormattedAnswerWithInlinePreviews').then(mod => {
      if (!cancelled) setFormattedWithPreviews(() => mod.FormattedAnswerWithInlinePreviews)
    })
    return () => {
      cancelled = true
    }
  }, [linkPreviewsEnabled, type])

  const handleImageError = (index: number) => {
    setFailedImageIndices(prev => new Set(prev).add(index))
  }

  // Safely format timestamp - handle undefined, null, or invalid dates
  const getFormattedTime = () => {
    if (!timestamp) return ''
    try {
      const dateString = typeof timestamp === 'string' ? timestamp : timestamp.toISOString()
      return formatTime(dateString)
    } catch {
      return ''
    }
  }

  // Ensure content is always a string and trim leading/trailing whitespace
  // This prevents horizontal scrollbars caused by leading spaces
  let safeContent = (content || '').trim()

  // When we have structured images (from image-generation models), strip embedded image syntax
  // from content to avoid duplicate display - Gemini etc. often embed the same image in both
  // the images array and as ![alt](url) or <img src="..."> in the text
  if (images && images.length > 0 && safeContent) {
    safeContent = safeContent
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
      .replace(/<img[^>]+src=["'][^"']+["'][^>]*\/?>/gi, '')
      .trim()
  }

  // Deduplicate images - Gemini etc. may return the same image multiple times with
  // identical or differently-encoded URLs (base64 padding, percent-encoding)
  const displayImages = React.useMemo(() => {
    if (!images || images.length === 0) return []
    const seen = new Set<string>()
    return images.filter(url => {
      let key = url
      if (url.startsWith('data:') && url.includes('base64,')) {
        try {
          const parts = url.split('base64,', 2)
          if (parts.length === 2) {
            key = `data:base64:${decodeURIComponent(parts[1]).replace(/=+$/, '')}`
          }
        } catch {
          key = url
        }
      }
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [images])

  // Generate the message content ID that matches what useScreenshotCopy expects
  const safeModelId = modelId ? getSafeId(modelId) : 'unknown'
  const safeMessageId = getSafeId(id)
  const messageContentId = `message-content-${safeModelId}-${safeMessageId}`

  return (
    <div key={id} className={`conversation-message ${type || 'assistant'} ${className}`.trim()}>
      <div className="message-header">
        <span
          className="message-type"
          style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
        >
          {type === 'user' ? (
            <>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M20 21a8 8 0 1 0-16 0" />
              </svg>
              <span>You</span>
            </>
          ) : (
            <>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="4" y="4" width="16" height="16" rx="2" />
                <rect x="9" y="9" width="6" height="6" />
                <line x1="9" y1="2" x2="9" y2="4" />
                <line x1="15" y1="2" x2="15" y2="4" />
                <line x1="9" y1="20" x2="9" y2="22" />
                <line x1="15" y1="20" x2="15" y2="22" />
                <line x1="20" y1="9" x2="22" y2="9" />
                <line x1="20" y1="15" x2="22" y2="15" />
                <line x1="2" y1="9" x2="4" y2="9" />
                <line x1="2" y1="15" x2="4" y2="15" />
              </svg>
              <span>{modelName || 'AI'}</span>
            </>
          )}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className="message-time">{getFormattedTime()}</span>
          {onCopyMessage && (
            <ResultCardHeaderButton
              hint={
                type === 'user'
                  ? COPY_USER_PROMPT_HINT
                  : activeTab === RESULT_TAB.FORMATTED
                    ? COPY_RESPONSE_FORMATTED_HINT
                    : COPY_RESPONSE_RAW_HINT
              }
              ariaLabel={
                type === 'user'
                  ? COPY_USER_PROMPT_HINT_TITLE
                  : activeTab === RESULT_TAB.FORMATTED
                    ? 'Copy formatted message'
                    : 'Copy raw message'
              }
              className="copy-message-btn"
              disabled={copyButtonDisabled}
              tooltipId={`${
                type === 'user'
                  ? COPY_USER_PROMPT_HINT.tooltipId
                  : COPY_RESPONSE_FORMATTED_HINT.tooltipId
              }-${safeModelId}-${safeMessageId}`}
              onAction={() => onCopyMessage(safeContent)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            </ResultCardHeaderButton>
          )}
        </div>
      </div>
      <div className="message-content" id={messageContentId}>
        {pendingGeneratedImage && displayImages.length === 0 && (
          <div className="result-output result-images">
            <AwaitingImageUrlSlot />
          </div>
        )}
        {displayImages.length > 0 && (
          /* Image generation response - render images */
          <div className="result-output result-images">
            {displayImages.map((url, i) =>
              failedImageIndices.has(i) ? (
                <div
                  key={i}
                  className="result-generated-image result-image-fallback"
                  role="img"
                  aria-label="Image no longer available"
                >
                  Image no longer available
                </div>
              ) : (
                <GeneratedImageSlot key={i} url={url} index={i} onImageError={handleImageError} />
              )
            )}
          </div>
        )}
        {safeContent &&
          (activeTab === RESULT_TAB.FORMATTED ? (
            linkPreviewsEnabled && type === 'assistant' && FormattedWithPreviews ? (
              <FormattedWithPreviews
                content={safeContent}
                modelId={modelId}
                enabled={linkPreviewsEnabled}
                defer={deferLinkPreviews}
                streaming={streaming}
                citationSources={citationSources}
              />
            ) : LatexView ? (
              <LatexView
                className="result-output"
                modelId={modelId}
                streaming={streaming}
                citationSources={citationSources}
              >
                {safeContent}
              </LatexView>
            ) : (
              <div className="result-output" aria-busy="true" data-renderer-pending="true" />
            )
          ) : (
            /* Raw text for immediate streaming display */
            <pre className="result-output raw-output">{safeContent}</pre>
          ))}
      </div>
    </div>
  )
}

MessageBubble.displayName = 'MessageBubble'
