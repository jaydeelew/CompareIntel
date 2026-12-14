/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { InlineLinkPreview } from '../InlineLinkPreview'

vi.mock('../../../services/linkPreviewService', () => ({
  fetchLinkPreview: vi.fn(async (url: string) => {
    if (url.includes('throws')) {
      throw new Error('network')
    }
    const noImage = url.includes('no-image')
    const braveIcon = url.includes('brave-icon')
    const faviconFallback = url.includes('favicon-fallback')
    const siteIcon = url.includes('site-icon')
    const logoPage = url.includes('logo-page')
    const sharpFallback = url.includes('sharp-fallback')
    let image = 'https://cdn.example/img.jpg'
    if (noImage) image = ''
    if (braveIcon) image = 'https://imgs.search.brave.com/abc/icon-photo.jpg'
    if (faviconFallback) {
      image = 'https://www.google.com/s2/favicons?domain=globalindustrial.com&sz=128'
    }
    if (siteIcon) image = 'https://www.uline.com/Uline_favicon_325x325.jpg'
    if (logoPage) image = 'https://cdn.example/mcmlogo_1200x630.png'
    if (sharpFallback) image = 'https://cdn.retail.example/products/ladder.jpg'
    const imageKind = faviconFallback
      ? 'fallback'
      : siteIcon || logoPage
        ? 'logo'
        : noImage
          ? 'fallback'
          : 'product'
    const title = url.includes('slug-title') ? 'Standard Duty Workbenches' : 'Mock Product'
    return {
      title,
      site_name: 'example.com',
      image: image || null,
      image_fallback: sharpFallback
        ? 'https://imgs.search.brave.com/abc/rs:fit:200:200:1/g:ce/ladder.jpg'
        : null,
      image_kind: imageKind,
      description: null,
      price: '9.99',
      currency: 'USD',
      fetched_at: '2026-01-01T00:00:00Z',
      url,
      error: undefined,
    }
  }),
  linkPreviewImageSrc: (u: string) => `/api/link-preview/image?url=${encodeURIComponent(u)}`,
}))

async function loadProductPhoto(): Promise<void> {
  await waitFor(() => {
    expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
  })
  fireEvent.load(document.querySelector('.link-preview-preload') as HTMLImageElement)
}

