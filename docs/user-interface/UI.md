# UI structure

Checked December 11, 2026 against `frontend/src`. The system map is [../ARCHITECTURE.md](../ARCHITECTURE.md).

This is the component tree for the home compare page and the folders around it. It does not list every tooltip modal. Those files sit next to the control they explain under `frontend/src/components/comparison/`.

Styling is CSS under `frontend/src/styles/`. Routing is React Router 7.

## Shell

```
main.tsx (BrowserRouter)
└── App.tsx
    └── ErrorBoundary
        └── ThemeProvider
            └── AuthProvider
                └── PWAInstallProvider
                    └── Layout (Outlet, Footer, InstallPrompt, StripeCheckoutReturnSync)
                        ├── MainPage            /  and  /reset-password
                        ├── AdminPage           /admin
                        ├── marketing pages     /about, /features, /pricing, /faq, …
                        ├── SharedComparison    /c/:shareSlug
                        └── NotFound            *
```

`App.tsx` only composes providers and routes. Comparison state lives in `MainPage`.

`Layout` does not render `Navigation`. `MainPage` and `AdminPage` each render `Navigation`. Marketing pages use their own page header and the shared `Footer`.

`/verdict-methodology` is registered only when `isVerdictPanelEnabled()` is true.

## Home page

`MainPage` (`frontend/src/pages/MainPage.tsx`) holds the hooks (`useModelComparison`, `useComparisonStreaming`, `useConversationHistory`, model selection, tutorial, share) and renders:

| Piece | File | Role |
|-------|------|------|
| `Navigation` | `components/layout/Navigation.tsx` | Logo, sign-in, `UserMenu` |
| `ComparisonPageContent` | `components/main-page/ComparisonPageContent.tsx` | Home layout |
| `ModalManager` | `components/main-page/ModalManager.tsx` | Auth, trial, and conflict modals |
| `TutorialManager` | `components/tutorial/TutorialManager.tsx` | Desktop or mobile tutorial (lazy) |

`ComparisonPageContent` renders, inside `ComparisonView`:

1. `Hero` → `ComparisonForm` (prompt, attachments, history dropdown, speech input)
2. `ModelsArea` → `ModelsSectionHeader`, `HelpMeChoose`, `AdvancedSettings`, `ModelsSection`
3. `LoadingSection` while a compare is running
4. `ResultsArea` when there are results → `ResultsSectionHeader`, `ResultsDisplay` / `ResultCard`, and `VerdictPanel` when the verdict flag is on

`DoneSelectingCard` is rendered from `MainPage` over the model picker.

## Components by folder

### `components/comparison/`

| Component | Role |
|-----------|------|
| `ComparisonForm` | Prompt, attachments, history, web search, submit |
| `ComparisonView` | `<main id="main-content">` wrapper |
| `FileUpload` | File picker. Text, PDF, Word, and images (PNG, JPEG, WebP, GIF, HEIC). HEIC is converted in the browser. Vision images filter the model list |
| `HelpMeChoose` | Category picker that selects a model set. Methodology page: `/help-me-choose-methodology` |
| `AdvancedSettings` | Temperature (0–2), top_p (0–1), max tokens, and image aspect ratio / size |
| `ModelsSection` | Provider groups and model checkboxes |
| `LoadingSection` | In-progress state |
| `ResultsDisplay` | One column per model |
| `ResultCard` | Messages, formatted/raw, copy |
| `ResultsSectionHeader` | Export, copy, scroll lock, share |
| `StreamingIndicator` | Streaming marker |
| `VerdictPanel` | Best-response pick and this-run cost/latency. Hidden unless the verdict flag is on |
| `HistoryDropdown` | Conversation history menu (the list UI on the home page) |

`MessageBubble` and `LatexRenderer` render inside a result card. `LatexRenderer` is `frontend/src/components/LatexRenderer.tsx` (markdown, KaTeX, code, Mermaid).

### `components/conversation/`

| Component | Role |
|-----------|------|
| `ConversationList` | Scrollable history list |
| `ConversationItem` | One history row |
| `MessageBubble` | One user or assistant turn |

### `components/auth/`

