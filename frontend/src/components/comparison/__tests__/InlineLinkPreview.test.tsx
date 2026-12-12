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
    return {
      title: 'Mock Product',
      site_name: 'example.com',
      image: noImage
        ? null
        : braveIcon
          ? 'https://imgs.search.brave.com/abc/icon-photo.jpg'
          : 'https://cdn.example/img.jpg',
      image_kind: url.includes('logo-page') ? 'logo' : noImage ? 'fallback' : 'product',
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
    expect(document.querySelector('.link-preview-card__image--contain')).not.toBeInTheDocument()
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
  })

  it('renders nothing while deferred', () => {
    const { container } = render(<InlineLinkPreview url="https://shop.example/x" defer />)
    expect(container).toBeEmptyDOMElement()
  })
})
