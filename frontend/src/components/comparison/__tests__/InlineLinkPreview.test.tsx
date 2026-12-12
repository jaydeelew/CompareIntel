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
    let image = 'https://cdn.example/img.jpg'
    if (noImage) image = ''
    if (braveIcon) image = 'https://imgs.search.brave.com/abc/icon-photo.jpg'
    if (faviconFallback) {
      image = 'https://www.google.com/s2/favicons?domain=globalindustrial.com&sz=128'
    }
    if (siteIcon) image = 'https://www.uline.com/Uline_favicon_325x325.jpg'
    const imageKind = faviconFallback
      ? 'fallback'
      : siteIcon || url.includes('logo-page')
        ? 'logo'
        : noImage
          ? 'fallback'
          : 'product'
    return {
      title: 'Mock Product',
      site_name: 'example.com',
      image: image || null,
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

describe('InlineLinkPreview', () => {
  it('shows card only after the image loads', async () => {
    render(<InlineLinkPreview url="https://shop.example/product/42" />)

    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })

    const preload = document.querySelector('.link-preview-preload') as HTMLImageElement
    fireEvent.load(preload)

    await waitFor(() => {
      expect(screen.getByTestId('link-preview-card-inline')).toBeInTheDocument()
    })
    expect(screen.getByText('Mock Product')).toBeInTheDocument()
    const photo = document.querySelector('.link-preview-card__image')
    expect(photo).not.toHaveClass('link-preview-card__image--icon')
    expect(photo).not.toHaveClass('link-preview-card__image--contain')
    expect(screen.getByTestId('link-preview-card-inline')).toHaveAttribute(
      'data-image-frame',
      'product'
    )
  })

  it('shows a clickable card when the page has no product photo', async () => {
    render(<InlineLinkPreview url="https://no-image.example/x" />)
    const card = await screen.findByTestId('link-preview-card-inline')
    expect(card).toHaveAttribute('href', 'https://no-image.example/x')
    expect(screen.getByTestId('link-preview-monogram')).toBeInTheDocument()
    expect(screen.getByText('Mock Product')).toBeInTheDocument()
  })

  it('shows a clickable card when preview metadata fails', async () => {
    render(<InlineLinkPreview url="https://throws.example/item" />)
    const card = await screen.findByTestId('link-preview-card-inline')
    expect(card).toHaveAttribute('href', 'https://throws.example/item')
    expect(document.querySelector('.link-preview-card__title')).toHaveTextContent('throws.example')
  })

  it('still shows a clickable card when the thumbnail fails to load', async () => {
    render(<InlineLinkPreview url="https://shop.example/product/42" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    fireEvent.error(document.querySelector('.link-preview-preload') as HTMLImageElement)
    const card = await screen.findByTestId('link-preview-card-inline')
    expect(card).toHaveAttribute('href', 'https://shop.example/product/42')
    expect(screen.getByTestId('link-preview-monogram')).toBeInTheDocument()
  })

  it('uses photo framing for a product image even when the url contains icon', async () => {
    render(<InlineLinkPreview url="https://shop.example/brave-icon-product" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    fireEvent.load(document.querySelector('.link-preview-preload') as HTMLImageElement)
    const card = await screen.findByTestId('link-preview-card-inline')
    expect(card).toHaveAttribute('data-image-kind', 'product')
    expect(card).toHaveAttribute('data-image-frame', 'product')
    expect(document.querySelector('.link-preview-card__image--contain')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-card__image--icon')).not.toBeInTheDocument()
    expect(document.querySelector('.link-preview-card__image')).toBeInTheDocument()
  })

  it('contains logo images instead of cropping them', async () => {
    render(<InlineLinkPreview url="https://logo-page.example/home" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    fireEvent.load(document.querySelector('.link-preview-preload') as HTMLImageElement)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-card__image--contain')).toBeInTheDocument()
    })
    const logo = document.querySelector('.link-preview-card__image')
    expect(logo).not.toHaveClass('link-preview-card__image--icon')
    expect(screen.getByTestId('link-preview-card-inline')).toHaveAttribute(
      'data-image-frame',
      'logo'
    )
    const logoStyle = window.getComputedStyle(logo as HTMLElement)
    expect(logoStyle.objectFit).toBe('contain')
    expect(logoStyle.maxWidth).not.toBe('48px')
  })

  it('renders fallback favicons as a small centered icon', async () => {
    render(<InlineLinkPreview url="https://favicon-fallback.example/p/standard-duty" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    fireEvent.load(document.querySelector('.link-preview-preload') as HTMLImageElement)
    const card = await screen.findByTestId('link-preview-card-inline')
    const icon = document.querySelector('.link-preview-card__image')
    expect(icon).toHaveClass('link-preview-card__image--icon')
    expect(icon).not.toHaveClass('link-preview-card__image--contain')
    expect(document.querySelector('.link-preview-card__image-wrap')).toHaveClass(
      'link-preview-card__image-wrap--icon'
    )
    expect(card).toHaveAttribute('data-image-frame', 'icon')
    expect(card).toHaveAttribute('data-image-kind', 'fallback')
    const style = window.getComputedStyle(icon as HTMLElement)
    const iconMax = window.getComputedStyle(card).getPropertyValue('--link-preview-icon-max').trim()
    expect(iconMax).toBe('48px')
    expect(style.width).toBe('var(--link-preview-icon-max)')
    expect(style.height).toBe('var(--link-preview-icon-max)')
    expect(style.maxWidth).toBe('var(--link-preview-icon-max)')
    expect(style.maxHeight).toBe('var(--link-preview-icon-max)')
    expect(style.objectFit).toBe('contain')
  })

  it('keeps a site-icon logo from filling the thumbnail', async () => {
    render(<InlineLinkPreview url="https://site-icon.example/home" />)
    await waitFor(() => {
      expect(document.querySelector('.link-preview-preload')).toBeInTheDocument()
    })
    fireEvent.load(document.querySelector('.link-preview-preload') as HTMLImageElement)
    const card = await screen.findByTestId('link-preview-card-inline')
    expect(document.querySelector('.link-preview-card__image')).toHaveClass(
      'link-preview-card__image--icon'
    )
    expect(card).toHaveAttribute('data-image-kind', 'logo')
    expect(card).toHaveAttribute('data-image-frame', 'icon')
  })

  it('renders nothing while deferred', () => {
    const { container } = render(<InlineLinkPreview url="https://shop.example/x" defer />)
    expect(container).toBeEmptyDOMElement()
  })
})
