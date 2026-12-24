import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { faqData } from '../../../data/faq'
import { TermsOfService } from '../../TermsOfService'
import { About } from '../About'
import { FAQ } from '../FAQ'
import { Features } from '../Features'
import { HowItWorks } from '../HowItWorks'
import { ImageGeneration } from '../ImageGeneration'
import { PrivacyPolicy } from '../PrivacyPolicy'

const ROUTES = new Set([
  '/',
  '/about',
  '/features',
  '/how-it-works',
  '/faq',
  '/pricing',
  '/privacy-policy',
  '/privacy',
  '/terms-of-service',
  '/terms',
  '/help-me-choose-methodology',
  '/image-generation',
  '/models',
])

const ANCHORS: Record<string, Set<string>> = {
  '/faq': new Set(faqData.map(item => item.id)),
  '/how-it-works': new Set([
    'model-selection-indicators',
    'web-search',
    'export',
    'share',
    'image-generation',
    'voice-input',
    'help-me-choose',
    'guided-tour',
  ]),
  '/features': new Set(['saved-model-selections', 'set-default-model-selection', 'web-search']),
  '/terms-of-service': new Set(['use-license']),
}

function renderPage(ui: ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

function internalTargets(container: HTMLElement): string[] {
  return [...container.querySelectorAll('a')]
    .map(anchor => anchor.getAttribute('href') || '')
    .filter(href => href.startsWith('/') || href.startsWith('#'))
}

describe('user-facing pages', () => {
  it('keeps FAQ answers aligned with current product limits', () => {
    renderPage(<FAQ />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Frequently Asked Questions' })
    ).toBeInTheDocument()
    expect(screen.getByText(/copies a public link/i)).toBeInTheDocument()
    expect(screen.queryByText(/doesn't currently have a direct/i)).not.toBeInTheDocument()
    expect(screen.getByText(/can keep 3 conversations in this browser/i)).toBeInTheDocument()
    expect(screen.queryByText(/2 conversations/i)).not.toBeInTheDocument()
    expect(screen.getByText(/There is no separate extended mode/i)).toBeInTheDocument()
    expect(screen.queryByText(/4,000 tokens/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/account dashboard/i)).not.toBeInTheDocument()
    expect(screen.getByText(/Save current model selection/i)).toBeInTheDocument()
    expect(screen.getByText(/Auto \(default\):/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Always On/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/composer globe button has three modes/i)).toBeInTheDocument()
    expect(screen.queryByText(/toggle button \(🌐\)/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/shown as On on compact/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Only models with the 🌐 indicator/i)).not.toBeInTheDocument()
    expect(
      screen.getAllByText(/Deleting a paid account cancels the Stripe subscription immediately/)
        .length
    ).toBeGreaterThan(0)
    expect(
      screen.queryByText(/has to be cancelled in Manage billing first/i)
    ).not.toBeInTheDocument()
    const howItWorks = screen.getAllByRole('link', { name: 'How it works' })
    expect(howItWorks.length).toBeGreaterThan(0)
    expect(howItWorks[0]).toHaveAttribute('href', '/how-it-works')
  })

  it('puts plain answer text in FAQ structured data', () => {
    renderPage(<FAQ />)
    const script = document.getElementById('faq-structured-data')
    expect(script?.textContent).toBeTruthy()
    const data = JSON.parse(script?.textContent || '{}') as {
      mainEntity: Array<{ acceptedAnswer: { text: string } }>
    }
    expect(data.mainEntity).toHaveLength(faqData.length)
    for (const entity of data.mainEntity) {
      expect(entity.acceptedAnswer.text.length).toBeGreaterThan(40)
      expect(entity.acceptedAnswer.text).not.toMatch(/See our FAQ page for the detailed answer/)
    }
    const share = data.mainEntity.find(entity => entity.acceptedAnswer.text.includes('public link'))
    expect(share).toBeTruthy()
  })

  it('keeps About and Features as indexes instead of restating retired claims', () => {
    const { unmount } = renderPage(<About />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'About CompareIntel' })
    ).toBeInTheDocument()
    expect(screen.queryByText(/enterprise-grade/i)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
      'href',
      '/privacy-policy'
    )
    unmount()

    renderPage(<Features />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'CompareIntel Features' })
    ).toBeInTheDocument()
    expect(document.getElementById('saved-model-selections')).toBeTruthy()
    expect(document.getElementById('set-default-model-selection')).toBeTruthy()
    expect(screen.queryByText(/Push notifications for important updates/i)).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Offline capability for viewing cached content/i)
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/Priority access to new releases/i)).not.toBeInTheDocument()
    expect(screen.getByText(/not synced to your other devices/i)).toBeInTheDocument()
    expect(screen.getByText(/There are no push notifications/i)).toBeInTheDocument()
    expect(screen.getByText(/globe button in the composer/i)).toBeInTheDocument()
    expect(screen.queryByText(/A toggle in the composer/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Auto \(default\), Always On, or Off/i)).not.toBeInTheDocument()
  })

  it('corrects the how-it-works walkthrough and keeps linked anchors', () => {
    renderPage(<HowItWorks />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'How CompareIntel Works' })
    ).toBeInTheDocument()
    expect(screen.getByText(/verify your email before you run a comparison/i)).toBeInTheDocument()
    expect(screen.getByText(/The composer globe button defaults to/i)).toBeInTheDocument()
    expect(screen.queryByText(/toggle \(🌐\)/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/shown as On on compact phones/i)).not.toBeInTheDocument()
    for (const id of [
      'model-selection-indicators',
      'web-search',
      'export',
      'share',
      'image-generation',
      'voice-input',
      'help-me-choose',
      'guided-tour',
    ]) {
      expect(document.getElementById(id), id).toBeTruthy()
    }
    expect(screen.getByRole('link', { name: 'methodology page' })).toHaveAttribute(
      'href',
      '/help-me-choose-methodology'
    )
  })

  it('uses a fixed last-updated date on the legal pages', () => {
    const { unmount } = renderPage(<PrivacyPolicy />)
    expect(screen.getByText('Last Updated: December 15, 2026')).toBeInTheDocument()
    expect(
      screen.getByText(
        /Deleting a paid account cancels the Stripe subscription immediately\. The rest of the billing period is forfeited with no prorated refund\. Downgrading to the free plan instead keeps the plan until the period ends\./
      )
    ).toBeInTheDocument()
    unmount()

    renderPage(<TermsOfService />)
    expect(screen.getByText('Last Updated: December 15, 2026')).toBeInTheDocument()
    expect(document.getElementById('cancellation-and-refunds')).toBeTruthy()
    expect(
      screen.getByText(
        /Deleting a paid account cancels the Stripe subscription immediately\. The rest of the billing period is forfeited with no prorated refund\. Downgrading to the free plan instead keeps the plan until the period ends\./
      )
    ).toBeInTheDocument()
    const supportLinks = screen.getAllByRole('link', { name: 'support@compareintel.com' })
    expect(supportLinks.length).toBeGreaterThan(0)
    for (const link of supportLinks) {
      expect(link).toHaveAttribute('href', 'mailto:support@compareintel.com')
    }
    expect(screen.queryByText(/compareIntel\.com/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/compareintel\.com/).length).toBeGreaterThan(0)
    expect(document.getElementById('use-license')).toBeTruthy()
    expect(
      screen.getByText(/for personal use and for commercial or business use/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/Resell, sublicense, or white-label the Service/i)).toBeInTheDocument()
    expect(screen.getByText(/^Scrape the Service/i)).toBeInTheDocument()
    expect(
      screen.getByText(/outside the CompareIntel app and browser extension/i)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/breaks the law or a model provider's usage policies/i)
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/personal, non-commercial transitory viewing only/i)
    ).not.toBeInTheDocument()
  })

  it('says the source is public under AGPL', () => {
    const { unmount } = renderPage(<FAQ />)
    expect(screen.getByText('Is CompareIntel open source?')).toBeInTheDocument()
    expect(screen.getByText(/Yes\. CompareIntel's code is public on/)).toBeInTheDocument()
    expect(
      screen.getByText(
        /under the GNU Affero General Public License v3\.0 or later \(AGPL-3\.0-or-later\), so anyone can read how it handles prompts, accounts, and stored data\./
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/does not make your data secure/i)).not.toBeInTheDocument()
    expect(
      screen.queryByText(/does not prove what the live site at compareintel.com is running/i)
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/through OpenRouter/i)).not.toBeInTheDocument()
    const source = screen.getByRole('link', { name: 'GitHub' })
    expect(source).toHaveAttribute('href', 'https://github.com/jaydeelew/CompareIntel')
    expect(screen.queryByText(/\bMIT\b/)).not.toBeInTheDocument()
    unmount()

    renderPage(<About />)
    expect(
      screen.getByText(/CompareIntel is open source \(AGPL-3.0-or-later\)/)
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/jaydeelew/CompareIntel'
    )
    expect(screen.queryByText(/\bMIT\b/)).not.toBeInTheDocument()
  })

  it('points the work-use FAQ answer at terms section 2', () => {
    renderPage(<FAQ />)
    expect(screen.getByRole('link', { name: 'section 2 of the Terms of Service' })).toHaveAttribute(
      'href',
      '/terms-of-service#use-license'
    )
    expect(
      screen.getByText(/for personal use and for commercial or business use/i)
    ).toBeInTheDocument()
  })

  it('describes signed-out image models the same way as the FAQ', () => {
    renderPage(<ImageGeneration />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'AI Image Generation Comparison' })
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /Signed-out visitors can run image models that are on the unregistered tier/i
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/Sign up for a free account for image generation/i)
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/Image generation requires an account/i)).not.toBeInTheDocument()
  })

  it('only links to routes and FAQ anchors that exist', () => {
    const pages = [
      <FAQ key="faq" />,
      <About key="about" />,
      <Features key="features" />,
      <HowItWorks key="how" />,
    ]
    for (const page of pages) {
      const { container, unmount } = renderPage(page)
      for (const href of internalTargets(container)) {
        const [path, hash] = href.split('#')
        const route = path || '/'
        if (path) {
          expect(ROUTES.has(route), href).toBe(true)
        }
        if (hash) {
          const known = ANCHORS[route] ?? ANCHORS['/faq']
          const onPage = Boolean(document.getElementById(hash))
          expect(known.has(hash) || onPage, href).toBe(true)
        }
      }
      unmount()
    }
  })
})