| Component | Role |
|-----------|------|
| `AuthModal` | Login, register, and forgot-password modes. Opened by `ModalManager` |
| `LoginForm`, `RegisterForm`, `ForgotPasswordForm` | Forms inside the modal |
| `ResetPassword`, `ResetPasswordForm` | Reset flow. Home route `/reset-password` opens it from `MainPage` |
| `UserMenu` | Email, tier, credits, sign out |
| `VerificationCodeModal` | 6-digit email code |
| `VerificationSuccessModal` | Shown after the code is accepted |
| `ExtensionSignedInBanner` | Extension session notice |

`VerificationBanner` and `VerifyEmail` are not in the tree. Verification is the code modal.

`ProtectedRoute` is exported and unused. `/admin` is guarded inside `AdminPage`.

### `components/credits/`, `shared/`, `trial/`, `billing/`

| Component | File | Role |
|-----------|------|------|
| `CreditBalance` | `credits/CreditBalance.tsx` | Balance, bar, reset |
| `CreditWarningBanner` | `shared/CreditWarningBanner.tsx` | Low pool, overage, cap |
| `Button`, `Input`, `Textarea` | `shared/Button.tsx`, `shared/Input.tsx` | `Textarea` is exported from `Input.tsx` |
| `ErrorBoundary` | `shared/ErrorBoundary.tsx` | App root, and again around the compare sections |
| `LoadingSpinner` | `shared/LoadingSpinner.tsx` | Route fallback and inline spinner |
| `LazyImage` | `shared/LazyImage.tsx` | Lazy images |
| `DoneSelectingCard` | `shared/DoneSelectingCard.tsx` | Confirm model selection |
| `TrialWelcomeModal`, `TrialExpiredBanner` | `components/trial/` | 7-day trial |
| `StripeCheckoutReturnSync` | `billing/StripeCheckoutReturnSync.tsx` | Mounted by `Layout` after Checkout |

### `components/layout/`

| Component | Role |
|-----------|------|
| `Navigation` | Top bar on the home and admin pages |
| `Hero` | Title, capability tiles, composer slot |
| `MockModeBanner` | Development mock-mode banner |
| `InstallPrompt` | PWA install prompt. Also mounted from `Layout` |
| `PricingTeaser`, `ProviderCarousel`, `ProviderIcon` | Hero marketing pieces |

`MainLayout` duplicates the `<main>` wrapper and is not used by the home page. The home page uses `ComparisonView`.

### `components/tutorial/`

`TutorialManager` chooses `TutorialController` (desktop) or `MobileTutorialController`. Overlays, tooltips, and `TutorialWelcomeModal` live in the same folder. State is `useTutorial`.

### `components/admin/`

`AdminPanel` tabs: Users, Models, Action Logs, Visitor Analytics, Search Providers, Performance. `AdminPage` lazy-loads the panel after the auth check.

### `components/pages/`

Routed pages: `About`, `Features`, `HowItWorks`, `FAQ`, `Pricing`, `PrivacyPolicy`, `HelpMeChooseMethodology`, `ImageGeneration`, `ModelsIndex`, `ModelPage`, `SharedComparison`, `VerdictMethodology` (flagged), `NotFound`. `TermsOfService` is `components/TermsOfService.tsx` (`/terms-of-service`). `/privacy` is an alias of the privacy policy in the router. Production nginx redirects `/privacy` to `/privacy-policy`.

Share rendering for the public page also uses `frontend/src/share/`. Creating a link is `useShareComparison` and `ResultsSectionHeader`.

## Contexts and the API client

| Context | File | Holds |
|---------|------|--------|
| Auth | `contexts/AuthContext.tsx` | User, login, logout, 14-minute refresh. Hook: `useAuth` |
| Theme | `contexts/ThemeContext.tsx` | Light/dark, `localStorage` |
| PWA install | `contexts/PWAInstallContext.tsx` | Install prompt |

HTTP goes through `frontend/src/services/api/client.ts` (`credentials: 'include'`, `stream()` for SSE). Feature modules: `compareService`, `authService`, `conversationService`, `creditService`, `shareService`, `billingService`, `modelsService`.
