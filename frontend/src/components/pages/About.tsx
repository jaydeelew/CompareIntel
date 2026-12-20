/**
 * About Page Component
 * SEO-optimized page providing detailed information about CompareIntel
 */

import React from 'react'
import { Link } from 'react-router-dom'

import { BackToMainCTA } from '../shared'
import './Pages.css'

export const About: React.FC = () => {
  return (
    <div className="seo-page">
      <div className="seo-page-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span className="breadcrumb-separator">/</span>
          <span aria-current="page">About</span>
        </nav>

        <article className="seo-page-content">
          <header className="seo-page-header">
            <h1>About CompareIntel</h1>
            <p className="seo-page-intro">
              CompareIntel lets you send one prompt to several AI models and read the answers side
              by side, including image models. The catalog is updated as providers release new
              models.
            </p>
          </header>

          <section className="seo-section">
            <h2>What is CompareIntel?</h2>
            <p>
              CompareIntel is a web app for people who want to see how models differ on their own
              work: developers trying a coding task, researchers checking an explanation, writers
              comparing tone, and anyone choosing a model for a job. Providers in the catalog
              include OpenAI, Anthropic, Google, Meta, Mistral, xAI, DeepSeek, and others. You do
              not need a separate account with each provider.
            </p>
            <p>
              You can start without signing up. A free account saves conversation history to your
              account and adds credits. Paid plans raise the limits. Details are on the{' '}
              <Link to="/pricing">pricing page</Link> and in the{' '}
              <Link to="/faq#subscription-tiers">FAQ limit table</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Why compare AI models?</h2>
            <p>
              New models show up often, and they are not interchangeable. The same prompt can come
              back with a different structure, a different level of caution, or a different mistake.
              Comparing them on your prompt is more useful than a generic ranking:
            </p>
            <ul className="seo-list">
              <li>
                <strong>Code:</strong> Models differ on languages, libraries, and how carefully they
                explain a fix.
              </li>
              <li>
                <strong>Writing:</strong> Tone, length, and how closely they follow instructions
                vary by model.
              </li>
              <li>
                <strong>Reasoning:</strong> Math, analysis, and multi-step tasks favor different
                models, including ones that take longer on purpose.
              </li>
              <li>
                <strong>Speed and cost:</strong> A faster or cheaper model is often enough. Credits
                follow provider cost, so the difference shows up in your balance.
              </li>
            </ul>
            <p>
              CompareIntel does not favor a provider. The point is to see the answers yourself.{' '}
              <Link to="/help-me-choose-methodology">Help me choose</Link> is a separate,
              benchmark-based shortlist when you want a starting point.
            </p>
          </section>

          <section className="seo-section">
            <h2>Our mission</h2>
            <p>
              Evaluating models should not require a stack of subscriptions or a custom test
              harness. CompareIntel is a straightforward place to run the same prompt, keep the
              results, and decide what fits. We add models as they become available and document how
              the product works in plain language.
            </p>
            <p>
              CompareIntel is open source (AGPL-3.0-or-later). The code is public on{' '}
              <a href="https://github.com/jaydeelew/CompareIntel" rel="noopener noreferrer">
                GitHub
              </a>
              .
            </p>
          </section>

          <section className="seo-section">
            <h2>Where to read more</h2>
            <p>Each topic has one home. This list links there instead of repeating it.</p>
            <ul className="seo-list">
              <li>
                <Link to="/how-it-works">How it works</Link> — the walkthrough: selecting models,
                files, web search, follow-ups, breakout, export, and the icons on a result.
              </li>
              <li>
                <Link to="/features">Features</Link> — a short catalog of what is in the product,
                including <Link to="/features#saved-model-selections">saved selections</Link>.
              </li>
              <li>
                <Link to="/image-generation">Image generation</Link> — switching into image mode and
                how image credits are counted. Signed-out visitors can run image models that are on
                the unregistered tier.
              </li>
              <li>
                <Link to="/models">Model directory</Link> — a page for each model in the catalog.
              </li>
              <li>
                <Link to="/how-it-works#help-me-choose">Help me choose</Link> and{' '}
                <Link to="/help-me-choose-methodology">how those rankings are built</Link>.
              </li>
              <li>
                <Link to="/how-it-works#share">Sharing a comparison</Link> and the{' '}
                <Link to="/faq">FAQ</Link> for credits, privacy, and troubleshooting.
              </li>
              <li>
                <Link to="/privacy-policy">Privacy policy</Link> — prompts travel over HTTPS.
                Signed-in history is stored for your account. Signed-out history stays in your
                browser. Prompts are also sent to the model providers you select.
              </li>
            </ul>
          </section>

          <section className="seo-section">
            <h2>Getting started</h2>
            <ol className="seo-list numbered">
              <li>
                Open the <Link to="/">homepage</Link>. You can compare without an account.
              </li>
              <li>Select models and enter a prompt.</li>
              <li>Read the answers as they stream in.</li>
            </ol>
            <p>
              If you create an account, confirm your email before you run a comparison. The rest of
              the flow, including voice input and the signed-out tour, is in{' '}
              <Link to="/how-it-works">How it works</Link>.
            </p>
          </section>

          <BackToMainCTA
            title="Ready to Get Started?"
            description="Send one prompt to several models and see which answer you actually want to use."
            primaryButtonText="Start Comparing AI Models"
          />
        </article>
      </div>
    </div>
  )
}
