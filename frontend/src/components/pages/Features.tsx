/**
 * Features Page Component
 * Short catalog of CompareIntel capabilities. Longer explanations live on
 * How it works, the FAQ, Pricing, and the image-generation page.
 */

import React, { useEffect } from 'react'
import { Link, useLocation } from 'react-router'

import { BackToMainCTA } from '../shared'
import './Pages.css'

export const Features: React.FC = () => {
  const location = useLocation()

  useEffect(() => {
    const hash = location.hash.slice(1)
    if (!hash) return
    const id = setTimeout(() => {
      const el = document.getElementById(hash)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 150)
    return () => clearTimeout(id)
  }, [location.hash])

  return (
    <div className="seo-page">
      <div className="seo-page-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span className="breadcrumb-separator">/</span>
          <span aria-current="page">Features</span>
        </nav>

        <article className="seo-page-content">
          <header className="seo-page-header">
            <h1>CompareIntel Features</h1>
            <p className="seo-page-intro">
              A catalog of what CompareIntel does today. Step-by-step use is on{' '}
              <Link to="/how-it-works">How it works</Link>. Questions and the limit table are in the{' '}
              <Link to="/faq">FAQ</Link>. Prices are on the <Link to="/pricing">pricing page</Link>.
            </p>
          </header>

          <section className="seo-section">
            <h2>Side-by-side comparison</h2>
            <p>
              One prompt goes to every model you selected. Answers stream in as they are written,
              each in its own card, with timing so you can see which models are faster. Scroll lock
              keeps long answers lined up. Temperature, Top P, and max output tokens are optional
              controls in Advanced settings.
            </p>
            <p>
              The walkthrough, including every button on a result card, is in{' '}
              <Link to="/how-it-works">How it works</Link>. How credits are counted is in the{' '}
              <Link to="/faq#credits-system">FAQ</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Text and image models</h2>
            <p>
              The model list has a text mode and an image-generation mode. A single comparison uses
              one mode. In image mode, Advanced settings cover aspect ratio and size instead of the
              text controls. Signed-out visitors can run image models that are included on the
              unregistered tier. Other image models ask you to create an account.
            </p>
            <p>
              How image credits are calculated is on the{' '}
              <Link to="/image-generation">image generation page</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Models in the catalog</h2>
            <p>
              The library tracks current models from major providers and is updated as new ones are
              released. Which models you can run depends on your tier. The{' '}
              <Link to="/models">model directory</Link> has a page per model.
            </p>
            <div className="model-providers">
              <div className="provider-card">
                <h3>OpenAI</h3>
                <p>GPT and reasoning models for general tasks, code, and longer thinking.</p>
              </div>
              <div className="provider-card">
                <h3>Anthropic</h3>
                <p>Claude models, often used for careful writing and multi-part instructions.</p>
              </div>
              <div className="provider-card">
                <h3>Google</h3>
                <p>Gemini models, including multimodal and image-generation options.</p>
              </div>
              <div className="provider-card">
                <h3>Meta and open models</h3>
                <p>Llama and other widely available open-weight models.</p>
              </div>
              <div className="provider-card">
                <h3>xAI</h3>
                <p>Grok models, including options aimed at current information and tool use.</p>
              </div>
              <div className="provider-card">
                <h3>Mistral</h3>
                <p>Mistral models, including larger general models and coding-focused ones.</p>
              </div>
            </div>
          </section>

          <section className="seo-section">
            <h2>Help me choose</h2>
            <p>
              If you do not want to scan the full list, Help me choose groups models by task and
              orders them from independent benchmarks. You still pick the models. The sources and
              the method are on the <Link to="/help-me-choose-methodology">methodology page</Link>.
              How to open it is in <Link to="/how-it-works#help-me-choose">How it works</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Files, web search, and voice</h2>
            <ul className="seo-list">
              <li>
                <strong>Files:</strong> PDF, Word, text, code, and images (PNG, JPEG, WebP, GIF,
                HEIC). HEIC is converted to JPEG in your browser. Image attachments limit the picker
                to vision-capable models. Details are in the{' '}
                <Link to="/faq#file-attachments">FAQ</Link>.
              </li>
              <li id="web-search">
                <strong>Web search:</strong> A globe button in the composer opens Auto (default,
                highlighted globe with an A badge), Always On (highlighted globe), or Off (muted
                globe). Auto searches when live pages would help. Always On searches on every text
                answer. Off uses the model&apos;s own knowledge. See the{' '}
                <Link to="/faq#web-search">web search answer</Link> and{' '}
                <Link to="/how-it-works#web-search">How it works</Link>.
              </li>
              <li>
                <strong>Voice:</strong> A microphone button types from speech in browsers that
                support the Web Speech API (including Chrome, Edge, and Safari). See{' '}
                <Link to="/how-it-works#voice-input">How it works</Link>.
              </li>
            </ul>
          </section>

          <section className="seo-section">
            <h2>Conversations</h2>
            <p>
              Follow-up questions go to every model in the comparison. Each model sees your prompts
              and its own earlier answers, not the other models&apos; answers. Breakout starts a
              separate conversation with one model and keeps that context. History limits and where
              history is stored are in the <Link to="/faq#subscription-tiers">FAQ</Link>. The steps
              are in <Link to="/how-it-works">How it works</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Share and export</h2>
            <p>
              Share copies a public link to a read-only page with the prompt and the finished
              answers. Export downloads PDF, Markdown, HTML, or JSON. Both are covered in{' '}
              <Link to="/how-it-works#share">How it works</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2 id="saved-model-selections">Saved model selections</h2>
            <p>
              Save a named group of models and load it later. Names can be up to 50 characters. You
              can rename or delete a group, and you can{' '}
              <span id="set-default-model-selection">mark one as the default</span> so those models
              are selected when you return.
            </p>
            <p>
              Selections are stored in this browser, not synced to your other devices. A signed-in
              account has its own list in that browser. Signed-out selections stay with the browser
              too. The button&apos;s name is <strong>Save current model selection</strong>. How many
              you can keep is in the <Link to="/faq#subscription-tiers">tier table</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Thinking models and formatting</h2>
            <p>
              A <strong>T</strong> badge marks models that can show a separate reasoning trace while
              they answer. That trace is for the current run and is not saved. LaTeX, Markdown, and
              syntax highlighting are rendered in the answer. The icon guide is in{' '}
              <Link to="/how-it-works#model-selection-indicators">How it works</Link>. The reasoning
              answer is in the <Link to="/faq#thinking-models-reasoning">FAQ</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Plans</h2>
            <p>
              You can compare without an account. A free account raises the daily credit allowance.
              Paid plans add a monthly credit pool, more models per comparison, and optional
              pay-as-you-go usage after the pool. There is no separate early-access lane for new
              models.
            </p>
            <p>
              Dollar amounts are on the <Link to="/pricing">pricing page</Link>. Credits, model
              caps, history, and saved selections are in the{' '}
              <Link to="/faq#subscription-tiers">FAQ</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Privacy and sign-in</h2>
            <ul className="seo-list">
              <li>Traffic uses HTTPS.</li>
              <li>Accounts use email and password. Sessions use secure cookies.</li>
              <li>
                Signed-in users confirm their email before they can run a comparison. See the{' '}
                <Link to="/faq#email-verification">FAQ</Link>.
              </li>
              <li>
                What we store, including anonymous usage limits, is in the{' '}
                <Link to="/privacy-policy">privacy policy</Link>.
              </li>
            </ul>
          </section>

          <section className="seo-section">
            <h2>Phones, install, and the tour</h2>
            <p>
              The site is a progressive web app. You can install it to a home screen, and the layout
              adapts to phones. Comparisons need a network connection. There are no push
              notifications. Signed-out visitors are offered a short tour on desktop and on phones.
            </p>
            <p>
              See <Link to="/faq#works-offline">offline use</Link>,{' '}
              <Link to="/faq#mobile-support">mobile use</Link>, and the{' '}
              <Link to="/how-it-works#guided-tour">tour</Link>.
            </p>
          </section>

          <BackToMainCTA
            title="Ready to try it?"
            description="Pick a few models, send one prompt, and compare the answers as they arrive."
            primaryButtonText="Start Comparing AI Models"
          />
        </article>
      </div>
    </div>
  )
}
