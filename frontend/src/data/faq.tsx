import React from 'react'
import { Link } from 'react-router'

import {
  DAILY_CREDIT_LIMITS,
  HISTORY_ENTRY_LIMITS,
  MAX_INPUT_DATA_CHARS,
  MODEL_LIMITS,
  MONTHLY_CREDIT_ALLOCATIONS,
  OVERAGE_USD_PER_CREDIT,
  SAVED_MODEL_SELECTION_LIMITS,
} from '../config/constants'

export interface FAQItemData {
  id: string
  question: string
  answer: React.ReactNode
}

export const faqData: FAQItemData[] = [
  {
    id: 'what-is-ai',
    question: 'What is AI and how does it work?',
    answer: (
      <>
        <p>
          <strong>Artificial Intelligence (AI)</strong> refers to computer systems designed to
          perform tasks that typically require human intelligence. Modern AI assistants like
          ChatGPT, Claude, and Gemini are powered by <strong>Large Language Models (LLMs)</strong>—
          sophisticated programs trained on massive amounts of text to understand and generate
          human-like responses. These models are continuously evolving, with new versions released
          regularly.
        </p>
        <p>
          When you type a question, the AI doesn't "think" like a human. Instead, it predicts the
          most likely helpful response based on patterns it learned during training. The result is a
          conversational experience that can help with writing, coding, research, creative projects,
          and much more.
        </p>
      </>
    ),
  },
  {
    id: 'why-different-answers',
    question:
      'I asked the same question to three models and got completely different answers. Is that normal?',
    answer: (
      <>
        <p>
          Yes, that's completely normal and actually one of the main reasons CompareIntel exists!
          Different AI models are trained on different data, use different architectures, and have
          different "personalities" built in by their creators.
        </p>
        <p>
          Think of it like asking three different experts the same question—you'd expect some
          variation in their responses based on their backgrounds and perspectives. Some differences
          you might notice:
        </p>
        <ul>
          <li>
            <strong>Writing style:</strong> Claude tends to be more conversational and nuanced,
            while GPT models are often more direct
          </li>
          <li>
            <strong>Level of detail:</strong> Some models give concise answers while others provide
            comprehensive explanations
          </li>
          <li>
            <strong>Approach to problems:</strong> For coding questions, different models might
            suggest different (but equally valid) solutions
          </li>
          <li>
            <strong>Caution level:</strong> Some models are more conservative about uncertain topics
            while others are more willing to speculate
          </li>
        </ul>
        <p>
          This variation is exactly why comparing models is so valuable—you can find the one that
          best matches your preferences and needs for each type of task.
        </p>
      </>
    ),
  },
  {
    id: 'what-is-context-window',
    question: 'What is a "context window" and why does it matter?',
    answer: (
      <>
        <p>
          A <strong>context window</strong> is like an AI's short-term memory—it's the maximum
          amount of text the model can "see" and remember during a conversation. This includes
          everything: your questions, the AI's responses, and any documents you share.
        </p>
        <p>
          Context windows are measured in "tokens" (roughly ¾ of a word). Here's what different
          sizes mean:
        </p>
        <ul>
          <li>
            <strong>8K tokens (~6,000 words):</strong> Good for short conversations and quick
            questions
          </li>
          <li>
            <strong>32K tokens (~24,000 words):</strong> Can handle longer documents or extended
            conversations
          </li>
          <li>
            <strong>128K+ tokens (~100,000 words):</strong> Can process entire books or very long
            documents at once
          </li>
        </ul>
        <p>
          <strong>Why it matters:</strong> If your conversation exceeds the context window, the AI
          will "forget" the earliest parts. Models with larger context windows are better for
          analyzing long documents or having extended conversations.
        </p>
      </>
    ),
  },
  {
    id: 'what-is-knowledge-cutoff',
    question: 'What is a "knowledge cutoff" date?',
    answer: (
      <>
        <p>
          The <strong>knowledge cutoff</strong> is the date when an AI model's training data ends.
          The model doesn't inherently "know" about events, discoveries, or changes that happened
          after this date.
        </p>
        <p>
          For example, if a model has a knowledge cutoff of January 2024, it won't know about news
          from March 2024 unless <strong>web search</strong> runs and looks up current information.
        </p>
        <p>
          <strong>Tip:</strong> On CompareIntel, hover over the info icon (ⓘ) next to any model name
          to see its knowledge cutoff date. Leave web search on <strong>Auto</strong> (the default)
          or set <strong>Always On</strong> for questions that need newer facts. See{' '}
          <a href="#web-search">What is web search and how does it work?</a>
        </p>
      </>
    ),
  },
  {
    id: 'why-different-models',
    question: 'Why are there so many AI models? How do I choose?',
    answer: (
      <>
        <p>
          Different AI companies (called "providers") create their own models, each with unique
          strengths, training approaches, and personalities. Think of it like cars—there are many
          brands, and each has different features and performance characteristics.
        </p>
        <p>
          <strong>Common providers and their models:</strong>
        </p>
        <ul>
          <li>
            <strong>OpenAI:</strong> GPT series and reasoning models — Known for versatility and
            strong general performance
          </li>
          <li>
            <strong>Anthropic:</strong> Claude family (Haiku, Sonnet, Opus) — Known for nuanced
            writing and following instructions carefully
          </li>
          <li>
            <strong>Google:</strong> Gemini family — Known for strong reasoning and multimodal
            capabilities
          </li>
          <li>
            <strong>Meta:</strong> Llama models — Open-source models that run on various platforms
          </li>
        </ul>
        <p>
          <strong>That's why CompareIntel exists!</strong> Instead of guessing which model is best
          for your task, you can ask the same question to multiple models and see which one gives
          you the best answer.
        </p>
      </>
    ),
  },
  {
    id: 'what-are-tokens',
    question: 'What are "tokens" and why do they affect my usage?',
    answer: (
      <>
        <p>
          <strong>Tokens</strong> are the fundamental units AI models use to process text. Think of
          tokens as pieces of words—a token is roughly equivalent to ¾ of a word in English. For
          reference:
        </p>
        <ul>
          <li>"Hello" = 1 token</li>
          <li>"Hello, how are you today?" ≈ 6 tokens</li>
          <li>"Artificial intelligence" = 2–3 tokens</li>
          <li>A typical paragraph ≈ 75–100 tokens</li>
        </ul>
        <p>
          <strong>Input vs. output tokens:</strong> The text you send is <em>input</em>. The
          model&apos;s reply is <em>output</em>. Credits follow what the provider charges for that
          request, which is usually higher for a long reply or a more expensive model. A few models
          without a published price still use an older estimate that counts output tokens more
          heavily, so a request is never treated as free by accident.
        </p>
        <p>
          The full method is in <a href="#credits-system">How does the credits system work?</a>
        </p>
      </>
    ),
  },
  {
    id: 'can-ai-be-wrong',
    question: 'Can AI be wrong? What are "hallucinations"?',
    answer: (
      <>
        <p>
          <strong>Yes, AI can be wrong.</strong> AI models don't truly "know" facts—they predict
          likely responses based on patterns in their training data. This means they can sometimes
          generate information that sounds convincing but is actually incorrect.
        </p>
        <p>
          This phenomenon is called <strong>"hallucination"</strong>—when an AI confidently states
          something that isn't true. For example, an AI might cite a research paper that doesn't
          exist or give you incorrect historical dates.
        </p>
        <p>
          <strong>Best practices:</strong>
        </p>
        <ul>
          <li>
            <strong>Verify important information</strong> from authoritative sources, especially for
            medical, legal, or financial topics
          </li>
          <li>
            <strong>Use web search</strong> (Auto or Always On) when you need current or factual
            information
          </li>
          <li>
            <strong>Compare multiple models</strong>—if they all agree, the information is more
            likely to be accurate
          </li>
          <li>
            <strong>Ask for sources</strong>—though AI might still make up citations, it can help
            you identify what to verify
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'how-accurate',
    question: "How do I know if an AI's answer is actually correct?",
    answer: (
      <>
        <p>
          This is one of the most important questions to ask! AI models are incredibly capable, but
          they're not infallible. Here's how to evaluate accuracy:
        </p>
        <ul>
          <li>
            <strong>Compare across models:</strong> If multiple models give the same answer, it's
            more likely to be correct. This is one of the biggest advantages of CompareIntel
          </li>
          <li>
            <strong>Check for confidence:</strong> Models that hedge their answers ("I think," "It's
            possible that") may be less certain—which can actually be a good sign of honesty
          </li>
          <li>
            <strong>Use web search:</strong> Auto or Always On helps models ground factual answers
            in current sources
          </li>
          <li>
            <strong>Cross-reference important info:</strong> For anything consequential (medical,
            legal, financial), always verify with authoritative sources
          </li>
          <li>
            <strong>Ask for reasoning:</strong> Request that the model explain its logic—flawed
            reasoning is often easier to spot than a wrong answer
          </li>
        </ul>
        <p>
          Remember: AI is a powerful tool, but it works best when you treat it as a knowledgeable
          assistant rather than an infallible oracle.
        </p>
      </>
    ),
  },
  {
    id: 'gpt-vs-claude',
    question: "What's the difference between GPT and Claude? Which one should I use?",
    answer: (
      <>
        <p>
          GPT (from OpenAI) and Claude (from Anthropic) are two of the most popular AI model
          families, and they have different strengths:
        </p>
        <p>
          <strong>GPT models (OpenAI):</strong>
        </p>
        <ul>
          <li>Generally excellent at a wide range of tasks</li>
          <li>Strong at following complex instructions and coding</li>
          <li>Reasoning models (o1, o3) are particularly good at math and logic</li>
          <li>Very widely used, so lots of community knowledge available</li>
        </ul>
        <p>
          <strong>Claude models (Anthropic):</strong>
        </p>
        <ul>
          <li>Often praised for more natural, nuanced writing</li>
          <li>Tends to be more careful and less likely to make things up</li>
          <li>Generally better at following complex, multi-part instructions</li>
          <li>Strong at analysis and maintaining consistency in long conversations</li>
        </ul>
        <p>
          <strong>The honest answer:</strong> The "best" model depends on your specific task. That's
          exactly why CompareIntel exists—you can test both on your actual prompts and see which one
          works better for you. Many users find they prefer different models for different tasks.
        </p>
      </>
    ),
  },
  {
    id: 'what-is-compareintel',
    question: 'What is CompareIntel?',
    answer: (
      <p>
        CompareIntel is an AI model comparison platform that gives you access to the latest and
        greatest artificial intelligence models available. We continuously update our platform as
        new models are released, allowing you to test and compare responses from cutting-edge AI
        models side-by-side. You can send the same prompt to multiple models simultaneously and see
        how each one responds, making it easy to evaluate which AI model works best for your
        specific needs.
      </p>
    ),
  },
  {
    id: 'how-many-models',
    question: 'How many AI models can I compare?',
    answer: (
      <>
        <p>
          CompareIntel provides access to the latest AI models from leading providers including
          OpenAI, Anthropic, Google, Meta, Mistral AI, xAI, and many more. We continuously add new
          models as they're released, so you always have access to the newest AI technology.
        </p>
        <p>
          How many you can run at once depends on your tier. The numbers are in{' '}
          <a href="#models-per-comparison">How many models can I compare at once?</a> Free and
          unregistered visitors use the models included on those tiers. Paid plans add the premium
          catalog. Prices are on the <Link to="/pricing">pricing page</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'is-it-free',
    question: 'Is CompareIntel free to use?',
    answer: (
      <>
        <p>
          Yes. <strong>Unregistered visitors</strong> can try the product with{' '}
          {DAILY_CREDIT_LIMITS.unregistered} credits per day, no account required. A{' '}
          <strong>free account</strong> provides {DAILY_CREDIT_LIMITS.free} credits per day. No
          credit card is required to sign up.
        </p>
        <p>
          <strong>Paid plans</strong> (Starter, Starter+, Pro, Pro+) add a monthly credit pool, more
          models per comparison, and optional pay-as-you-go usage after the pool (see{' '}
          <Link to="/faq#pay-as-you-go-overages">pay-as-you-go overages</Link>). Prices are on the{' '}
          <Link to="/pricing">pricing page</Link>. The limit table is in{' '}
          <a href="#subscription-tiers">subscription tiers</a>. Subscribe from the account menu
          (Upgrade plan) when checkout is available.
        </p>
      </>
    ),
  },
  {
    id: 'run-out-of-credits',
    question: 'What happens if I run out of credits in the middle of a comparison?',
    answer: (
      <>
        <p>
          If you don't have enough credits to complete a comparison, CompareIntel will let you know
          before you send your prompt. The system calculates the estimated cost based on your prompt
          length and number of models selected, and will warn you if you're running low.
        </p>
        <p>
          <strong>If you run out mid-comparison:</strong> In the rare case where a response is
          longer than expected and you run out of credits, you won't be charged for responses that
          couldn't complete. The partial responses you've received will still be visible.
        </p>
        <p>
          <strong>What you can do:</strong>
        </p>
        <ul>
          <li>
            <strong>Wait for reset:</strong> Free tier credits reset daily at midnight in your local
            timezone
          </li>
          <li>
            <strong>Use fewer models:</strong> Compare fewer models at once to use fewer credits per
            comparison
          </li>
          <li>
            <strong>Paid plans and overages:</strong> Larger monthly pools; if you are on a paid
            plan you can enable optional pay-as-you-go overages in{' '}
            <strong>Account → Settings → Billing &amp; Overages</strong> (not a prepaid credit
            pack). See <Link to="/faq#pay-as-you-go-overages">how overages work</Link>.
          </li>
          <li>
            <strong>Shorter prompts:</strong> More concise prompts use fewer input tokens
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'worth-paying',
    question: 'Is it worth paying for a subscription? The free tier seems pretty good.',
    answer: (
      <>
        <p>
          The free tier is genuinely useful for many users! Whether upgrading is worth it depends on
          how you use CompareIntel:
        </p>
        <p>
          <strong>Free tier might be enough if you:</strong>
        </p>
        <ul>
          <li>Use AI occasionally for quick questions</li>
          <li>Are happy comparing 3 models at a time</li>
          <li>Don't need access to premium/frontier models</li>
          <li>100 credits per day covers your usage</li>
        </ul>
        <p>
          <strong>Consider upgrading if you:</strong>
        </p>
        <ul>
          <li>Use AI daily for work or research</li>
          <li>Want to compare more models simultaneously (up to 12 on Pro+)</li>
          <li>Need access to the latest premium models like GPT-5, Claude Opus, etc.</li>
          <li>Run out of daily credits regularly</li>
          <li>Need to save more conversations for reference</li>
        </ul>
        <p>
          <strong>Our suggestion:</strong> Start with the free tier to see how you use CompareIntel.
          If you find yourself hitting limits or wanting premium models, then consider upgrading.
          There's no pressure—the free tier is genuinely capable.
        </p>
      </>
    ),
  },
  {
    id: 'how-does-it-work',
    question: 'How does CompareIntel work?',
    answer: (
      <>
        <p>
          Pick the models, write one prompt, and send it to all of them. Answers stream in side by
          side. You can attach files, choose a web search mode, dictate with the microphone, follow
          up, and export or share the result. You can start without an account.
        </p>
        <p>
          The full walkthrough is on <Link to="/how-it-works">How it works</Link>. File types are in{' '}
          <a href="#file-attachments">Can I attach files?</a> Sharing is in{' '}
          <a href="#share-comparisons">Can I share my comparison results?</a>
        </p>
      </>
    ),
  },
  {
    id: 'guided-tour',
    question: 'Is there a tour of the product?',
    answer: (
      <p>
        The first time you visit while signed out, CompareIntel offers a short tour. It runs on
        phones and on desktop, and it covers running a comparison, following up, history, and saving
        a model selection. You can skip it. It is not offered again from the account menu after you
        dismiss it. The written version is <Link to="/how-it-works">How it works</Link>, including
        the <Link to="/how-it-works#guided-tour">tour note</Link>.
      </p>
    ),
  },
  {
    id: 'what-can-i-compare',
    question: 'What types of tasks can I compare AI models on?',
    answer: (
      <>
        <p>You can compare AI models on virtually any text-based task, including:</p>
        <ul>
          <li>
            <strong>Image Analysis:</strong> Attach images (PNG, JPEG, WebP, GIF, HEIC) and ask
            vision-capable models to describe them, extract text, analyze diagrams, or answer
            questions about visual content
          </li>
          <li>
            <strong>Code Generation:</strong> Compare how different models write code in Python,
            JavaScript, TypeScript, Java, and other languages
          </li>
          <li>
            <strong>Writing & Content:</strong> Evaluate creative writing, blog posts, marketing
            copy, and technical documentation
          </li>
          <li>
            <strong>Mathematical Problems:</strong> Test mathematical reasoning with full LaTeX
            equation rendering
          </li>
          <li>
            <strong>Analysis & Reasoning:</strong> Compare analytical capabilities on complex
            problems
          </li>
          <li>
            <strong>Q&A and Research:</strong> Evaluate accuracy and depth of responses to factual
            questions
          </li>
          <li>
            <strong>Summarization:</strong> See how different models summarize long documents
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'latex-support',
    question: 'Does CompareIntel support mathematical equations?',
    answer: (
      <p>
        Yes! CompareIntel fully supports LaTeX mathematical notation. When AI models include
        mathematical equations in their responses, they are rendered beautifully using
        professional-quality formatting. This includes both inline equations and display-mode block
        equations, making CompareIntel ideal for STEM-related comparisons.
      </p>
    ),
  },
  {
    id: 'code-highlighting',
    question: 'Is code syntax highlighting supported?',
    answer: (
      <p>
        Absolutely. CompareIntel renders code blocks with syntax highlighting for over 100
        programming languages. This makes it easy to read and compare code generated by different AI
        models. Supported languages include Python, JavaScript, TypeScript, Java, C++, Rust, Go,
        Ruby, PHP, Swift, Kotlin, and many more.
      </p>
    ),
  },
  {
    id: 'conversation-history',
    question: 'Can I have multi-turn conversations with AI models?',
    answer: (
      <p>
        Yes, CompareIntel supports multi-turn conversations. After receiving initial responses, you
        can ask follow-up questions that are sent to all selected models simultaneously. Each model
        maintains its own conversation history (seeing only its own previous responses), allowing
        you to build on previous interactions and test how well each model handles context over
        extended conversations. This is great for comparing how different models maintain context
        and respond to follow-up questions.
      </p>
    ),
  },
  {
    id: 'breakout-conversations',
    question: 'What are breakout conversations and how do they work?',
    answer: (
      <>
        <p>
          Breakout conversations allow you to continue a conversation with just one model from a
          multi-model comparison. This is perfect when you've compared multiple models and found one
          that particularly stands out.
        </p>
        <p>
          <strong>How to use breakout conversations:</strong>
        </p>
        <ul>
          <li>
            During any multi-model comparison, look for the breakout button (↗) in the top-right
            corner of each model's response card
          </li>
          <li>
            Click the breakout button on the model you want to continue with—this instantly creates
            a new, separate conversation with just that model
          </li>
          <li>
            The breakout conversation includes all previous messages from the original comparison
            (both your prompts and that model's responses), so you can continue seamlessly without
            losing context
          </li>
          <li>
            The breakout conversation is completely independent—you can continue chatting with that
            model while the original multi-model comparison remains intact in your history
          </li>
        </ul>
        <p>
          <strong>Key benefits:</strong>
        </p>
        <ul>
          <li>Focus your conversation on the model that's working best for your specific needs</li>
          <li>
            Create multiple breakout conversations from the same comparison, even with the same
            model, to explore different conversation paths
          </li>
          <li>
            Easily identify breakout conversations in your history—they appear with a special badge
            (↗)
          </li>
          <li>Available for both registered and unregistered users</li>
        </ul>
        <p>
          <strong>Example:</strong> You compare models from OpenAI, Anthropic, and Google on a
          coding problem. One gives the best solution, so you break out with that model to ask
          follow-up questions about optimization. The original comparison stays in your history for
          reference.
        </p>
      </>
    ),
  },
  {
    id: 'export-comparisons',
    question: 'Can I export my comparisons?',
    answer: (
      <>
        <p>Yes! CompareIntel offers multiple export options to save and share your comparisons:</p>
        <ul>
          <li>
            <strong>PDF Export:</strong> Generate a professional PDF document with all model
            responses, perfect for sharing, printing, or archiving. Includes proper formatting for
            code blocks, LaTeX equations, and markdown content.
          </li>
          <li>
            <strong>Markdown Export:</strong> Export your comparison as a Markdown file (.md) that
            preserves all formatting. Ideal for documentation, note-taking apps, or version control
            systems. Includes user and assistant message indicators for easy reading.
          </li>
          <li>
            <strong>HTML Export:</strong> Create a standalone HTML file that can be opened in any
            browser or shared via email. Includes all styling and formatting for a complete viewing
            experience.
          </li>
          <li>
            <strong>JSON Export:</strong> Export raw data in JSON format for developers or API
            integration. Includes all conversation data, model metadata, and comparison statistics.
          </li>
        </ul>
        <p>
          All export formats include the original prompt, all model responses, model metadata (name
          and provider), response statistics, and comparison metadata. To export, simply click the
          "Export" button above your comparison results and select your preferred format. The
          filename is automatically generated from your prompt for easy identification.
        </p>
      </>
    ),
  },
  {
    id: 'file-attachments',
    question: 'Can I attach files to my comparisons?',
    answer: (
      <>
        <p>
          Yes! CompareIntel supports file attachments, allowing you to include documents, code
          files, text files, and images in your comparisons. You can attach files in two ways:
        </p>
        <ul>
          <li>
            <strong>Drag and drop:</strong> Simply drag files from your computer onto the input area
          </li>
          <li>
            <strong>File picker:</strong> Click the file attachment button to browse and select
            files
          </li>
        </ul>
        <p>
          Supported file formats include PDF documents, Word documents (.docx, .doc), text files,
          code files, markdown files, and images (PNG, JPEG, WebP, GIF, HEIC). HEIC uploads are
          converted to JPEG in the browser before they are sent to vision models. You can attach
          multiple files to a single comparison and arrange them in any order with your text.
          Document and text contents are automatically extracted and included when sending your
          prompt to the AI models.
        </p>
        <p>
          <strong>Image upload:</strong> When you attach an image, CompareIntel filters the model
          list to show only vision-capable models that can interpret images. You must select at
          least one vision-capable model to process your image. Use images for tasks like describing
          photos, analyzing diagrams, extracting text from screenshots, or asking questions about
          visual content.
        </p>
        <p>
          <strong>Persistent file context:</strong> Attached files persist across conversation
          sessions, so you can close your browser and return later to ask follow-up questions about
          your documents. The file contents remain available for the models to reference in
          subsequent conversation turns.
        </p>
      </>
    ),
  },
  {
    id: 'voice-input',
    question: 'Can I dictate a prompt?',
    answer: (
      <p>
        Yes, in browsers that support the Web Speech API, including Chrome, Edge, and Safari. Use
        the microphone button in the composer (<strong>Start voice input</strong>). Speech is turned
        into text in the prompt box. It is not a separate voice conversation. The browser will ask
        for microphone permission. The same control is described in{' '}
        <Link to="/how-it-works#voice-input">How it works</Link>.
      </p>
    ),
  },
  {
    id: 'data-security',
    question: 'Is my data secure on CompareIntel?',
    answer: (
      <>
        <p>
          Yes, we take data security seriously. CompareIntel implements several security measures:
        </p>
        <ul>
          <li>All data is transmitted over HTTPS with TLS/SSL encryption</li>
          <li>Secure authentication protects your account</li>
          <li>Rate limiting prevents abuse</li>
          <li>Clear data retention policies give you control over your information</li>
        </ul>
        <p>
          For more details, please review our <Link to="/privacy-policy">Privacy Policy</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'is-compareintel-open-source',
    question: 'Is CompareIntel open source?',
    answer: (
      <p>
        Yes. CompareIntel's code is public on{' '}
        <a href="https://github.com/jaydeelew/CompareIntel" rel="noopener noreferrer">
          GitHub
        </a>{' '}
        under the GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later), so anyone can
        read how it handles prompts, accounts, and stored data.
      </p>
    ),
  },
  {
    id: 'conversation-private',
    question: 'Can anyone else see my conversations? Is my data private?',
    answer: (
      <>
        <p>Your conversations are private. Here's how your data is handled:</p>
        <ul>
          <li>
            <strong>Your conversations are not shared</strong> with other CompareIntel users
          </li>
          <li>
            <strong>We don't sell your data</strong> or use it for advertising
          </li>
          <li>
            <strong>Conversations are sent to AI providers</strong> (like OpenAI, Anthropic, Google)
            to generate responses—this is necessary for the service to work
          </li>
          <li>
            <strong>You can delete your conversations</strong> at any time from your history
          </li>
          <li>
            <strong>For anonymous users:</strong> Conversations are stored locally in your browser,
            not on our servers
          </li>
        </ul>
        <p>
          <strong>Important note:</strong> While your data is private from other users, the AI
          providers may retain conversation data according to their own policies. If you're working
          with sensitive information, please review the privacy policies of the specific AI
          providers you're using.
        </p>
        <p>
          For full details, see our <Link to="/privacy-policy">Privacy Policy</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'delete-account',
    question: 'What happens to my data if I delete my account?',
    answer: (
      <>
        <p>If you delete your account:</p>
        <ul>
          <li>Your account credentials are permanently deleted</li>
          <li>Your saved conversations are deleted from our servers</li>
          <li>Your model presets and settings are removed</li>
        </ul>
        <p>
          <strong>Note:</strong> Conversations that were sent to AI providers (OpenAI, Anthropic,
          etc.) may be retained by those providers according to their data policies—this is outside
          our control.
        </p>
        <p>
          To delete your account, open the account menu, choose Settings, and use{' '}
          <strong>Delete account</strong> in the Danger Zone. Deletion is permanent. You confirm by
          typing DELETE or your email address. A verified email is required. Settings can still{' '}
          <strong>delete comparison history</strong> without deleting the account.
        </p>
        <p>
          Deleting a paid account cancels the Stripe subscription immediately. The rest of the
          billing period is forfeited with no prorated refund. Downgrading to the free plan instead
          keeps the plan until the period ends. Use <strong>Manage billing</strong> in the
          confirmation dialog for that downgrade. Pay-as-you-go is turned off, and overage you have
          already used is billed on that cancellation. There is no separate refund or credit. See{' '}
          <a href="#cancellation-and-refunds">cancellation and refunds</a>.
        </p>
        <p>
          If you need help, email{' '}
          <a href="mailto:support@compareintel.com">support@compareintel.com</a>.
        </p>
      </>
    ),
  },
  {
    id: 'cancellation-and-refunds',
    question: 'How do I cancel a paid plan, and can I get a refund?',
    answer: (
      <>
        <p>
          Deleting a paid account cancels the Stripe subscription immediately. The rest of the
          billing period is forfeited with no prorated refund. Downgrading to the free plan instead
          keeps the plan until the period ends.
        </p>
        <p>
          Open the account menu and use <strong>Manage billing</strong> to downgrade in the Stripe
          Customer Portal. That keeps the plan you already paid for until the billing period ends.
          Deleting the account from Settings does not do that: it cancels Stripe immediately, turns
          off pay-as-you-go, and bills overage you have already used. CompareIntel does not issue a
          prorated refund or account credit for the unused days.
        </p>
        <p>
          If Stripe cannot cancel the subscription, the account stays in place so you are not
          deleted while a charge can still go through. The same rules are in{' '}
          <Link to="/terms-of-service#cancellation-and-refunds">
            section 13 of the Terms of Service
          </Link>
          . Email <a href="mailto:support@compareintel.com">support@compareintel.com</a> if you need
          help.
        </p>
      </>
    ),
  },
  {
    id: 'use-for-work',
    question: 'Can I use CompareIntel for work? Is it okay for business use?',
    answer: (
      <>
        <p>
          Yes. You may use CompareIntel, and the text and images it produces, for personal use and
          for commercial or business use. The limits are in{' '}
          <Link to="/terms-of-service#use-license">section 2 of the Terms of Service</Link>. You may
          not resell, sublicense, or white-label the service, scrape it, or use bots or other
          automated access outside the app and browser extension. Do not get around rate or credit
          limits, and do not use it in a way that breaks the law or a model provider's usage
          policies.
        </p>
        <p>People use it for work in a few common ways:</p>
        <ul>
          <li>
            <strong>Developers:</strong> Compare how different models generate code, debug errors,
            or explain technical concepts
          </li>
          <li>
            <strong>Writers and marketers:</strong> Test which AI writes the best copy for your
            brand voice
          </li>
          <li>
            <strong>Researchers:</strong> Evaluate AI capabilities for academic or business research
          </li>
          <li>
            <strong>Business analysts:</strong> Compare how models summarize documents or analyze
            data
          </li>
          <li>
            <strong>Teams evaluating AI tools:</strong> Make data-driven decisions about which AI to
            adopt
          </li>
        </ul>
        <p>
          Be mindful of sharing confidential business information with AI models. Heavier use fits
          the higher plans on the <Link to="/pricing">pricing page</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'comparing-models',
    question: 'Which AI model is best?',
    answer: (
      <p>
        The "best" AI model depends entirely on your specific use case. OpenAI's GPT models,
        Anthropic's Claude, Google's Gemini, and other leading models each have different strengths.
        Some excel at creative writing, others at code generation, analysis, or following complex
        instructions. The best way to determine which model works better for your needs is to
        compare them directly on CompareIntel with your actual prompts and tasks.
      </p>
    ),
  },
  {
    id: 'help-me-choose',
    question: 'What is Help me choose?',
    answer: (
      <>
        <p>
          Help me choose is a panel in the model list. It groups models by task, such as writing or
          code, and orders them using independent benchmarks rather than the providers&apos; own
          claims. You still decide which models to run. In image mode the panel focuses on image
          models.
        </p>
        <p>
          How to open it is in <Link to="/how-it-works#help-me-choose">How it works</Link>. The
          sources and the method are on the{' '}
          <Link to="/help-me-choose-methodology">methodology page</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'thinking-models-reasoning',
    question:
      'What does the thinking (T) label mean, and what is the Reasoning section in a response?',
    answer: (
      <>
        <p>
          The <strong>thinking</strong> indicator (T badge) marks models where CompareIntel can
          receive <strong>separable reasoning</strong> in the live stream: extra text the provider
          sends in addition to the main answer. When present, it appears in a collapsible{' '}
          <strong>Reasoning</strong> section on the result card while the model is responding.
        </p>
        <p>
          <strong>Reasoning is not saved</strong> with your conversation—only the main answer is
          stored in history. It is for reviewing how the model worked through the problem during
          that run only.
        </p>
        <p>
          Some models still perform extended internal reasoning but <strong>do not output</strong>{' '}
          that process to CompareIntel. You may get a strong answer with no Reasoning block. The
          thinking label reflects models that expose that stream to our UI, not every model that
          thinks internally without showing it.
        </p>
      </>
    ),
  },
  {
    id: 'api-access',
    question: 'Does CompareIntel have an API?',
    answer: (
      <p>
        CompareIntel is currently available as a web application. We use a unified API backend that
        connects to multiple AI providers, but direct API access for external applications is not
        currently offered. The web interface provides the full comparison experience with all
        features including real-time streaming and rich rendering.
      </p>
    ),
  },
  {
    id: 'mobile-support',
    question: 'Can I use CompareIntel on mobile devices?',
    answer: (
      <p>
        Yes! CompareIntel is built as a Progressive Web App (PWA) and is fully responsive, working
        on smartphones and tablets as well as desktop computers. You can even install it on your
        device's home screen for quick access. The interface adapts to your screen size while
        maintaining full functionality.
      </p>
    ),
  },
  {
    id: 'works-offline',
    question: 'Does CompareIntel work offline?',
    answer: (
      <p>
        No, CompareIntel requires an internet connection to function. AI models run on remote
        servers, and your prompts need to be sent to these servers to generate responses. However,
        your conversation history (for registered users) is saved in the cloud, so you can access
        your previous conversations from any device once you're back online. Anonymous users'
        history is stored locally in their browser.
      </p>
    ),
  },
  {
    id: 'model-updates',
    question: 'How often are new AI models added?',
    answer: (
      <p>
        Providing access to cutting-edge AI models is a core value of CompareIntel. We prioritize
        adding new models as soon as they become available from providers. When OpenAI, Anthropic,
        Google, Meta, or other providers release new AI models, we work to add them to CompareIntel
        as quickly as possible—often within days of their public release. This commitment ensures
        you're always able to evaluate the most advanced AI technology available.
      </p>
    ),
  },
  {
    id: 'account-required',
    question: 'Do I need an account to use CompareIntel?',
    answer: (
      <>
        <p>
          No. <strong>Unregistered visitors</strong> receive {DAILY_CREDIT_LIMITS.unregistered}{' '}
          credits per day and can compare up to {MODEL_LIMITS.unregistered} models at once.
          Conversation history stays in that browser.
        </p>
        <p>
          A <strong>free account</strong> provides {DAILY_CREDIT_LIMITS.free} credits per day, more
          models, and history stored for the account so you can open it on another device. Sign-up
          asks for an email address. No credit card is required. Confirm that email before you run a
          comparison. See <a href="#email-verification">Why do I have to verify my email?</a>
        </p>
        <p>
          <strong>Paid tiers</strong> add premium models and higher limits. The numbers are in{' '}
          <a href="#subscription-tiers">subscription tiers</a>, and prices are on the{' '}
          <Link to="/pricing">pricing page</Link>. Subscribe from{' '}
          <strong>Account → Upgrade plan</strong> when checkout is available.
        </p>
      </>
    ),
  },
  {
    id: 'email-verification',
    question: 'Why do I have to verify my email?',
    answer: (
      <>
        <p>
          Signed-out visitors can compare without an email. Once you create an account, confirm the
          message we send before you run a comparison. Until you do, the compare button explains
          that the address still needs to be verified.
        </p>
        <p>
          Check the inbox for that address, including spam, for a message from CompareIntel. If it
          does not arrive, write to{' '}
          <a href="mailto:support@compareintel.com">support@compareintel.com</a>.
        </p>
      </>
    ),
  },
  {
    id: 'credits-system',
    question: 'How does the credits system work?',
    answer: (
      <>
        <p>
          CompareIntel uses credits so usage stays simple on the surface while reflecting{' '}
          <strong>real provider cost</strong>: pricier models use more credits than cheaper ones for
          the same amount of text. Credits convert from reported API usage in USD (and published
          list prices when needed).
        </p>
        <p>
          <strong>How we calculate credits (text):</strong>
        </p>
        <ul>
          <li>
            We use <strong>reported cost in USD</strong> when the API provides it, scaled by a fixed
            rate (credits per dollar).
          </li>
          <li>
            If cost isn&rsquo;t present, we estimate USD from public{' '}
            <strong>per-token list prices</strong> for that model, then apply the same
            credits-per-dollar rate.
          </li>
          <li>
            <strong>Fallback:</strong> rare models without pricing metadata still use the legacy
            &quot;effective tokens&quot; estimate (input + output × 2.5, divided by 1,000) so usage
            is never free by accident.
          </li>
        </ul>
        <p>
          <strong>Multiple models:</strong> We add up fractional credits from every successful model
          in one comparison, round up to whole credits, and charge at least{' '}
          <strong>1 credit</strong> for any successful run (0 if everything failed).
        </p>
        <p>
          <strong>Images:</strong> priced from published per-image rates (or a small default) and
          folded into the same per-request rounding when you compare image models.
        </p>
        <p>
          <strong>Credit Allocations:</strong>
        </p>
        <ul>
          <li>
            <strong>Free tiers:</strong> Unregistered users receive 50 credits/day; registered free
            users receive 100 credits/day. Credits reset daily at midnight in your timezone (UTC if
            not set).
          </li>
          <li>
            <strong>Paid tiers:</strong> Monthly allocations from{' '}
            {MONTHLY_CREDIT_ALLOCATIONS.starter.toLocaleString()} credits (Starter) to{' '}
            {MONTHLY_CREDIT_ALLOCATIONS.pro_plus.toLocaleString()} credits (Pro+). Credits reset on
            your Stripe billing period (or the app&apos;s billing window for your account). Optional
            overage beyond the pool is <strong>off by default</strong> and must be turned on in
            Settings; when enabled, extra usage is priced at{' '}
            <strong>${OVERAGE_USD_PER_CREDIT.toFixed(3)} per credit</strong>. See{' '}
            <Link to="/faq#pay-as-you-go-overages">Pay-as-you-go overages</Link> for the full
            policy. Use <strong>Account → Upgrade plan</strong> for checkout when enabled.
          </li>
        </ul>
        <p>
          <strong>Important:</strong> Credits are only deducted upon successful completion—if a
          request fails, no credits are charged. You can monitor your balance in real-time via the
          credit indicator in the interface.
        </p>
      </>
    ),
  },
  {
    id: 'pay-as-you-go-overages',
    question: 'How do pay-as-you-go overages work on paid plans?',
    answer: (
      <>
        <p>
          <strong>Overages</strong> let you keep comparing models after your{' '}
          <strong>monthly credit pool</strong> is used up. They are only for{' '}
          <strong>paid subscribers</strong> (Starter, Starter+, Pro, Pro+). Free and guest users do
          not have overages—they use daily credits only.
        </p>
        <p>
          <strong>How you turn them on:</strong> Open <strong>Account → Settings</strong>, scroll to{' '}
          <strong>Billing &amp; Overages</strong>, and switch <strong>Enable overages</strong> on.
          You choose one of two modes:
        </p>
        <ul>
          <li>
            <strong>No limit</strong> — After your monthly pool (and any small legacy balance on
            your account) is used, extra usage continues at the overage rate until your current
            billing period ends.
          </li>
          <li>
            <strong>Set a spending cap</strong> — You enter a maximum dollar amount for the period.
            The app shows roughly how many extra credits that buys. When you reach the cap,
            comparisons stop until you raise the cap or your period resets. On the comparison page,
            a quick action may offer to bump your cap by a small amount without opening Settings.
          </li>
        </ul>
        <p>
          <strong>What you pay:</strong> Overage is billed at{' '}
          <strong>${OVERAGE_USD_PER_CREDIT.toFixed(3)} per credit</strong> (same list rate for all
          paid tiers). That rate is also shown in Settings next to the toggle.
        </p>
        <p>
          <strong>Order we use your credits:</strong> Each comparison spends your{' '}
          <strong>monthly pool first</strong>, then any <strong>legacy / account balance</strong>{' '}
          credits if present, then <strong>overage credits</strong> if overages are on and you are
          still under your cap.
        </p>
        <p>
          <strong>New billing period:</strong> When your monthly pool refills, overages{' '}
          <strong>turn off automatically</strong> and your overage cap is cleared. You choose again
          if you want pay-as-you-go in the new period—so you are not silently opted into extra
          charges after a reset.
        </p>
        <p>
          <strong>Reminders in the app (no usage emails):</strong> We do not send email when you
          cross usage thresholds. Instead you may see notices in the <strong>account menu</strong>{' '}
          (credit and overage summary, optional burn-rate hint), on the{' '}
          <strong>comparison page</strong> when credits are low or you are on overages, and in{' '}
          <strong>Settings</strong>. That keeps costs visible where you are already working.
        </p>
        <p>
          For how credits are calculated from model cost, see{' '}
          <Link to="/faq#credits-system">How does the credits system work?</Link>
        </p>
      </>
    ),
  },
  {
    id: 'subscription-tiers',
    question: 'What are the different subscription tiers and their limits?',
    answer: (
      <>
        <p>
          This is the limit table. Dollar prices are on the <Link to="/pricing">pricing page</Link>.
          Saved conversations for a signed-out visitor stay in that browser. Signed-in history is
          stored for the account.
        </p>
        <ul>
          <li>
            <strong>Anonymous (no account):</strong> {DAILY_CREDIT_LIMITS.unregistered} credits/day,{' '}
            {MODEL_LIMITS.unregistered} models per comparison, {HISTORY_ENTRY_LIMITS.unregistered}{' '}
            saved conversations, {SAVED_MODEL_SELECTION_LIMITS.unregistered} saved model selections
          </li>
          <li>
            <strong>Free:</strong> {DAILY_CREDIT_LIMITS.free} credits/day, {MODEL_LIMITS.free}{' '}
            models per comparison, {HISTORY_ENTRY_LIMITS.free} saved conversations,{' '}
            {SAVED_MODEL_SELECTION_LIMITS.free} saved model selections
          </li>
          <li>
            <strong>Starter:</strong> {MONTHLY_CREDIT_ALLOCATIONS.starter.toLocaleString()}{' '}
            credits/month, {MODEL_LIMITS.starter} models per comparison,{' '}
            {HISTORY_ENTRY_LIMITS.starter} saved conversations,{' '}
            {SAVED_MODEL_SELECTION_LIMITS.starter} saved model selections, premium models
          </li>
          <li>
            <strong>Starter+:</strong> {MONTHLY_CREDIT_ALLOCATIONS.starter_plus.toLocaleString()}{' '}
            credits/month, {MODEL_LIMITS.starter_plus} models per comparison,{' '}
            {HISTORY_ENTRY_LIMITS.starter_plus} saved conversations,{' '}
            {SAVED_MODEL_SELECTION_LIMITS.starter_plus} saved model selections, premium models
          </li>
          <li>
            <strong>Pro:</strong> {MONTHLY_CREDIT_ALLOCATIONS.pro.toLocaleString()} credits/month,{' '}
            {MODEL_LIMITS.pro} models per comparison, {HISTORY_ENTRY_LIMITS.pro} saved
            conversations, {SAVED_MODEL_SELECTION_LIMITS.pro} saved model selections, premium models
          </li>
          <li>
            <strong>Pro+:</strong> {MONTHLY_CREDIT_ALLOCATIONS.pro_plus.toLocaleString()}{' '}
            credits/month, {MODEL_LIMITS.pro_plus} models per comparison,{' '}
            {HISTORY_ENTRY_LIMITS.pro_plus} saved conversations,{' '}
            {SAVED_MODEL_SELECTION_LIMITS.pro_plus} saved model selections, premium models
          </li>
        </ul>
        <p>
          Paid tiers include premium models. Optional pay-as-you-go after the monthly pool stays off
          until you turn it on under <strong>Account → Settings → Billing &amp; Overages</strong>.
          The rate is <strong>${OVERAGE_USD_PER_CREDIT.toFixed(3)} per credit</strong>. See{' '}
          <Link to="/faq#pay-as-you-go-overages">Pay-as-you-go overages</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'saved-selections',
    question: 'Can I save my favorite model combinations?',
    answer: (
      <>
        <p>
          Yes. After you select models, use <strong>Save current model selection</strong>, then give
          the group a name (up to 50 characters). You can load, rename, or delete it later, and you
          can mark one group as the default so those models are selected when you come back.
        </p>
        <p>
          Selections stay in this browser. They are not copied to your other devices. A signed-in
          account has its own list in that browser, separate from signed-out selections. How many
          you can keep is in <a href="#subscription-tiers">subscription tiers</a> (from{' '}
          {SAVED_MODEL_SELECTION_LIMITS.unregistered} signed out to{' '}
          {SAVED_MODEL_SELECTION_LIMITS.pro_plus} on Pro+). A longer description is on the{' '}
          <Link to="/features#saved-model-selections">Features page</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'conversation-history-limits',
    question: 'How many conversations can I save?',
    answer: (
      <>
        <p>
          Each comparison counts as one conversation, including its follow-up questions. Signed-out
          visitors can keep {HISTORY_ENTRY_LIMITS.unregistered} conversations in this browser.
          Signed-in caps run from {HISTORY_ENTRY_LIMITS.free} on the free account to{' '}
          {HISTORY_ENTRY_LIMITS.pro_plus} on Pro+. The full table is in{' '}
          <a href="#subscription-tiers">subscription tiers</a>.
        </p>
        <p>
          When you reach the cap, the oldest conversations are removed to make room for new ones.
          You can also delete conversations you no longer need. Signed-in history is stored for the
          account. Signed-out history stays in the browser you used.
        </p>
      </>
    ),
  },
  {
    id: 'extended-mode',
    question: 'Is there an extended mode or a character limit on my prompt?',
    answer: (
      <>
        <p>
          There is no separate extended mode. Prompts are not split into a short mode and a long
          mode. Usage is limited by your credits and by each model&apos;s context window.
        </p>
        <p>
          The composer accepts prompts up to {MAX_INPUT_DATA_CHARS.toLocaleString()} characters. A
          model can still refuse a prompt that does not fit its own context window, including
          earlier turns. Output length is per model: open <strong>Advanced</strong> and set{' '}
          <strong>Max output tokens</strong>, or leave it on Auto. See{' '}
          <a href="#advanced-settings">
            Temperature, Top P, Max output tokens, and Reasoning effort
          </a>{' '}
          and <a href="#context-management">How does CompareIntel manage conversation context?</a>
        </p>
      </>
    ),
  },
  {
    id: 'models-per-comparison',
    question: 'How many models can I compare at once?',
    answer: (
      <>
        <p>
          Anonymous and free accounts can compare {MODEL_LIMITS.unregistered} models at once.
          Starter and Starter+ can compare {MODEL_LIMITS.starter}, Pro can compare{' '}
          {MODEL_LIMITS.pro}, and Pro+ can compare {MODEL_LIMITS.pro_plus}. Mix any models your tier
          includes, up to that number. Every selected model receives the same prompt, and the
          answers stream in together. CompareIntel tells you if you go over the limit.
        </p>
        <p>
          Credits, saved conversations, and saved selections are in{' '}
          <a href="#subscription-tiers">subscription tiers</a>. Prices are on the{' '}
          <Link to="/pricing">pricing page</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'real-time-streaming',
    question: 'How does real-time streaming work?',
    answer: (
      <p>
        CompareIntel uses Server-Sent Events (SSE) to stream responses from AI models in real-time.
        This means you see responses appear token-by-token as the models generate them, rather than
        waiting for the complete response. Each model's response streams independently, so you can
        start reading one model's answer while others are still generating. This provides a much
        faster and more interactive experience compared to waiting for complete responses. Streaming
        works for all models and all conversation types, including follow-up questions.
      </p>
    ),
  },
  {
    id: 'why-some-faster',
    question: 'Why are some models much faster than others?',
    answer: (
      <>
        <p>Model speed varies significantly, and there are several reasons for this:</p>
        <ul>
          <li>
            <strong>Model size:</strong> Larger, more capable models (like GPT-4 or Claude Opus)
            have more parameters and take longer to generate responses than smaller models (like
            GPT-3.5 or Claude Haiku)
          </li>
          <li>
            <strong>Server load:</strong> Popular models may have more users, which can slow
            response times during peak hours
          </li>
          <li>
            <strong>Reasoning models:</strong> Models like o1 and o3 intentionally "think" longer to
            produce better answers—they're slower by design
          </li>
          <li>
            <strong>Response length:</strong> Longer responses take more time to generate
          </li>
          <li>
            <strong>Provider infrastructure:</strong> Different AI companies have different server
            capacities
          </li>
        </ul>
        <p>
          <strong>Tip:</strong> If speed is important, look for models labeled "fast" or smaller
          models within a family (like Haiku instead of Opus, or GPT-4o-mini instead of GPT-4).
          CompareIntel lets you see firsthand how quickly each model responds.
        </p>
      </>
    ),
  },
  {
    id: 'markdown-support',
    question: 'Does CompareIntel support Markdown formatting?',
    answer: (
      <p>
        Yes! CompareIntel fully supports Markdown formatting in AI responses. This includes
        headings, lists (ordered and unordered), bold and italic text, links, tables, code blocks,
        blockquotes, and more. All Markdown is rendered properly in the interface, making it easy to
        read formatted responses. When you export comparisons, Markdown formatting is preserved in
        Markdown and HTML exports, and converted to appropriate formatting in PDF exports.
      </p>
    ),
  },
  {
    id: 'credit-reset',
    question: 'When do my credits reset?',
    answer: (
      <>
        <p>Credit reset timing depends on your subscription tier:</p>
        <ul>
          <li>
            <strong>Anonymous and Free tiers:</strong> Credits reset daily at midnight in your local
            timezone
          </li>
          <li>
            <strong>Paid tiers (Starter, Starter+, Pro, Pro+):</strong> Credits reset monthly on
            your billing date
          </li>
        </ul>
        <p>
          Check your balance and the next reset in the account menu (the avatar menu). Unused
          credits do not roll over. Free tiers get a fresh allowance each day, and paid tiers get a
          fresh pool each billing period. If your timezone is not set, the daily reset uses UTC.
        </p>
      </>
    ),
  },
  {
    id: 'premium-models',
    question: 'What are premium AI models and which tier includes them?',
    answer: (
      <>
        <p>
          Premium AI models are the latest and most advanced models from providers like OpenAI,
          Anthropic, Google, and others. These models typically have higher capabilities but also
          higher costs.
        </p>
        <p>
          <strong>Free and Unregistered tiers:</strong> Access to a selection of free-tier models,
          which are still powerful and capable for most use cases.
        </p>
        <p>
          <strong>All Paid Tiers (Starter and above):</strong> Full access to all premium AI models,
          including the latest models from OpenAI, Anthropic, Google, and other leading providers as
          they're released. Paid tiers ensure you always have access to the most cutting-edge AI
          technology available.
        </p>
      </>
    ),
  },
  {
    id: 'better-prompts',
    question: 'Any tips for writing better prompts to get better answers?',
    answer: (
      <>
        <p>
          Absolutely! Good prompts make a huge difference in response quality. Here are some
          practical tips:
        </p>
        <ul>
          <li>
            <strong>Be specific:</strong> Instead of "Write about dogs," try "Write a 200-word
            overview of golden retriever temperament for first-time dog owners"
          </li>
          <li>
            <strong>Provide context:</strong> Tell the AI who you are or what you're trying to
            achieve: "I'm a beginner programmer trying to understand recursion..."
          </li>
          <li>
            <strong>Specify the format:</strong> "Give me a bulleted list," "Write this as a formal
            email," or "Explain like I'm 10 years old"
          </li>
          <li>
            <strong>Include examples:</strong> Show the AI what you want by providing a sample of
            the style or format you're looking for
          </li>
          <li>
            <strong>Break complex tasks down:</strong> Instead of one huge request, ask for things
            step by step
          </li>
          <li>
            <strong>Ask for reasoning:</strong> Adding "explain your reasoning" often produces
            better, more thoughtful responses
          </li>
        </ul>
        <p>
          <strong>Pro tip:</strong> Use CompareIntel to test different versions of your prompt! See
          which phrasing gets the best results across models.
        </p>
      </>
    ),
  },
  {
    id: 'copy-responses',
    question: 'Can I copy and paste the AI responses somewhere else?',
    answer: (
      <p>
        Yes! You can select and copy text from any response just like you would on any website. For
        code blocks, there's a convenient copy button that copies the entire code snippet with one
        click. Each model card can also copy a PNG screenshot of that model's entire formatted
        conversation, or copy the raw chat as plain text. If you want to save or share entire
        comparisons, use the Export feature to download responses as PDF, Markdown, HTML, or JSON
        files. The exported files preserve all formatting including code blocks, equations, and
        Markdown styling.
      </p>
    ),
  },
  {
    id: 'share-comparisons',
    question: 'Can I share my comparison results with someone else?',
    answer: (
      <>
        <p>
          Yes. After at least one model has finished, <strong>Share</strong> above the results
          copies a public link (it looks like compareintel.com/c/…). Anyone with the link can open a
          read-only page with your prompt and the completed answers. The button stays unavailable
          while a comparison is still running. Do not share a prompt you would not want public.
        </p>
        <p>
          Export is separate. It downloads PDF, Markdown, HTML, or JSON, and you can still copy text
          from a response. The steps are in <Link to="/how-it-works#share">How it works</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'browser-fingerprinting',
    question: 'How does CompareIntel track usage for unregistered users?',
    answer: (
      <p>
        For anonymous (unregistered) users, CompareIntel uses browser fingerprinting to track usage
        and enforce rate limits. This creates a unique identifier based on your browser's
        characteristics (like screen resolution, installed fonts, and other
        non-personally-identifiable information) combined with your IP address. This allows us to
        provide a consistent experience and prevent abuse while maintaining your privacy. The
        fingerprint is hashed and cannot be used to identify you personally. If you want a more
        persistent experience with cloud-saved history, we recommend creating a free account.
      </p>
    ),
  },
  {
    id: 'error-handling',
    question: 'What happens if a model fails or returns an error?',
    answer: (
      <>
        <p>If a model fails to respond or returns an error during a comparison:</p>
        <ul>
          <li>The error message is displayed in that model's response card</li>
          <li>Other models' responses continue to stream normally</li>
          <li>No credits are deducted for failed model responses</li>
          <li>You can retry the comparison or continue with the successful models</li>
        </ul>
        <p>
          Common error scenarios include model rate limits, temporary service outages, or invalid
          requests. If you encounter persistent errors, try again in a few moments or select
          different models. If problems continue, contact support.
        </p>
      </>
    ),
  },
  {
    id: 'context-management',
    question: 'How does CompareIntel manage conversation context?',
    answer: (
      <>
        <p>
          CompareIntel intelligently manages conversation context to ensure optimal performance:
        </p>
        <ul>
          <li>
            Each model keeps its own history. It sees your prompts and its own earlier answers, not
            the other models&apos; answers.
          </li>
          <li>Follow-up questions stay in that same conversation.</li>
          <li>
            There is no fixed message count that silently drops old turns. As the thread fills the
            model&apos;s context window, the page warns you by how much input room is left and
            suggests starting a fresh comparison. A prompt can also be rejected when it does not
            fit. See <a href="#extended-mode">Is there an extended mode?</a>
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'model-refuses',
    question: 'Why did a model refuse to answer my question?',
    answer: (
      <>
        <p>
          AI models have built-in safety guidelines and may decline certain requests. Common reasons
          for refusals:
        </p>
        <ul>
          <li>
            <strong>Harmful content:</strong> Models won't help with anything dangerous, illegal, or
            harmful
          </li>
          <li>
            <strong>Personal information:</strong> Models avoid sharing private data about real
            people
          </li>
          <li>
            <strong>Medical/legal advice:</strong> Some models are cautious about giving specific
            advice in these areas
          </li>
          <li>
            <strong>Misinformation:</strong> Models may decline to generate content that could
            spread false information
          </li>
          <li>
            <strong>Copyright concerns:</strong> Some models won't reproduce copyrighted content
          </li>
        </ul>
        <p>
          <strong>What you can try:</strong>
        </p>
        <ul>
          <li>Rephrase your question to be more specific about your legitimate intent</li>
          <li>Try a different model—safety thresholds vary between providers</li>
          <li>Break your request into smaller, more focused questions</li>
          <li>Add context about why you need the information</li>
        </ul>
        <p>
          CompareIntel is useful here too—if one model refuses, another might be willing to help
          with legitimate requests.
        </p>
      </>
    ),
  },
  {
    id: 'response-cut-off',
    question: 'Why did the response get cut off in the middle?',
    answer: (
      <>
        <p>Responses can be cut off for a few reasons:</p>
        <ul>
          <li>
            <strong>Output token limit:</strong> Each model has its own maximum. Advanced → Max
            output tokens can set a lower cap. Auto uses the room that remains in that model&apos;s
            context window. See <a href="#advanced-settings">advanced settings</a>.
          </li>
          <li>
            <strong>Model's natural stopping point:</strong> Sometimes models finish their thought
            but the ending seems abrupt
          </li>
          <li>
            <strong>Network issues:</strong> Occasionally, connection problems can interrupt
            streaming
          </li>
        </ul>
        <p>
          <strong>If your response was cut off:</strong>
        </p>
        <ul>
          <li>Send a follow-up message asking the model to "continue" or "finish the response"</li>
          <li>For very long content, ask for it in parts (e.g., "Give me the first half of...")</li>
          <li>If the model seems confused, start a new conversation with a more focused prompt</li>
        </ul>
      </>
    ),
  },
  {
    id: 'same-model-different-answers',
    question: 'I asked the same model the same question twice and got different answers. Why?',
    answer: (
      <>
        <p>
          This is actually normal behavior! AI models have a degree of randomness built into their
          response generation, controlled by a setting called "temperature." This is intentional and
          has benefits:
        </p>
        <ul>
          <li>
            <strong>Creativity:</strong> Without some randomness, models would be repetitive and
            less creative
          </li>
          <li>
            <strong>Variety:</strong> For creative tasks, you want different options
          </li>
          <li>
            <strong>Natural conversation:</strong> Real conversations aren't perfectly predictable
          </li>
        </ul>
        <p>
          <strong>What this means for you:</strong>
        </p>
        <ul>
          <li>For factual questions, core facts should remain consistent even if wording varies</li>
          <li>
            For creative tasks, this variability is a feature—you can regenerate to get different
            options
          </li>
          <li>
            If you need consistency, be very specific in your prompts about exactly what you want
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'advanced-settings',
    question: 'What do Temperature, Top P, Max output tokens, and Reasoning effort do?',
    answer: (
      <>
        <p>
          These are <strong>advanced settings</strong> in the model selection area. Expand the
          "Advanced" dropdown to adjust them:
        </p>
        <ul>
          <li>
            <strong>Temperature</strong> (0–2): Controls how random or creative responses are. Lower
            values (e.g., 0.2) give focused, predictable output—good for code, math, and factual
            questions. Higher values (e.g., 1.5) produce more varied, creative responses.
          </li>
          <li>
            <strong>Top P</strong> (0–1): Nucleus sampling. Limits the model to the most likely
            tokens. Lower values make output more focused; 1.0 means no limit. Adjust either
            Temperature or Top P, not both.
          </li>
          <li>
            <strong>Max output tokens</strong>: Caps the response length. Lower values produce
            shorter answers and use fewer credits. "Auto" lets the system choose the limit. The
            system starts from each model&apos;s maximum output capacity; when you compare multiple
            models, it uses the lowest of those caps so every model can honor the same ceiling. It
            then reduces the limit if needed so your prompt and conversation fit within each
            model&apos;s context window (input plus output cannot exceed the model&apos;s context
            size). If your credits are very low, it may reduce further so the request can complete.
            The slider range (256 to the maximum) uses CompareIntel&apos;s per-response cap (16,384
            tokens by default). If a selected model supports fewer output tokens than that cap, the
            upper limit is the lowest of those model maxima so every selected model can honor the
            setting.
          </li>
          <li>
            <strong>Reasoning effort</strong>: Default, Off, Low, Medium, or High. Default keeps
            each model&apos;s usual reasoning behavior. Higher effort can use more of the response
            token budget and more credits. Some models ignore this setting, and some always use
            reasoning.
          </li>
        </ul>
        <p>
          In <strong>image generation mode</strong>, the Advanced dropdown shows aspect ratio and
          image size (1K, 2K, 4K) instead of text-model settings.
        </p>
      </>
    ),
  },
  {
    id: 'image-generation-free-tier',
    question: 'How is image generation limited on the free tier?',
    answer: (
      <>
        <p>
          There is no separate daily cap on image comparisons. <strong>Credits</strong> are the
          limit. How those credits are counted is on the{' '}
          <Link to="/image-generation">image generation page</Link>. A free account&apos;s daily
          credits reset at local midnight (UTC if your timezone is not set).
        </p>
        <p>
          You do not always need an account. Signed-out visitors can run image models that are
          included on the unregistered tier. Other image models ask you to sign up. A free account
          can include up to {MODEL_LIMITS.free} image models in one comparison, the same cap as text
          mode. Paid tiers use their own model caps, listed in{' '}
          <a href="#subscription-tiers">subscription tiers</a>.
        </p>
      </>
    ),
  },
  {
    id: 'site-slow',
    question: 'The site seems slow. What can I do?',
    answer: (
      <>
        <p>If CompareIntel feels slow, here are some things to check and try:</p>
        <ul>
          <li>
            <strong>Check your internet connection:</strong> AI responses require a stable
            connection for streaming
          </li>
          <li>
            <strong>Reduce models:</strong> Comparing fewer models simultaneously will feel faster
          </li>
          <li>
            <strong>Use faster models:</strong> Smaller models (like Haiku, GPT-4o-mini) respond
            much faster than larger ones
          </li>
          <li>
            <strong>Shorter prompts:</strong> Very long prompts take longer to process
          </li>
          <li>
            <strong>Try a different browser:</strong> Clear your cache or try a different browser
          </li>
          <li>
            <strong>Check provider status:</strong> Sometimes AI providers experience outages or
            slowdowns that affect all users
          </li>
        </ul>
        <p>
          If problems persist, please contact us at{' '}
          <a href="mailto:support@compareintel.com">support@compareintel.com</a>.
        </p>
      </>
    ),
  },
  {
    id: 'languages-supported',
    question: 'What languages does CompareIntel support?',
    answer: (
      <>
        <p>
          CompareIntel's interface is in English, but you can communicate with AI models in many
          languages! Most modern AI models understand and can respond in:
        </p>
        <ul>
          <li>Major world languages: Spanish, French, German, Portuguese, Italian, Dutch</li>
          <li>Asian languages: Chinese (Simplified & Traditional), Japanese, Korean</li>
          <li>Many other languages including Arabic, Hindi, Russian, Turkish, and more</li>
        </ul>
        <p>
          <strong>Tips for non-English use:</strong>
        </p>
        <ul>
          <li>You can write your prompt in any language</li>
          <li>You can ask models to respond in a specific language</li>
          <li>Quality varies by language and model—comparing models is especially useful here</li>
          <li>Some models are better at certain languages than others</li>
        </ul>
        <p>CompareIntel is actually great for finding which models work best for your language!</p>
      </>
    ),
  },
  {
    id: 'coding-use',
    question: 'Is CompareIntel good for coding and programming questions?',
    answer: (
      <>
        <p>
          Absolutely! CompareIntel is excellent for coding tasks, and many developers use it daily.
          Here's why:
        </p>
        <ul>
          <li>
            <strong>Compare code quality:</strong> Different models write code differently—some
            prefer certain patterns, are more concise, or better at specific languages
          </li>
          <li>
            <strong>Syntax highlighting:</strong> Code blocks are beautifully formatted with syntax
            highlighting for 100+ programming languages
          </li>
          <li>
            <strong>Easy copying:</strong> One-click copy button on all code blocks
          </li>
          <li>
            <strong>Debugging help:</strong> Compare how different models explain and fix bugs
          </li>
          <li>
            <strong>Learn different approaches:</strong> See how various models solve the same
            problem in different ways
          </li>
        </ul>
        <p>
          <strong>Popular for coding:</strong> Python, JavaScript, TypeScript, React, Java, C++,
          Rust, Go, SQL, and essentially any language. You can paste code, ask for reviews, request
          improvements, or get explanations of complex code.
        </p>
      </>
    ),
  },
  {
    id: 'academic-research',
    question: 'Can I use CompareIntel for academic research or school work?',
    answer: (
      <>
        <p>Yes, but with important considerations:</p>
        <p>
          <strong>Great uses for academics:</strong>
        </p>
        <ul>
          <li>Understanding difficult concepts—compare explanations from multiple models</li>
          <li>Brainstorming ideas and research directions</li>
          <li>Getting feedback on writing structure or arguments</li>
          <li>Learning how to approach problems</li>
          <li>Comparing AI model capabilities for AI/ML research</li>
        </ul>
        <p>
          <strong>Important warnings:</strong>
        </p>
        <ul>
          <li>
            <strong>Don't submit AI-generated work as your own</strong>—this is plagiarism at most
            institutions
          </li>
          <li>
            <strong>Verify all facts and citations</strong>—AI can hallucinate sources that don't
            exist
          </li>
          <li>
            <strong>Check your institution's AI policy</strong>—rules vary widely
          </li>
          <li>
            <strong>Use AI as a learning tool</strong>, not a shortcut to avoid learning
          </li>
        </ul>
        <p>
          Used responsibly, AI is a powerful learning companion. Used irresponsibly, it can hurt
          your education and get you in trouble. When in doubt, ask your professor or institution
          about their AI policy.
        </p>
      </>
    ),
  },
  {
    id: 'report-problem',
    question: 'How do I report a problem or get help?',
    answer: (
      <>
        <p>We're here to help! Here's how to get support:</p>
        <ul>
          <li>
            <strong>Email:</strong> Contact us at{' '}
            <a href="mailto:support@compareintel.com">support@compareintel.com</a>
          </li>
          <li>
            <strong>Check this FAQ:</strong> Many common questions are answered here
          </li>
        </ul>
        <p>
          <strong>When reporting a problem, please include:</strong>
        </p>
        <ul>
          <li>What you were trying to do</li>
          <li>What happened instead</li>
          <li>Which models were involved (if applicable)</li>
          <li>Your browser and device type</li>
          <li>Any error messages you saw</li>
        </ul>
        <p>We typically respond within 24-48 hours.</p>
      </>
    ),
  },
  {
    id: 'web-search',
    question: 'What is web search and how does it work?',
    answer: (
      <>
        <p>
          Live web search lets selected text models look up current pages before they answer. The
          composer globe button has three modes: <strong>Auto</strong>, <strong>Always On</strong>,
          and <strong>Off</strong>. Auto is the default: the globe is highlighted and shows a small{' '}
          <strong>A</strong> badge. Always On keeps the globe highlighted with no badge. Off mutes
          the globe. Click or tap the globe to open the picker. Signed-out visitors and free
          accounts can use it. Search is not a separate credit fee. Follow-up turns keep the mode
          from the first prompt.
        </p>
        <p>
          <strong>Auto (default):</strong> Searches when the prompt benefits from live web info,
          such as current events, product reviews, comparisons, or recent docs. Coding, writing,
          brainstorming, and math usually skip search.
        </p>
        <ul>
          <li>Faster on prompts that do not need a lookup</li>
          <li>Cleaner answers without irrelevant snippets</li>
          <li>Fairer comparison of each model&apos;s own reasoning and writing</li>
          <li>Personal notes and private code stay off the search engine when search is skipped</li>
        </ul>
        <p>
          <strong>Always On:</strong> Every selected text model searches the web before answering.
        </p>
        <ul>
          <li>Clickable sources and citations for research or fact-checking</li>
          <li>Catches newer facts or APIs on prompts that look evergreen</li>
          <li>Same-search comparison of how each model researches and synthesizes live info</li>
        </ul>
        <p>
          <strong>Off:</strong> Models answer from their own knowledge only.
        </p>
        <p>
          <strong>When search runs:</strong> Each card can show live Searching or Reading status,
          then a collapsible <strong>Web search</strong> drawer with queries and sources, a{' '}
          <strong>Searched on</strong> date, and inline <strong>[1]</strong> / <strong>[2]</strong>{' '}
          citations. Image-generation-only comparisons skip search. A globe next to a model name
          means that model can call search tools; other text models can still search in Auto or
          Always On.
        </p>
        <p>
          The walkthrough is on <Link to="/how-it-works#web-search">How it works</Link>.
        </p>
      </>
    ),
  },
]
