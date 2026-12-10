/**
 * Public shared comparison page: snapshot render, CTA, 404.
 */
/// <reference types="@testing-library/jest-dom" />

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { apiPathGlob } from '../../../__tests__/msw/paths'
import { server } from '../../../__tests__/msw/server'
import { SharedComparison } from '../SharedComparison'

const snapshot = {
  slug: 'abc123xyz9',
  prompt: 'Explain gravity to a child',
  models: [{ id: 'openai/gpt-4o-mini', name: 'GPT-4o Mini' }],
  responses: [
    {
      model_id: 'openai/gpt-4o-mini',
      model_name: 'GPT-4o Mini',
      content: 'Gravity pulls things down.',
    },
  ],
  created_at: '2026-10-30T00:00:00Z',
}

function renderPage(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/c/${slug}`]}>
      <Routes>
        <Route path="/c/:shareSlug" element={<SharedComparison />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('SharedComparison', () => {
  it('renders the snapshot and a Try your own comparison CTA', async () => {
    server.use(
      http.get(apiPathGlob(`/api/shares/${snapshot.slug}`), () => HttpResponse.json(snapshot))
    )

    renderPage(snapshot.slug)

    expect(await screen.findByText('Explain gravity to a child')).toBeInTheDocument()
    expect(
      await screen.findByText('Gravity pulls things down.', {}, { timeout: 15_000 })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Formatted' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('heading', { name: 'GPT-4o Mini' })).toBeInTheDocument()
    const cta = screen.getByRole('link', { name: /try your own comparison/i })
    expect(cta).toHaveAttribute('href', '/')
  })

  it('shows a 404-style message when the snapshot is missing', async () => {
    server.use(
      http.get(apiPathGlob('/api/shares/zzzzzzzzzz'), () =>
        HttpResponse.json({ detail: 'Shared comparison not found' }, { status: 404 })
      )
    )

    renderPage('zzzzzzzzzz')

    await waitFor(() => {
      expect(screen.getByText(/no longer public/i)).toBeInTheDocument()
    })
    expect(screen.getByRole('link', { name: /try your own comparison/i })).toHaveAttribute(
      'href',
      '/'
    )
  })

  it('renders formatted markdown by default and makes http(s) links safe anchors', async () => {
    const rich = {
      ...snapshot,
      responses: [
        {
          model_id: 'openai/gpt-4o-mini',
          model_name: 'GPT-4o Mini',
          content: [
            'See **bold** [the guide](https://example.com/guide) and https://example.com/bare.',
            '',
            '## Why it falls',
            '',
            '- Things drop',
            '',
            '[bad](javascript:alert(1))',
            '<script>alert(1)</script>',
            '<img src="x" onerror="alert(1)">',
          ].join('\n'),
        },
      ],
    }
    server.use(http.get(apiPathGlob(`/api/shares/${rich.slug}`), () => HttpResponse.json(rich)))

    renderPage(rich.slug)
    const guide = await screen.findByRole('link', { name: 'the guide' }, { timeout: 15_000 })
    expect(guide).toHaveAttribute('href', 'https://example.com/guide')
    expect(guide).toHaveAttribute('target', '_blank')
    expect(guide).toHaveAttribute('rel', 'noopener noreferrer nofollow')

    const bare = screen.getByRole('link', { name: 'https://example.com/bare' })
    expect(bare).toHaveAttribute('href', 'https://example.com/bare')
    expect(bare).toHaveAttribute('rel', 'noopener noreferrer nofollow')

    expect(screen.getByText('bold').tagName).toBe('STRONG')
    expect(screen.getByRole('heading', { name: 'Why it falls' })).toBeInTheDocument()
    expect(screen.getByText('Things drop').closest('li')).not.toBeNull()
    const response = screen.getByRole('heading', { name: 'GPT-4o Mini' }).closest('section')
    expect(response?.querySelector('a[href^="javascript:"]')).toBeNull()
    expect(response?.querySelector('script')).toBeNull()
    expect(response?.querySelector('img')).toBeNull()
    expect(response?.querySelector('[onerror]')).toBeNull()

    const formatted = screen.getByRole('button', { name: 'Formatted' })
    expect(formatted).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Raw' }))
    expect(screen.getByTestId('shared-response-raw')).toHaveTextContent('javascript:alert(1)')
    expect(screen.queryByRole('link', { name: 'the guide' })).not.toBeInTheDocument()
  })
})
