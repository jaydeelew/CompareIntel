import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { getComparePairBySlug, seoCatalog } from '../../data/seo/catalog'

import { CompareIndex, ComparePage } from './ComparePage'

function renderPair(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/compare/${slug}`]}>
      <Routes>
        <Route path="/compare/:pair" element={<ComparePage />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('ComparePage', () => {
  it('renders both models, catalog facts, model-page links, and the live CTA', () => {
    const pair = getComparePairBySlug('claude-opus-5-vs-gpt-5-5')
    expect(pair).toBeDefined()
    renderPair('claude-opus-5-vs-gpt-5-5')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Claude Opus 5 vs GPT-5.5')
    expect(screen.getByText(pair!.reason!)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Compare them live' })).toHaveAttribute(
      'href',
      pair!.compareHref
    )
    expect(pair!.compareHref).toContain('anthropic%2Fclaude-opus-5')
    expect(pair!.compareHref).toContain('openai%2Fgpt-5.5')

    expect(screen.getByRole('rowheader', { name: 'Provider' }).closest('tr')).toHaveTextContent(
      'Anthropic'
    )
    expect(screen.getByRole('rowheader', { name: 'Provider' }).closest('tr')).toHaveTextContent(
      'OpenAI'
    )
    expect(
      screen.getByRole('rowheader', { name: 'Context window' }).closest('tr')
    ).toHaveTextContent('1M tokens')
    expect(
      screen.getByRole('rowheader', { name: 'On CompareIntel' }).closest('tr')
    ).toHaveTextContent('Paid plan')

    const modelLinks = screen.getAllByRole('link', { name: 'Claude Opus 5' })
    expect(modelLinks.some(link => link.getAttribute('href') === '/models/claude-opus-5')).toBe(
      true
    )
    expect(
      screen
        .getAllByRole('link', { name: 'GPT-5.5' })
        .some(link => link.getAttribute('href') === '/models/gpt-5-5')
    ).toBe(true)

    expect(document.getElementById('compare-webpage')?.textContent).toContain('"WebPage"')
    expect(document.getElementById('compare-webpage')?.textContent).toContain('"ItemList"')
    expect(document.getElementById('compare-breadcrumb')?.textContent).toContain('"BreadcrumbList"')
    expect(screen.queryByText(/MMLU|benchmark score/i)).not.toBeInTheDocument()
  })

  it('links to a model page only when that page exists', () => {
    renderPair('kimi-k3-vs-glm-5-2')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Kimi K3 vs Glm 5.2')
    const kimiLinks = screen.getAllByRole('link', { name: 'Kimi K3' })
    expect(kimiLinks.length).toBeGreaterThan(0)
    expect(kimiLinks.every(link => link.getAttribute('href') === '/models/kimi-k3')).toBe(true)
    expect(screen.getByRole('columnheader', { name: 'Glm 5.2' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Glm 5.2' })).not.toBeInTheDocument()
  })

  it('renders NotFound for an unknown pair', () => {
    renderPair('not-a-real-pair')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('404 - Page Not Found')
  })
})

describe('CompareIndex', () => {
  it('lists every generated pair', () => {
    render(
      <MemoryRouter>
        <CompareIndex />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(seoCatalog.compareIndex.h1)
    expect(screen.getByRole('link', { name: 'Claude Opus 5 vs GPT-5.5' })).toHaveAttribute(
      'href',
      '/compare/claude-opus-5-vs-gpt-5-5'
    )
    expect(screen.getAllByRole('link').length).toBeGreaterThan(seoCatalog.comparePairs.length)
    expect(document.getElementById('compare-index-itemlist')?.textContent).toContain('"ItemList"')
  })
})