describe('InlineLinkPreview', () => {
  it('shows a full visual card only after a real product photo loads', async () => {
    render(<InlineLinkPreview url="https://shop.example/product/42" />)

    await loadProductPhoto()

    const card = await screen.findByTestId('link-preview-card-inline')
    expect(card).toHaveAttribute('href', 'https://shop.example/product/42')
    expect(card).toHaveAttribute('target', '_blank')
    expect(card).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    expect(card).toHaveAttribute('data-image-kind', 'product')
    expect(card).toHaveAttribute('data-image-frame', 'product')
    expect(screen.getByText('Mock Product')).toBeInTheDocument()
    expect(screen.getByText(/USD 9\.99/)).toBeInTheDocument()
    const photo = document.querySelector('.link-preview-card__image')
    expect(photo).toBeInTheDocument()
    expect(photo).not.toHaveClass('link-preview-card__image--icon')
    expect(photo).not.toHaveClass('link-preview-card__image--contain')
    expect(document.querySelector('.link-preview-card__image-wrap')).toBeInTheDocument()
    expect(screen.queryByTestId('link-preview-pill')).not.toBeInTheDocument()
  })

  it('renders a no-image link as a compact pill, not a thumbnail card', async () => {
    render(<InlineLinkPreview url="https://no-image.example/x" />)
    const pill = await screen.findByTestId('link-preview-pill')
    expect(pill).toHaveAttribute('href', 'https://no-image.example/x')
    expect(pill).toHaveAttribute('target', '_blank')
    expect(pill).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    expect(pill).toHaveAttribute('data-image-kind', 'fallback')
    expect(pill).toHaveAttribute('data-image-frame', 'pill')
    expect(screen.queryByTestId('link-preview-card-inline')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-card__image-wrap')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-preload')).not.toBeInTheDocument()
    const favicon = document.querySelector('.link-preview-pill__favicon') as HTMLImageElement
    expect(favicon).toBeInTheDocument()
    expect(favicon).toHaveAttribute('width', '16')
    expect(favicon).toHaveAttribute('height', '16')
    expect(favicon.src).toContain('sz=32')
    expect(favicon.src).toContain('no-image.example')
    expect(screen.getByText('Mock Product')).toBeInTheDocument()
    expect(screen.getByText('example.com')).toBeInTheDocument()
    expect(screen.queryByText(/USD 9\.99/)).not.toBeInTheDocument()
    const style = window.getComputedStyle(favicon)
    expect(style.width).toBe('16px')
    expect(style.height).toBe('16px')
  })

  it('renders favicon, site-icon, and logo-only previews as pills', async () => {
    const { unmount } = render(
      <InlineLinkPreview url="https://favicon-fallback.example/p/standard-duty" />
    )
    const faviconPill = await screen.findByTestId('link-preview-pill')
    expect(faviconPill).toHaveAttribute('data-image-kind', 'fallback')
    expect(document.querySelector('.link-preview-card__image')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-card__image-wrap')).not.toBeInTheDocument()
    unmount()

    const siteIcon = render(<InlineLinkPreview url="https://site-icon.example/home" />)
    const sitePill = await screen.findByTestId('link-preview-pill')
    expect(sitePill).toHaveAttribute('data-image-kind', 'logo')
    expect(sitePill).toHaveAttribute('data-image-frame', 'pill')
    expect(screen.queryByTestId('link-preview-card-inline')).not.toBeInTheDocument()
    siteIcon.unmount()

    render(<InlineLinkPreview url="https://logo-page.example/home" />)
    const logoPill = await screen.findByTestId('link-preview-pill')
    expect(logoPill).toHaveAttribute('href', 'https://logo-page.example/home')
    expect(logoPill).toHaveAttribute('data-image-kind', 'logo')
    expect(document.querySelector('.link-preview-card__image--contain')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-preload')).not.toBeInTheDocument()
  })

  it('uses the page title on a photo-less pill', async () => {
    render(<InlineLinkPreview url="https://no-image.example/slug-title" />)
    const pill = await screen.findByTestId('link-preview-pill')
    expect(pill.querySelector('.link-preview-pill__title')).toHaveTextContent(
      'Standard Duty Workbenches'
    )
    expect(pill.querySelector('.link-preview-pill__host')).toHaveTextContent('example.com')
  })

  it('title-cases the URL slug when preview metadata fails', async () => {
    render(<InlineLinkPreview url="https://throws.example/workbenches-with-casters" />)
    const pill = await screen.findByTestId('link-preview-pill')
    expect(pill).toHaveAttribute('href', 'https://throws.example/workbenches-with-casters')
    expect(pill.querySelector('.link-preview-pill__title')).toHaveTextContent(
      'Workbenches with Casters'
    )
    expect(pill.querySelector('.link-preview-pill__host')).toHaveTextContent('throws.example')
    expect(screen.queryByTestId('link-preview-card-inline')).not.toBeInTheDocument()
  })

  it('degrades a product photo to a compact pill when the image fails to load', async () => {
    render(<InlineLinkPreview url="https://shop.example/product/42" />)
    await loadProductPhoto()
    const photo = await screen.findByTestId('link-preview-card-inline')
    fireEvent.error(photo.querySelector('.link-preview-card__image') as HTMLImageElement)

    const pill = await screen.findByTestId('link-preview-pill')
    expect(pill).toHaveAttribute('href', 'https://shop.example/product/42')
    expect(pill).toHaveAttribute('target', '_blank')
    expect(screen.queryByTestId('link-preview-card-inline')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-card__image-wrap')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-pill__favicon')).toBeInTheDocument()
  })

  it('degrades to a pill when the photo never finishes loading', async () => {
    render(<InlineLinkPreview url="https://shop.example/product/42" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    fireEvent.error(document.querySelector('.link-preview-preload') as HTMLImageElement)
    const pill = await screen.findByTestId('link-preview-pill')
    expect(pill).toHaveAttribute('href', 'https://shop.example/product/42')
    expect(screen.queryByTestId('link-preview-card-inline')).not.toBeInTheDocument()
  })

  it('uses the resized Brave thumbnail when the full-size source fails to load', async () => {
    render(<InlineLinkPreview url="https://shop.example/sharp-fallback" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    const preload = document.querySelector('.link-preview-preload') as HTMLImageElement
    expect(preload.getAttribute('src')).toContain('cdn.retail.example')
    expect(preload.getAttribute('src')).not.toContain('imgs.search.brave.com')
    fireEvent.error(preload)

    await waitFor(() => {
      const next = document.querySelector('.link-preview-preload') as HTMLImageElement
      expect(next?.getAttribute('src')).toContain('imgs.search.brave.com')
    })
    fireEvent.load(document.querySelector('.link-preview-preload') as HTMLImageElement)

    const photo = document.querySelector('.link-preview-card__image') as HTMLImageElement
    expect(photo.getAttribute('src')).toContain('imgs.search.brave.com')
    expect(screen.queryByTestId('link-preview-pill')).not.toBeInTheDocument()
  })

  it('drops to a pill when the full-size source and the resized thumbnail both fail', async () => {
    render(<InlineLinkPreview url="https://shop.example/sharp-fallback" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    fireEvent.error(document.querySelector('.link-preview-preload') as HTMLImageElement)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')?.getAttribute('src')).toContain(
        'imgs.search.brave.com'
      )
    })
    fireEvent.error(document.querySelector('.link-preview-preload') as HTMLImageElement)
    const pill = await screen.findByTestId('link-preview-pill')
    expect(pill).toHaveAttribute('href', 'https://shop.example/sharp-fallback')
    expect(screen.queryByTestId('link-preview-card-inline')).not.toBeInTheDocument()
  })

  it('renders a Brave product thumbnail as a full visual card', async () => {
    render(<InlineLinkPreview url="https://shop.example/brave-icon-product" />)
    await loadProductPhoto()
    const card = await screen.findByTestId('link-preview-card-inline')
    expect(card).toHaveAttribute('data-image-kind', 'product')
    expect(card).toHaveAttribute('data-image-frame', 'product')
    expect(screen.queryByTestId('link-preview-pill')).not.toBeInTheDocument()
    const photo = document.querySelector('.link-preview-card__image') as HTMLImageElement
    expect(photo).toBeInTheDocument()
    expect(photo).not.toHaveClass('link-preview-card__image--icon')
    expect(photo).not.toHaveClass('link-preview-card__image--contain')
    expect(photo.getAttribute('src')).toContain('imgs.search.brave.com')
  })

  it('replaces a failed pill favicon with a small monogram', async () => {
    render(<InlineLinkPreview url="https://no-image.example/x" />)
    await screen.findByTestId('link-preview-pill')
    const favicon = document.querySelector('.link-preview-pill__favicon') as HTMLImageElement
    expect(favicon).toBeTruthy()
    fireEvent.error(favicon)
    const pill = await screen.findByTestId('link-preview-pill')
    const monogram = screen.getByTestId('link-preview-monogram')
    expect(pill).toContainElement(monogram)
    expect(monogram).toHaveTextContent('E')
    expect(document.querySelector('.link-preview-pill__favicon')).not.toBeInTheDocument()
    const style = window.getComputedStyle(monogram)
    expect(style.width).toBe('16px')
    expect(style.height).toBe('16px')
  })

  it('groups photo cards ahead of compact pills in a mixed row', async () => {
    render(
      <div className="formatted-answer-block__previews" data-testid="link-preview-block-row">
        <InlineLinkPreview url="https://shop.example/product/42" />
        <InlineLinkPreview url="https://no-image.example/a" />
        <InlineLinkPreview url="https://logo-page.example/home" />
        <InlineLinkPreview url="https://shop.example/product/99" />
        <InlineLinkPreview url="https://favicon-fallback.example/p/standard-duty" />
      </div>
    )

    await waitFor(() => {
      expect(document.querySelectorAll('.link-preview-preload')).toHaveLength(2)
    })
    document.querySelectorAll('.link-preview-preload').forEach(node => {
      fireEvent.load(node as HTMLImageElement)
    })

    const row = await screen.findByTestId('link-preview-block-row')
    await waitFor(() => {
      expect(row.querySelectorAll('[data-testid="link-preview-card-inline"]')).toHaveLength(2)
    })
    const cards = row.querySelectorAll('[data-testid="link-preview-card-inline"]')
    const pills = row.querySelectorAll('[data-testid="link-preview-pill"]')
    expect(pills).toHaveLength(3)
    cards.forEach(card => {
      expect(window.getComputedStyle(card).order).toBe('0')
    })
    pills.forEach(pill => {
      expect(window.getComputedStyle(pill).order).toBe('2')
      expect(pill.querySelector('.link-preview-card__image-wrap')).not.toBeInTheDocument()
    })
  })

  it('renders a photo-less set as pills only', async () => {
    const urls = Array.from({ length: 12 }, (_, index) => `https://no-image.example/item-${index}`)
    render(
      <div className="formatted-answer-block__previews">
        {urls.map(url => (
          <InlineLinkPreview key={url} url={url} />
        ))}
      </div>
    )
    await waitFor(() => {
      expect(screen.getAllByTestId('link-preview-pill')).toHaveLength(12)
    })
    expect(screen.queryByTestId('link-preview-card-inline')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-card__image-wrap')).not.toBeInTheDocument()
  })

  it('renders nothing while deferred', () => {
    const { container } = render(<InlineLinkPreview url="https://shop.example/x" defer />)
    expect(container).toBeEmptyDOMElement()
  })
})
