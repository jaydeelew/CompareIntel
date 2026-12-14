import React, { useEffect, useState } from 'react'

import {
  fetchLinkPreview,
  linkPreviewImageSrc,
  type LinkPreviewData,
} from '../../services/linkPreviewService'

import './InlineLinkPreview.css'

const TITLE_MINOR_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'for',
  'from',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'via',
  'vs',
  'with',
])

const QUERY_TITLE_KEYS = ['q', 'k', 'query', 'search', 'keyword', 'keywords', 'term', 'text']

const GENERIC_PATH_SEGMENTS = new Set([
  'search',
  'searchresult',
  's',
  'b',
  'p',
  'dp',
  'index.html',
  'index.htm',
  'index.php',
])

/** Favicons and other site-chrome files are not product photos. */
const SITE_ICON_RE = /favicon|apple-touch-icon|opengraph-icon|\/s2\/favicons|\.ico(?:$|[?#])/i

const LOGO_FILE_RE = /(?:^|[/?#._-])(?:logo|sprite|badge)(?:[/?#._-]|$)/i

function siteLabel(data: LinkPreviewData, url: string): string {
  if (data.site_name?.trim()) return data.site_name.trim()
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function priceLine(data: LinkPreviewData): string | null {
  if (!data.price?.trim()) return null
  const currency = data.currency?.trim()
  const amount = data.price.trim()
  return currency ? `${currency} ${amount}` : amount
}

function faviconForUrl(pageUrl: string): string {
  try {
    const host = new URL(pageUrl).hostname
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`
  } catch {
    return ''
  }
}

function siteInitial(label: string): string {
  const letter = label.trim().charAt(0).toUpperCase()
  return /[A-Z0-9]/.test(letter) ? letter : '•'
}

function titleCaseWords(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  return words
    .map((word, index) => {
      if (/\d/.test(word)) {
        return word.replace(/[a-z]+/gi, part => part.toUpperCase())
      }
      if (/[A-Z]/.test(word) && /[a-z]/.test(word)) return word
      if (word.length <= 3 && word === word.toUpperCase() && /[A-Z]/.test(word)) return word
      const lower = word.toLowerCase()
      const edge = index === 0 || index === words.length - 1
      if (!edge && TITLE_MINOR_WORDS.has(lower)) return lower
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

/** Title for a link whose preview request never returned a page title. */
function titleFromPageUrl(url: string): string {
  try {
    const parsed = new URL(url)
    const site = parsed.hostname.replace(/^www\./, '')
    for (const key of QUERY_TITLE_KEYS) {
      const value = parsed.searchParams.get(key)?.trim()
      if (value) return titleCaseWords(value)
    }
    const segments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .map(part => {
        try {
          return decodeURIComponent(part)
        } catch {
          return part
        }
      })
    while (
      segments.length > 0 &&
      GENERIC_PATH_SEGMENTS.has(segments[segments.length - 1].toLowerCase())
    ) {
      segments.pop()
    }
    const last = segments[segments.length - 1]
    if (last) {
      const cleaned = last
        .replace(/\.(html?|php|aspx)$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim()
      if (cleaned && !/^[a-f0-9]{8,}$/i.test(cleaned)) return titleCaseWords(cleaned)
    }
    return site || url
  } catch {
    return url
  }
}

/**
 * A real product photo fills a visual card. That includes a Brave Search
 * thumbnail the preview marked as a product, even when its URL contains "icon".
 * Logo-only Open Graph images, site icons, and favicon fallbacks do not.
 */
function isRealProductPhoto(
  imageUrl: string,
  imageKind?: LinkPreviewData['image_kind'] | null
): boolean {
  const url = imageUrl.trim()
  if (!url) return false
  if (imageKind === 'logo' || imageKind === 'fallback') return false
  if (SITE_ICON_RE.test(url)) return false
  if (imageKind === 'product') return true
  return !LOGO_FILE_RE.test(url)
}

function fallbackFromUrl(url: string): LinkPreviewData {
  let site = url
  try {
    site = new URL(url).hostname.replace(/^www\./, '')
  } catch {
    site = url
  }
  return {
    title: titleFromPageUrl(url),
    site_name: site,
    image: null,
    image_kind: 'fallback',
    description: null,
    price: null,
    currency: null,
    fetched_at: '',
    url,
  }
}

export interface InlineLinkPreviewProps {
  url: string
  defer?: boolean
}

/**
 * Inline preview after a link’s block.
 * A real product photo becomes a visual card once the proxied image loads.
 * Favicon, logo-only, and unread pages render as a compact pill. A photo that
 * fails to load tries image_fallback (the resized Brave thumbnail) and
 * otherwise drops to that same pill instead of a broken thumbnail.
 */
export const InlineLinkPreview: React.FC<InlineLinkPreviewProps> = ({ url, defer = false }) => {
  const [meta, setMeta] = useState<LinkPreviewData | null>(null)
  const [imageReady, setImageReady] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const [faviconFailed, setFaviconFailed] = useState(false)
  const [usingImageFallback, setUsingImageFallback] = useState(false)

  useEffect(() => {
    if (defer) {
      setMeta(null)
      setImageReady(false)
      setImageFailed(false)
      setFaviconFailed(false)
      setUsingImageFallback(false)
      return undefined
    }
    let cancelled = false
    setMeta(null)
    setImageReady(false)
    setImageFailed(false)
    setFaviconFailed(false)
    setUsingImageFallback(false)

    void (async () => {
      try {
        const data = await fetchLinkPreview(url)
        if (cancelled) return
        const title = data.title?.trim()
        const titleIsUrl = !title || /^https?:\/\//i.test(title)
        if (data.error && titleIsUrl) {
          setMeta({ ...fallbackFromUrl(url), image: data.image?.trim() ? data.image : null })
          return
        }
        setMeta(data)
      } catch {
        if (!cancelled) setMeta(fallbackFromUrl(url))
      }
    })()

    return () => {
      cancelled = true
    }
  }, [url, defer])

  if (defer || !meta) {
    return null
  }

  const title = meta.title?.trim() || siteLabel(meta, url)
  const site = siteLabel(meta, url)
  const primaryImage = meta.image?.trim() || ''
  const fallbackImage = meta.image_fallback?.trim() || ''
  const canUseFallback =
    Boolean(fallbackImage) &&
    fallbackImage !== primaryImage &&
    isRealProductPhoto(fallbackImage, 'product')
  const imageUrl = usingImageFallback && canUseFallback ? fallbackImage : primaryImage
  const realPhoto = isRealProductPhoto(imageUrl, meta.image_kind) && !imageFailed
  const imageSrc = realPhoto ? linkPreviewImageSrc(imageUrl) : ''

  const handleImageError = () => {
    if (!usingImageFallback && canUseFallback) {
      setUsingImageFallback(true)
      setImageReady(false)
      return
    }
    setImageFailed(true)
  }

  if (realPhoto && !imageReady) {
    return (
      <img
        className="link-preview-preload"
        src={imageSrc}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setImageReady(true)}
        onError={handleImageError}
      />
    )
  }

  if (realPhoto) {
    const price = priceLine(meta)
    const favicon = faviconForUrl(url)
    return (
      <a
        className="link-preview-card link-preview-card--inline is-visible"
        href={url}
        target="_blank"
        rel="noopener noreferrer nofollow"
        data-testid="link-preview-card-inline"
        data-image-kind={meta.image_kind ?? 'product'}
        data-image-frame="product"
      >
        <div className="link-preview-card__image-wrap">
          <img
            className="link-preview-card__image"
            src={imageSrc}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            decoding="async"
            onError={handleImageError}
          />
        </div>
        <div className="link-preview-card__body">
          <span className="link-preview-card__title">{title}</span>
          <span className="link-preview-card__site-row">
            {favicon ? (
              <img
                className="link-preview-card__favicon"
                src={favicon}
                alt=""
                width={14}
                height={14}
                loading="lazy"
                decoding="async"
                onError={e => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            ) : null}
            <span className="link-preview-card__site">{site}</span>
          </span>
          {price && (
            <span className="link-preview-card__price">
              {price}
              {meta.fetched_at ? (
                <span className="link-preview-card__price-note"> · as of preview</span>
              ) : null}
            </span>
          )}
        </div>
      </a>
    )
  }

  const favicon = faviconForUrl(url)
  const showFavicon = Boolean(favicon) && !faviconFailed
  const showHost = site.trim().toLowerCase() !== title.trim().toLowerCase()

  return (
    <a
      className="link-preview-pill"
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      data-testid="link-preview-pill"
      data-image-kind={meta.image_kind ?? 'fallback'}
      data-image-frame="pill"
    >
      {showFavicon ? (
        <img
          className="link-preview-pill__favicon"
          src={favicon}
          alt=""
          width={16}
          height={16}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
        />
      ) : (
        <span
          className="link-preview-pill__monogram"
          data-testid="link-preview-monogram"
          aria-hidden="true"
        >
          {siteInitial(site)}
        </span>
      )}
      <span className="link-preview-pill__title">{title}</span>
      {showHost ? <span className="link-preview-pill__host">{site}</span> : null}
    </a>
  )
}

InlineLinkPreview.displayName = 'InlineLinkPreview'
