import React, { useEffect, useState } from 'react'

import {
  fetchLinkPreview,
  linkPreviewImageSrc,
  type LinkPreviewData,
} from '../../services/linkPreviewService'

import './InlineLinkPreview.css'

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

type PreviewImageFrame = 'product' | 'logo' | 'icon'

const SITE_ICON_RE = /favicon|apple-touch-icon|opengraph-icon|\/s2\/favicons|\.ico(?:$|[?#])/i

/**
 * Classified product photos, including Brave Search thumbnails, fill the tile
 * even when the URL happens to contain "icon".
 * Wide brand logos stay contained.
 * Favicons and other site-icon fallbacks stay a small centered mark.
 */
function previewImageFrame(
  imageUrl: string,
  title: string,
  imageKind?: LinkPreviewData['image_kind']
): PreviewImageFrame {
  if (imageKind === 'product') return 'product'
  const hay = `${imageUrl} ${title}`
  if (imageKind === 'fallback' || SITE_ICON_RE.test(hay)) return 'icon'
  if (imageKind === 'logo' || /logo|icon|sprite|badge/i.test(hay)) return 'logo'
  return 'product'
}

function thumbnailClassName(frame: PreviewImageFrame): string {
  if (frame === 'icon') return 'link-preview-card__image link-preview-card__image--icon'
  if (frame === 'logo') return 'link-preview-card__image link-preview-card__image--contain'
  return 'link-preview-card__image'
}

function siteInitial(label: string): string {
  const letter = label.trim().charAt(0).toUpperCase()
  return /[A-Z0-9]/.test(letter) ? letter : '•'
}

function fallbackFromUrl(url: string): LinkPreviewData {
  let site = url
  try {
    site = new URL(url).hostname.replace(/^www\./, '')
  } catch {
    site = url
  }
  return {
    title: site,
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
 * Inline rich card after a link’s block.
 * A product photo fades in after the proxied image loads. Wide logos stay contained.
 * Unreadable pages still get a clickable card (a small site icon, or a site initial
 * if that image fails).
 */
export const InlineLinkPreview: React.FC<InlineLinkPreviewProps> = ({ url, defer = false }) => {
  const [meta, setMeta] = useState<LinkPreviewData | null>(null)
  const [imageReady, setImageReady] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)

  useEffect(() => {
    if (defer) {
      setMeta(null)
      setImageReady(false)
      setImageFailed(false)
      return undefined
    }
    let cancelled = false
    setMeta(null)
    setImageReady(false)
    setImageFailed(false)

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
  const imageUrl = meta.image?.trim() || ''
  const showPhoto = Boolean(imageUrl) && !imageFailed
  const imageSrc = showPhoto ? linkPreviewImageSrc(imageUrl) : ''

  if (showPhoto && !imageReady) {
    return (
      <img
        className="link-preview-preload"
        src={imageSrc}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setImageReady(true)}
        onError={() => setImageFailed(true)}
      />
    )
  }

  const price = priceLine(meta)
  const favicon = faviconForUrl(url)
  const frame = previewImageFrame(imageUrl, title, meta.image_kind)

  return (
    <a
      className="link-preview-card link-preview-card--inline is-visible"
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      data-testid="link-preview-card-inline"
      data-image-kind={showPhoto ? (meta.image_kind ?? 'product') : 'fallback'}
      data-image-frame={showPhoto ? frame : 'fallback'}
    >
      <div
        className={`link-preview-card__image-wrap${
          showPhoto && frame === 'icon' ? ' link-preview-card__image-wrap--icon' : ''
        }`}
      >
        {showPhoto ? (
          <img
            className={thumbnailClassName(frame)}
            src={imageSrc}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            decoding="async"
          />
        ) : (
          <span
            className="link-preview-card__monogram"
            data-testid="link-preview-monogram"
            aria-hidden="true"
          >
            {siteInitial(site)}
          </span>
        )}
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

InlineLinkPreview.displayName = 'InlineLinkPreview'
