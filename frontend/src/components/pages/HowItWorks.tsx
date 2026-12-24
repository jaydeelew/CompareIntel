/**
 * How It Works Page Component
 * SEO-optimized guide explaining how to use CompareIntel
 */

import React, { useEffect } from 'react'
import { Link, useLocation } from 'react-router'

import { MODEL_LIMITS } from '../../config/constants'
import { BackToMainCTA } from '../shared'
import './Pages.css'

export const HowItWorks: React.FC = () => {
  const location = useLocation()

  useEffect(() => {
    const hash = location.hash.slice(1)
    if (!hash) return
    const id = setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 150)
    return () => clearTimeout(id)
  }, [location.hash])

  return (
    <div className="seo-page">
      <div className="seo-page-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span className="breadcrumb-separator">/</span>
          <span aria-current="page">How It Works</span>
        </nav>

        <article className="seo-page-content">
          <header className="seo-page-header">
            <h1>How CompareIntel Works</h1>
            <p className="seo-page-intro">
              Learn how to access and compare cutting-edge AI models side-by-side to find the best
              AI for your needs in just a few simple steps.
            </p>
          </header>

          <section className="seo-section">
            <h2>Getting Started with AI Model Comparison</h2>
            <p>
              CompareIntel makes it easy to compare AI models with a single prompt. Whether you're
              evaluating OpenAI's models against Claude, testing Gemini, or exploring alternatives
              like Llama, the platform streamlines the process.
            </p>
          </section>

          <section className="seo-section steps-section">
            <h2>Step-by-Step Guide</h2>

            <div className="step-card">
              <div className="step-number">1</div>
              <div className="step-content">
                <h3>Get Started (Account Optional)</h3>
                <p>
                  You can compare without an account. A free account raises the daily credit
                  allowance and stores history for that account. No credit card is required. If you
                  create an account, verify your email before you run a comparison. Paid plans, with
                  monthly credits and higher limits, are on the{' '}
                  <Link to="/pricing">pricing page</Link>. Open Account → Upgrade plan when checkout
                  is available. The numbers are in the <Link to="/faq#subscription-tiers">FAQ</Link>
                  .
                </p>
              </div>
            </div>

            <div className="step-card">
              <div className="step-number">2</div>
              <div className="step-content">
                <h3>Select Your AI Models</h3>
                <p>
                  Browse models from OpenAI, Anthropic, Google, Meta, Mistral, xAI, and more.
                  Unregistered and free accounts can select up to {MODEL_LIMITS.unregistered}{' '}
                  models; paid tiers allow more. Model availability varies by tier; paid subscribers
                  get the full premium catalog. Free and unregistered users can use the hide/show
                  premium models button (eye icon) in the "Select Models to Compare" header to focus
                  on models available to their tier.
                </p>
                <p>
                  <strong>Save your favorite combinations:</strong> Save the current models under a
                  name and, if you want, mark that selection as the default. Selections stay in this
                  browser. How many you can keep is in the{' '}
                  <Link to="/faq#subscription-tiers">FAQ</Link>, and the control is described on{' '}
                  <Link to="/features#saved-model-selections">Features</Link>.
                </p>
                <p>
                  <strong>Advanced settings (optional):</strong> Expand the Advanced dropdown to
                  adjust Temperature, Top P, Max output tokens, and Reasoning effort. Lower
                  temperature for code or math; cap max tokens for shorter, cheaper responses.
                </p>
                <div id="model-selection-indicators" className="seo-anchor-section">
                  <h4>Icons next to model names</h4>
                  <p>
                    <strong>Info (ⓘ):</strong> Opens details for that model—context window size, and
                    either knowledge cutoff (text models) or supported aspect ratios and image sizes
                    (image-generation models). On desktop, hover the icon next to the name; on
                    phones and tablets, tap it to open a panel at the bottom of the screen.
                  </p>
                  <p>
                    <strong>Thinking (T):</strong> Marks a thinking model. The provider may expose
                    separable reasoning in a Reasoning section while the answer streams; that
                    reasoning is not saved with your history. Responses may take longer and can use
                    more credits than comparable chat models. On touch devices, tap the T to read a
                    short explanation in the same bottom panel style as other mobile tips.
                  </p>
                </div>
              </div>
            </div>

            <div className="step-card">
              <div className="step-number">3</div>
              <div className="step-content">
                <h3>Enter Your Prompt</h3>
                <p>
                  Type your prompt or question in the input field. This is the same prompt that will
                  be sent to all selected AI models simultaneously. You can ask anything—from simple
                  questions to complex coding tasks or creative writing challenges.
                </p>
                <div id="web-search" className="seo-anchor-section">
                  <p>
                    <strong>Web search:</strong> The composer globe button defaults to{' '}
                    <strong>Auto</strong> (highlighted globe with an <strong>A</strong> badge).
                    Click or tap the globe to choose <strong>Always On</strong> (highlighted globe,
                    no badge) or <strong>Off</strong> (muted globe) before you send. Auto searches
                    when live pages would help and usually skips coding, writing, brainstorming, and
                    math. Always On makes every selected text model search first. Off answers from
                    the model&apos;s own knowledge. Image-only comparisons skip search. Signed-out
                    visitors and free accounts can use it, with no separate search fee. Details are
                    in the <Link to="/faq#web-search">FAQ</Link>. Use the info icon (ⓘ) next to a
                    model name for context window and knowledge cutoff (on desktop: hover; on
                    mobile: tap for details).
                  </p>
                </div>
                <p>
                  <strong>Attach files (optional):</strong> Drag and drop or use the file picker.
                  Supported: PDF, Word, text, code, and images (PNG, JPEG, WebP, GIF, HEIC). HEIC is
                  converted to JPEG in your browser. Document and text contents persist across
                  sessions for follow-ups. For images, select at least one vision-capable model—the
                  model list automatically filters to vision-capable models when an image is
                  attached.
                </p>
                <p>
                  <strong>Tips for effective prompts:</strong>
                </p>
                <ul>
                  <li>Be specific about what you want the AI to do</li>
                  <li>Include relevant context or constraints</li>
                  <li>Specify the format you'd like for the response</li>
                  <li>For code tasks, mention the programming language</li>
                  <li>
                    When using files, reference them in your prompt (e.g., "Summarize this document"
                    or "What are the key points in the attached file?")
                  </li>
                  <li>
                    Leave web search on Auto for most prompts. Use Always On when you want sources
                    on every answer.
                  </li>
                </ul>
              </div>
            </div>

            <div className="step-card">
              <div className="step-number">4</div>
              <div className="step-content">
                <h3>Compare Responses in Real-Time</h3>
                <p>
                  Click the "Compare" button to send your prompt to all selected models at once.
                  CompareIntel's real-time streaming shows you each model's response as it's
                  generated—no waiting for all responses to complete.
                </p>
                <p>
                  Each response appears in its own card with the model name clearly labeled. You can
                  watch multiple responses stream simultaneously and see which models respond
                  faster.
                </p>
                <p>
                  <strong>Response features include:</strong>
                </p>
                <ul>
                  <li>Syntax-highlighted code blocks for programming responses</li>
                  <li>Beautiful LaTeX rendering for mathematical equations</li>
                  <li>Full Markdown formatting with headings, lists, and emphasis</li>
                  <li>Response time metrics to compare model speed</li>
                  <li>
                    When search runs: live Searching or Reading status, a collapsible Web search
                    drawer with queries and sources, a Searched on date, and inline [1] / [2]
                    citations
                  </li>
                </ul>

                <h4>Thinking models and Reasoning</h4>
                <p>
                  Models marked with a <strong>thinking</strong> (T) badge may show a collapsible{' '}
                  <strong>Reasoning</strong> block while they stream - a separate trace from the
                  main answer when the provider sends it. That block is <strong>not saved</strong>{' '}
                  to your history; only the final answer is kept. Some models reason internally but
                  do not expose that text to CompareIntel, so you may see no Reasoning section even
                  for capable models.
                </p>

                <h4>Result card actions</h4>
                <p>
                  Each result card includes action buttons in its header. Here's what each icon
                  does:
                </p>
                <div className="result-icon-explanations">
                  <div className="result-icon-item">
                    <span className="result-icon-visual" aria-hidden>
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="2" y="3" width="20" height="14" rx="2" />
                        <path d="M8 21h8" />
                        <path d="M12 17v4" />
                      </svg>
                    </span>
                    <div className="result-icon-content">
                      <strong>Screenshot conversation</strong> — Copies a PNG screenshot of this
                      model's entire formatted conversation. If the clipboard cannot take the image,
                      the PNG downloads instead.
                    </div>
                  </div>
                  <div className="result-icon-item">
                    <span className="result-icon-visual" aria-hidden>
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    </span>
                    <div className="result-icon-content">
                      <strong>Copy raw</strong> — Copies the raw chat history (plain text/Markdown
                      source) to your clipboard. Useful for developers or when you need unformatted
                      content.
                    </div>
                  </div>
                  <div className="result-icon-item">
                    <span className="result-icon-visual" aria-hidden>
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="3" width="7" height="7" fill="currentColor" opacity="0.8" />
                        <rect x="14" y="3" width="7" height="7" />
                        <rect x="14" y="14" width="7" height="7" />
                        <rect x="3" y="14" width="7" height="7" />
                      </svg>
                    </span>
                    <div className="result-icon-content">
                      <strong>Focus on this result</strong> — Hides all other result cards so you
                      can view this model's response in full width. Use "Show All Results" to bring
                      them back.
                    </div>
                  </div>
                  <div className="result-icon-item">
                    <span className="result-icon-visual" aria-hidden>
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    </span>
                    <div className="result-icon-content">
                      <strong>Hide this result</strong> — Collapses this card from the comparison
                      view. Hidden cards can be restored with the "Show All Results" button above
                      the grid.
                    </div>
                  </div>
                  <div className="result-icon-item">
                    <span className="result-icon-visual" aria-hidden>
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M7 17L17 7" />
                        <path d="M7 7h10v10" />
                        <path d="M3 12v8a1 1 0 0 0 1 1h8" />
                      </svg>
                    </span>
                    <div className="result-icon-content">
                      <strong>Break out</strong> — Opens a new conversation with only this model,
                      carrying over the current context. Perfect when you want to continue with the
                      model that gave the best response.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="step-card">
              <div className="step-number">5</div>
              <div className="step-content">
                <h3>Continue Conversations</h3>
                <p>
                  Want to ask follow-up questions or dive deeper? You can continue the conversation
                  with all selected models. When you send a follow-up message, it goes to all models
                  in your comparison simultaneously. Each model maintains its own independent
                  conversation context (receiving only its own previous responses, not other models'
                  responses), allowing you to:
                </p>
                <ul>
                  <li>Ask follow-up questions that all models respond to simultaneously</li>
                  <li>Request modifications or improvements from each model</li>
                  <li>Test how well each model maintains context over multiple turns</li>
                  <li>Compare how different models handle follow-up questions</li>
                </ul>
                <p>
                  Your conversation history is saved, so you can return to previous sessions at any
                  time.
                </p>
                <p>
                  <strong>Want to continue with just one model?</strong> If you found a model that
                  gave a particularly good response and want to focus your conversation on just that
                  model, use the breakout feature described in Step 6 below.
                </p>
              </div>
            </div>

            <div className="step-card">
              <div className="step-number">6</div>
              <div className="step-content">
                <h3>Break Out Individual Models</h3>
                <p>
                  Found a model that stands out? Click the breakout button (↗) on any response card
                  to start a separate conversation with just that model. Your comparison context
                  carries over, and the original comparison stays in your history. You can create
                  multiple breakouts from the same comparison. Available for all users.
                </p>
              </div>
            </div>

            <div className="step-card" id="export">
              <div className="step-number">7</div>
              <div className="step-content">
                <h3>Export Your Comparisons</h3>
                <p>
                  Click "Export" above your results to save as PDF, Markdown, HTML, or JSON. All
                  formats include the prompt, model responses, metadata, and statistics. The
                  filename is auto-generated from your prompt.
                </p>
              </div>
            </div>
          </section>

          <section className="seo-section" id="share">
            <h2>Share a comparison</h2>
            <p>
              When at least one model has finished, <strong>Share</strong> above the results copies
              a public link. Anyone with the link can open a read-only page with your prompt and the
              completed answers. It is not available while a comparison is still running. Do not
              share a prompt that contains something you would not want public.
            </p>
            <p>
              Export, in step 7, downloads the same comparison as a file. The difference is also in
              the <Link to="/faq#share-comparisons">FAQ</Link>.
            </p>
          </section>

          <section className="seo-section">
            <h2>Also on the comparison page</h2>

            <h3 id="image-generation">Image generation</h3>
            <p>
              Switch the model list to <strong>Image generation models</strong>. A comparison is
              either text or image, not both. Advanced settings then show aspect ratio and size.
              Signed-out visitors can run image models that are on the unregistered tier. Other
              image models ask you to sign up. How image credits are counted is on the{' '}
              <Link to="/image-generation">image generation page</Link>.
            </p>

            <h3 id="voice-input">Voice input</h3>
            <p>
              The microphone button (<strong>Start voice input</strong>) dictates into the prompt
              box. It uses the browser&apos;s Web Speech API, which includes Chrome, Edge, and
              Safari. The browser asks for microphone permission. This types a prompt. It does not
              start a spoken conversation.
            </p>

            <h3 id="help-me-choose">Help me choose</h3>
            <p>
              Open <strong>Help me choose</strong> in the model list when you want a shortlist by
              task. The order comes from independent benchmarks, and you still pick the models.
              Image mode shows image categories. The sources are on the{' '}
              <Link to="/help-me-choose-methodology">methodology page</Link>.
            </p>

            <h3 id="guided-tour">Guided tour</h3>
            <p>
              The first time you visit while signed out, a welcome dialog offers a short tour. It
              runs on phones and on desktop and covers a comparison, a follow-up, history, and
              saving a selection. You can skip it. After you dismiss it, it is not listed in the
              account menu. This page is the written version.
            </p>
          </section>

          <section className="seo-section">
            <h2>Use Cases for AI Model Comparison</h2>

            <div className="use-case-grid">
              <div className="use-case-card">
                <h3>🖥️ Code Generation</h3>
                <p>
                  Compare how different AI models write code. Test them on algorithm implementation,
                  debugging tasks, or generating boilerplate code. See which models produce cleaner,
                  more efficient, or more correctly formatted code for your preferred programming
                  language.
                </p>
              </div>

              <div className="use-case-card">
                <h3>📝 Content Writing</h3>
                <p>
                  Evaluate AI models for blog posts, marketing copy, technical documentation, or
                  creative writing. Compare tone, style, accuracy, and creativity across different
                  models to find the best fit for your content needs.
                </p>
              </div>

              <div className="use-case-card">
                <h3>🔢 Mathematical Problems</h3>
                <p>
                  Test mathematical reasoning capabilities with equations, proofs, and word
                  problems. CompareIntel's LaTeX rendering displays mathematical notation
                  beautifully, making it easy to verify accuracy.
                </p>
              </div>

              <div className="use-case-card">
                <h3>🎓 Educational Content</h3>
                <p>
                  Find the best AI for explaining complex topics, creating study materials, or
                  answering student questions. Compare how well different models break down concepts
                  and adjust to different learning levels.
                </p>
              </div>

              <div className="use-case-card">
                <h3>📊 Data Analysis</h3>
                <p>
                  Compare AI models on data interpretation, statistical analysis, and generating
                  insights from information. See which models provide the most accurate and
                  actionable analysis.
                </p>
              </div>

              <div className="use-case-card">
                <h3>🌐 Translation & Languages</h3>
                <p>
                  Test multilingual capabilities by comparing translations, language understanding,
                  and content generation in different languages. Some models excel in specific
                  language pairs or regions.
                </p>
              </div>

              <div className="use-case-card">
                <h3>🔍 Real-Time Information</h3>
                <p>
                  Leave search on Auto, or set Always On, to compare how models gather and
                  synthesize live pages. Useful for news, reviews, product comparisons, recent docs,
                  weather, prices, and other facts that change after a model&apos;s training cutoff.
                </p>
              </div>

              <div className="use-case-card">
                <h3>🖼️ Image Analysis</h3>
                <p>
                  Attach images (PNG, JPEG, WebP, GIF, HEIC) and compare how vision-capable models
                  interpret them. Describe photos, analyze diagrams, extract text from screenshots,
                  or ask questions about visual content. The model selector automatically filters to
                  vision-capable models when an image is attached.
                </p>
              </div>
            </div>
          </section>

          <section className="seo-section">
            <h2>Understanding Your Results</h2>
            <p>
              When comparing AI model responses, consider these factors to determine which model
              best suits your needs:
            </p>
            <ul className="seo-list">
              <li>
                <strong>Accuracy:</strong> Does the response correctly answer your question or
                complete the task? Check facts, code correctness, and logical reasoning.
              </li>
              <li>
                <strong>Completeness:</strong> Does the model fully address all aspects of your
                prompt, or does it miss important details?
              </li>
              <li>
                <strong>Clarity:</strong> Is the response well-organized and easy to understand?
                Good formatting and structure matter.
              </li>
              <li>
                <strong>Speed:</strong> For time-sensitive applications, response time can be a
                deciding factor. Some models are significantly faster than others.
              </li>
              <li>
                <strong>Style:</strong> Different models have different "voices." Some are more
                conversational, others more formal or technical.
              </li>
              <li>
                <strong>Cost-effectiveness:</strong> Consider whether a less expensive model meets
                your needs just as well as a premium one.
              </li>
            </ul>
          </section>

          <section className="seo-section">
            <h2>Tips for Effective Comparisons</h2>
            <ol className="seo-list numbered">
              <li>
                <strong>Use realistic prompts:</strong> Test models with the actual types of tasks
                you need them for, not just simple examples.
              </li>
              <li>
                <strong>Try multiple prompts:</strong> A model that excels at one task may not be
                the best for another. Test a variety of scenarios.
              </li>
              <li>
                <strong>Consider edge cases:</strong> Test how models handle unusual inputs,
                ambiguous questions, or complex requirements.
              </li>
              <li>
                <strong>Evaluate follow-up quality:</strong> Use multi-turn conversations to see how
                well models maintain context and improve their responses.
              </li>
              <li>
                <strong>Compare similar model sizes:</strong> For fair comparisons, consider
                grouping models by capability tier (e.g., flagship vs. efficient models).
              </li>
            </ol>
          </section>

          <BackToMainCTA
            title="Ready to Put This Into Action?"
            description="Now that you know how CompareIntel works, it's time to try it yourself! Start comparing AI models in minutes and discover which one works best for your needs."
            primaryButtonText="Start Comparing AI Models"
          />
        </article>
      </div>
    </div>
  )
}
