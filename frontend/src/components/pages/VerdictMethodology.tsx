/**
 * Verdict methodology page
 *
 * Explains the dev-only Verdict popover: the user's pick, a Help Me Choose
 * snapshot, this-run cost, and this-run response time.
 */

import React from 'react'
import { Link } from 'react-router-dom'

import { BackToMainCTA } from '../shared'
import './Pages.css'

export const VerdictMethodology: React.FC = () => {
  return (
    <div className="seo-page">
      <div className="seo-page-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span className="breadcrumb-separator">/</span>
          <span aria-current="page">Verdict Methodology</span>
        </nav>

        <article className="seo-page-content">
          <header className="seo-page-header">
            <h1>How Verdict Works</h1>
            <p className="seo-page-intro">
              After a comparison finishes, Verdict is a short summary of this run on CompareIntel.
              It does not pick a winner, score answer quality, or rank models in general.
            </p>
            <p className="last-updated">Last updated: November 2026</p>
          </header>

          <section className="seo-section">
            <h2>What Verdict is</h2>
            <p>
              Verdict opens under the results once at least two models have finished successfully
              and you mark a Best Response. It uses data this comparison already produced: replies
              on the page, OpenRouter usage when the provider sent it, and client timestamps. It
              does not call another model to decide which reply is better.
            </p>
          </section>

          <section className="seo-section" id="your-verdict">
            <h2>Your verdict</h2>
            <p>
              Your verdict is the Best Response you mark under a successful result card for this
              turn. One model can be selected at a time. Choosing it again clears the pick. The
              choice stays in the browser for this turn only: it is not saved, not sent to
              CompareIntel, and a follow-up prompt starts with no pick.
            </p>
            <p>
              If you have not picked one yet, <strong>Pick a best response</strong> scrolls to the
              result cards. The label is your choice for this turn. It is not a quality score.
            </p>
          </section>

          <section className="seo-section" id="popular-rating-sites">
            <h2>Popular rating sites</h2>
            <p>
              Verdict names the highest-ranked model among the models in this comparison, on the
              Help Me Choose category chosen for the prompt. The source line names that board, what
              it measures, and the date the figure was current. Models you did not compare are left
              out. That snapshot is someone else&apos;s public benchmark, not a CompareIntel ranking
              and not a count of people using CompareIntel.
            </p>
            <p>
              The server chooses the category when Verdict storage is on. A local check reads the
              prompt: code, a product comparison, current-events wording when web search can run,
              math notation, the script of the text, an attached image, or an image-generation
              request. It never assigns price or speed. If that check is unsure, a small model
              labels a short excerpt after the replies finish. That call does not score the answers.
              Change, next to the category name, lets you pick a different one. Your choice is kept
              for that conversation.
            </p>
            <p>
              If the server has not sent a category, the page falls back to a keyword match in the
              browser. If none of the compared models are on that list, Verdict says there is no
              ranking data for these models in that category. It does not switch to an overall
              ranking or to a model you did not compare. If only some of the compared models are on
              the list, Verdict names the best of those and notes which models had no data. Prompts
              that still do not match do not invent a top model. They point at Help Me Choose
              instead.
            </p>
          </section>

          <section className="seo-section" id="compareintel-users">
            <h2>CompareIntel users</h2>
            <p>
              When a category&apos;s Best Response votes have qualified, Verdict names the top-voted
              model among the models in this comparison. Votes for models outside this comparison
              are left out. A tie picks one model in a stable order. If only some of the compared
              models have vote data, Verdict names the best of those and notes which models had no
              data. Until that category qualifies, the section stays labeled benchmark-based and
              uses the same category&apos;s public rating list. If that list also has no data for
              the compared models, Verdict shows the same short no-data line.
            </p>
          </section>

          <section className="seo-section" id="cost">
            <h2>Cost (this run, via OpenRouter)</h2>
            <p>
              Cost is the USD OpenRouter reported for this CompareIntel run (<code>usage.cost</code>
              ). It is what this platform was billed for this request, not a lab measurement of the
              raw model and not a price you would see calling a provider directly.
            </p>
            <p>
              If OpenRouter did not send a cost, Verdict shows a dash rather than inventing one.
              Mock mode and some image runs often have no reported cost. When the app already has an
              OpenRouter list price per 1M tokens (from Help Me Choose Best value), that list price
              is shown separately so a dash is not a mystery.
            </p>
            <p>
              <strong>Cheapest here</strong> means the lowest reported cost among models in this
              run. Ties share the label. It is not a global or platform-independent ranking.
            </p>
          </section>

          <section className="seo-section" id="latency">
            <h2>Response time (this run)</h2>
            <p>
              Response time is end-to-end: from the request leaving CompareIntel to the finished
              reply, including OpenRouter, the model provider, and the network. It is not isolated
              model inference speed and will vary with load, region, and routing.
            </p>
            <p>
              <strong>Fastest here</strong> means the shortest measured time in this run. Ties share
              the label. It is not a ranking of how fast the model is on every platform.
            </p>
          </section>

          <section className="seo-section">
            <h2>What it claims — and does not</h2>
            <p>Verdict claims only:</p>
            <ul className="seo-list">
              <li>which successful reply you marked as the best response for this turn</li>
              <li>
                the highest-ranked model among the models in this comparison, on the category chosen
                for this prompt, with its source and as-of date
              </li>
              <li>
                when a category&apos;s Best Response votes have qualified, the top-voted model among
                the models in this comparison
              </li>
              <li>this-run cost as OpenRouter reported it</li>
              <li>this-run response time through CompareIntel and OpenRouter</li>
            </ul>
            <p>It does not claim:</p>
            <ul className="seo-list">
              <li>which answer is correct, better, or safer</li>
              <li>
                a CompareIntel vote total, a minimum pool size, or that a ranking has qualified
              </li>
              <li>a ranking of models independent of CompareIntel or OpenRouter</li>
              <li>raw model speed or a provider’s list invoice for this prompt</li>
              <li>that list price equals billed cost for this run</li>
            </ul>
          </section>

          <BackToMainCTA
            title="Run a comparison"
            description="Compare models side-by-side. After at least two succeed, open Verdict for your pick, a public rating snapshot, and this-run cost and response time."
            primaryButtonText="Start Comparing AI Models"
          />
        </article>
      </div>
    </div>
  )
}
