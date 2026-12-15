# Frontend Testing Guide

Comprehensive guide for testing the CompareIntel frontend, including unit tests, integration tests, E2E tests, setup, running tests, writing new tests, and best practices.

## Table of Contents

1. [Overview](#overview)
2. [Test Structure](#test-structure)
3. [Setup and Prerequisites](#setup-and-prerequisites)
   - [Install Dependencies](#install-dependencies)
   - [Install Playwright Browsers](#install-playwright-browsers)
   - [Environment Setup](#environment-setup)
   - [E2E Test Setup](#e2e-test-setup)
4. [Running Tests](#running-tests)
5. [Test Configuration](#test-configuration)
6. [Writing Tests](#writing-tests)
7. [Test Utilities](#test-utilities)
8. [E2E Testing with Playwright](#e2e-testing-with-playwright)
   - [Writing E2E Tests](#writing-e2e-tests)
   - [E2E Test Structure](#e2e-test-structure)
   - [Using Test Steps](#using-test-steps)
   - [E2E Test Files](#e2e-test-files-user-journey-focused)
   - [E2E Test Fixtures](#e2e-test-fixtures)
   - [E2E Test Selectors](#e2e-test-selectors)
   - [E2E Best Practices](#e2e-best-practices)
9. [Testing Major Features](#testing-major-features)
10. [Best Practices](#best-practices)
11. [Troubleshooting](#troubleshooting)

## Overview

The frontend test suite uses multiple testing tools:

- **Vitest**: Unit and integration tests (components, hooks, services)
- **React Testing Library**: Component and hook testing
- **Playwright**: End-to-end (E2E) browser tests

### Test Coverage Goals

CI enforces the Vitest thresholds in `frontend/vite.config.ts` (comment: February 2026 baseline, about 2 percentage points of buffer):

- statements 32, branches 24, functions 35, lines 32

`npm run test:coverage` fails when a threshold is missed. Critical paths still worth covering: components, hooks, services, user interactions, web search. Edge cases: error handling, loading states, empty states, boundary conditions.

### Testing Framework Stack

- **Vitest** 4.x - Fast test runner (Jest-compatible)
- **@testing-library/react** - React component testing
- **@testing-library/jest-dom** - DOM matchers
- **@testing-library/user-event** - User interaction simulation
- **@playwright/test** - E2E browser testing
- **@vitest/ui** - Interactive test UI
- **@vitest/coverage-v8** - Coverage reporting

## Test Structure

Vitest includes `src/**/*.{test,spec}.{ts,tsx}` (`frontend/vite.config.ts`). Tests sit next to the code under `__tests__/` and also under `src/__tests__/`.

```
frontend/
├── src/
│   ├── __tests__/
│   │   ├── setup.ts                         # Vitest setup (starts MSW)
│   │   ├── msw/                             # server, handlers, apiPathGlob
│   │   ├── hooks/                           # useModelComparison*.test.ts, useRateLimitStatus, useConversationHistory, useModelSelection, ...
│   │   ├── services/                        # compareService*.test.ts, authService, adminService, billingService, conversationService, ...
│   │   ├── utils/                           # test-utils.tsx, test-factories.ts, mock-api-responses.ts, index.ts
│   │   └── config/rendererConfigs.test.ts
│   ├── components/comparison/__tests__/     # ComparisonForm, ResultCard, FileUpload, ResultsDisplay, ...
│   ├── components/conversation/__tests__/   # MessageBubble, ConversationItem
│   ├── components/shared/__tests__/         # Button, Input, LoadingSpinner
│   ├── components/auth/__tests__/
│   ├── config/__tests__/deployEnv.test.ts
│   └── preview/__tests__/                   # apiGuard, previewBuild
└── e2e/                                     # Playwright
    ├── 01-unregistered-user-journey.spec.ts
    ├── 02-registration-onboarding.spec.ts
    ├── 03-authenticated-comparison.spec.ts
    ├── 04-conversation-management.spec.ts
    ├── 05-advanced-features.spec.ts
    ├── 06-navigation-content.spec.ts
    ├── 07-admin-functionality.spec.ts
    ├── 08-mobile-platforms.spec.ts
    ├── 09- through 21- and tutorial-*.spec.ts   # layout, a11y, PWA, prerender helpers, ...
    ├── fixtures.ts
    ├── global-setup.ts
    ├── README.md
    ├── FIXTURES.md
    ├── SELECTOR_GUIDE.md
    └── SETUP.md
```

`e2e/` has more specs than the numbered journey files (tutorial, hero, clipboard, prerendered SEO). `ls frontend/e2e/*.spec.ts` is the full set. Web search unit coverage is `src/__tests__/services/compareService.websearch.test.ts`.

## Setup and Prerequisites

### Install Dependencies

```bash
cd frontend
npm install
```

Required testing packages (already in package.json):
- `vitest`: Test runner
- `@testing-library/react`: React component testing
- `@testing-library/jest-dom`: DOM matchers
- `@testing-library/user-event`: User interaction simulation
- `@playwright/test`: E2E testing
- `@vitest/ui`: Vitest UI
- `@vitest/coverage-v8`: Coverage reporting

### Install Playwright Browsers

For E2E tests, install Playwright browsers:

```bash
npx playwright install
```

### Environment Setup

No additional environment setup required for unit/integration tests - they work out of the box!

### E2E Test Setup

E2E tests require additional setup to run the frontend and backend servers. The Playwright configuration automatically handles this, but understanding the setup is helpful for troubleshooting.

#### Playwright Configuration

The Playwright configuration (`frontend/playwright.config.ts`) automatically:

1. **Starts the frontend** (`npm run dev` on `http://localhost:5173`, or `npm run preview` on port 4173 when `PLAYWRIGHT_USE_PREVIEW=true`)
2. **Starts the rendering harness** (`npm run dev` in `rendering-harness/`, `http://127.0.0.1:5174`)
3. **Starts the backend** (`python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000`, cwd `backend/`, ready URL `http://localhost:8000/docs`)
4. **Runs global setup** (`e2e/global-setup.ts`), which POSTs `/api/dev/create-test-user` for the admin user (`role: admin`, `is_admin: true`) and the free-tier user
5. **Retries** once on CI and zero times locally (`retries: process.env.CI ? 1 : 0`)

#### Global Setup

The `global-setup.ts` file runs once before all tests to:

- Wait for backend to be ready
- Create test users (admin and regular users) if they don't exist
- Set up any required test data

#### Requirements

**1. Python 3.11+ Installed**

The backend server requires Python. Verify installation:

```bash
python3 --version  # Should be 3.11 or higher
```

**2. Backend Dependencies**

Backend dependencies should be installed:

```bash
cd backend
pip install -r requirements.txt
```

**3. Environment Variables (Optional)**

You can override default test credentials via environment variables:

```bash
# Test User Credentials (tier-based users)
export TEST_FREE_EMAIL="free@test.com"
export TEST_FREE_PASSWORD="Test12345678/"
export TEST_STARTER_EMAIL="starter@test.com"
export TEST_STARTER_PASSWORD="Test12345678/"
export TEST_STARTER_PLUS_EMAIL="starter_plus@test.com"
export TEST_STARTER_PLUS_PASSWORD="Test12345678/"
export TEST_PRO_EMAIL="pro@test.com"
export TEST_PRO_PASSWORD="Test12345678/"
export TEST_PRO_PLUS_EMAIL="pro_plus@test.com"
export TEST_PRO_PLUS_PASSWORD="Test12345678/"

# Admin Credentials
export ADMIN_EMAIL="admin@example.com"
export ADMIN_PASSWORD="AdminPassword123!"

# Base URL (if different from default)
export PLAYWRIGHT_BASE_URL="http://localhost:3000"
```

#### How E2E Tests Work

1. **Playwright starts both servers** (frontend and backend) automatically
2. **Global setup runs** to ensure test users exist
3. **Tests execute** using fixtures or manual login
4. **Servers shut down** automatically after tests complete

#### Common E2E Setup Issues

**Backend Not Starting**

**Symptom**: Comparison/websearch tests fail with timeout errors

**Solution**:
- Ensure Python 3.11+ is installed and in PATH
- Ensure backend dependencies are installed
- Check that port 8000 is not already in use

**Test Users Don't Exist**

**Symptom**: Authentication tests fail

**Solution**:
- `e2e/global-setup.ts` creates the admin and free user through `POST /api/dev/create-test-user` (admin payload sets `role`, `is_admin`, and `subscription_tier: pro_plus`)
- Registration in the UI creates a regular user. The dev endpoint is what marks the admin used by `adminPage`

**Port Conflicts**

**Symptom**: Tests fail to start servers

**Solution**:
- Stop any existing servers on ports 5173 (frontend) or 8000 (backend)
- Or set `reuseExistingServer: true` in config (already set for local development)

#### Manual Setup (If Needed)

If automatic setup fails, you can manually:

1. **Start backend**:
   ```bash
   cd backend
   python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

2. **Start frontend** (in another terminal):
   ```bash
   cd frontend
   npm run dev
   ```

3. **Run tests**:
   ```bash
   cd frontend
   npm run test:e2e
   ```

## Running Tests

### Unit and Integration Tests (Vitest)

```bash
# Run tests in watch mode (default)
npm run test

# Run tests once (CI mode)
npm run test:run

# Run tests with UI
npm run test:ui

# Run tests with coverage
npm run test:coverage

# Run a specific test file
npm run test src/components/comparison/__tests__/ComparisonForm.test.tsx

# Run tests whose path matches a pattern
npm run test ComparisonForm
```

Preview-build guards (noindex, no analytics, mock API) live in `src/config/__tests__/deployEnv.test.ts` and `src/preview/__tests__/`. After `npm run build:preview`, `npm run check:preview-dist` asserts `dist/` is preview-safe.

### E2E Tests (Playwright)

```bash
# Run all E2E tests
npm run test:e2e

# Run E2E tests in UI mode (interactive)
npm run test:e2e:ui

# Run E2E tests in headed mode (see browser)
npm run test:e2e:headed

# Run specific E2E test file
npx playwright test e2e/01-unregistered-user-journey.spec.ts
npx playwright test e2e/03-authenticated-comparison.spec.ts

# Run tests matching pattern
npx playwright test e2e/ --grep "registration"
npx playwright test e2e/ --grep "admin"

# Run tests in specific browser
npx playwright test --project=chromium
npx playwright test --project=firefox

# Run mobile tests
npm run test:e2e:mobile              # Run on iPhone 12 and Pixel 5
npm run test:e2e:mobile:ios           # Run only iOS tests
npm run test:e2e:mobile:android       # Run only Android tests
npm run test:e2e:mobile:all          # Run all mobile platform tests

# Run tests on specific mobile device
npx playwright test --project="Mobile Safari - iPhone 12"
npx playwright test --project="Mobile Chrome - Pixel 5"
npx playwright test --project="Mobile Safari - iPad Pro"
```

### Advanced Vitest Options

```bash
# Run tests whose name matches (Vitest: -t / --testNamePattern)
npm run test -- -t "MyComponent"

# Run tests in a specific file
npm run test -- src/__tests__/hooks/useMyHook.test.ts

# Update snapshots
npm run test -- -u

# Verbose reporter
npm run test -- --reporter=verbose

# One file at a time
npm run test -- --no-file-parallelism
```

Playwright's name filter is `--grep`. Vitest's is `-t`.

### Coverage Reports

```bash
# Generate coverage report
npm run test:coverage

# Coverage reports (cwd frontend/):
# - Terminal output
# - coverage/index.html (HTML)
# - coverage/coverage-final.json (Vitest json reporter)
```

## Test Configuration

### Vitest Configuration

Configuration is in `frontend/vite.config.ts`:

```typescript
test: {
  globals: true,
  environment: 'jsdom',
  setupFiles: './src/__tests__/setup.ts',
  css: true,
  include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
  exclude: [
    '**/node_modules/**',
    '**/dist/**',
    'e2e/**', // E2E tests excluded from Vitest
  ],
  coverage: {
    provider: 'v8',
    reporter: ['text', 'json', 'html'],
    exclude: [
      'node_modules/',
      'src/__tests__/',
      'e2e/**',
      '**/*.d.ts',
      '**/*.config.*',
    ],
  },
}
```

The live `coverage` block also excludes `**/*.test.{ts,tsx}`, `**/*.spec.{ts,tsx}`, and `**/mockData`, and sets `thresholds` (statements 32, branches 24, functions 35, lines 32). `npm run test:coverage` fails when those thresholds are missed.

### Playwright Configuration

Configuration is in `frontend/playwright.config.ts`:

- **Base URL**: `http://localhost:5173` (or `PLAYWRIGHT_BASE_URL` env var)
- **Web Server**: Automatically starts dev server before tests
- **Browsers**: Chromium, Firefox, WebKit
- **Retries**: 1 retry on CI, 0 locally
- **Projects**: chromium, firefox, webkit, and the mobile device projects listed under [Mobile Device Configuration](#mobile-device-configuration). `npm run test:e2e` runs every project. CI's cross-browser job runs five of them (see [CI/CD Integration](#cicd-integration))
- **Screenshots/Videos**: Captured on failure

## Writing Tests

### Component Test Example

```typescript
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderWithProviders } from '@/__tests__/utils';
import MyComponent from '../components/MyComponent';

describe('MyComponent', () => {
  it('should render correctly', () => {
    render(<MyComponent />);
    expect(screen.getByText('Hello')).toBeInTheDocument();
  });

  it('should handle user interaction', async () => {
    const { user } = renderWithProviders(<MyComponent />);
    
    const button = screen.getByRole('button', { name: 'Click me' });
    await user.click(button);
    
    expect(screen.getByText('Clicked!')).toBeInTheDocument();
  });

  it('should render with authentication', () => {
    const mockUser = createMockUser({ email: 'test@example.com' });
    
    renderWithProviders(<MyComponent />, {
      authState: { user: mockUser, isAuthenticated: true },
    });
    
    expect(screen.getByText('Welcome, test@example.com')).toBeInTheDocument();
  });
});
```

### Hook Test Example

```typescript
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMyHook } from '../hooks/useMyHook';

describe('useMyHook', () => {
  it('should return initial state', () => {
    const { result } = renderHook(() => useMyHook());
    expect(result.current.value).toBe(0);
  });

  it('should update state', () => {
    const { result } = renderHook(() => useMyHook());
    
    act(() => {
      result.current.increment();
    });
    
    expect(result.current.value).toBe(1);
  });
});
```

### Service Test Example (MSW — preferred)

Vitest boots **MSW** in [`frontend/src/__tests__/setup.ts`](../../frontend/src/__tests__/setup.ts). Prefer intercepting **`/api/...`** with `server.use(http.get|post(...))` and asserting on the **real `apiClient`**, rather than mocking `../../services/api/client`.

```typescript
import { http, HttpResponse } from 'msw';
import { describe, it, expect, beforeEach } from 'vitest';
import { ApiError } from '../../services/api/errors';
import * as billingService from '../../services/billingService';
import { apiPathGlob } from '../msw/paths';
import { server } from '../msw/server';

describe('billingService', () => {
  beforeEach(() => server.resetHandlers());

  it('returns checkout URL', async () => {
    server.use(
      http.post(apiPathGlob('/api/billing/create-checkout-session'), () =>
        HttpResponse.json({ url: 'https://checkout.example/session' }),
      ),
    );
    await expect(billingService.createSubscriptionCheckoutSession('starter')).resolves.toBe(
      'https://checkout.example/session',
    );
  });

  it('maps HTTP errors to ApiError', () => {
    server.use(
      http.post(apiPathGlob('/api/billing/create-checkout-session'), () =>
        HttpResponse.json({ detail: 'Stripe not configured' }, { status: 503 }),
      ),
    );
    return expect(billingService.createSubscriptionCheckoutSession('pro')).rejects.toThrow(ApiError);
  });
});
```

**SSE / compare-stream**: return `text/event-stream` with `data: {...}\n\n` chunks (see [`compareService` tests](../../frontend/src/__tests__/services/compareService.test.ts)).

### Hook tests: mock modules, not `apiClient`

For hooks, mock **`services` or `sseProcessor`** with `vi.mock(...)` and assert orchestration behavior; reserve MSW + real `apiClient` for **`__tests__/services/**`** suites.

```typescript
import { vi } from 'vitest';

vi.mock('../../services/compareService', () => ({
  getRateLimitStatus: vi.fn(),
}));
```

### Testing Async Operations

```typescript
import { waitFor } from '@testing-library/react';

it('should handle async data loading', async () => {
  render(<MyComponent />);
  
  // Wait for async operation
  await waitFor(() => {
    expect(screen.getByText('Loaded!')).toBeInTheDocument();
  });
});
```

## Test Utilities

Test utilities are in `src/__tests__/utils/` and can be imported from `@/__tests__/utils`.

### Custom Render Function

`renderWithProviders` wraps components with necessary providers:

```typescript
import { renderWithProviders, createMockUser } from '@/__tests__/utils';

const mockUser = createMockUser({ email: 'test@example.com' });

const { getByText } = renderWithProviders(<MyComponent />, {
  authState: { user: mockUser, isAuthenticated: true },
  route: '/dashboard',
});
```

**Options:**
- `authState`: Initial authentication state
- `route`: Custom route path
- `withRouter`: Wrap with Router (default: true)
- `withAuth`: Wrap with AuthProvider (default: true)

### Test Data Factories

Create mock data with sensible defaults:

```typescript
import {
  createMockUser,
  createMockAdminUser,
  createMockCompareResponse,
  createMockModel,
  createMockWebSearchResult,  // Web search mock data
} from '@/__tests__/utils';

const user = createMockUser({ subscription_tier: 'pro' });
const admin = createMockAdminUser();
const response = createMockCompareResponse(['gpt-4', 'claude-3']);
const model = createMockModel({ id: 'gpt-4', name: 'GPT-4', supports_web_search: true });
```

**Re-exported from `@/__tests__/utils` (`src/__tests__/utils/index.ts`):**
- `createMockUser`, `createMockAdminUser`, `createMockPremiumUser` (`subscription_tier: 'premium'` in the factory; app tiers in `backend/app/config/constants.py` are `free`, `starter`, `starter_plus`, `pro`, `pro_plus`)
- `createMockModel`, `createMockModelsByProvider`
- `createMockConversationMessage`, `createMockStoredMessage`
- `createMockCompareResponse`, `createMockRateLimitStatus`
- `createMockStreamEvent`, `createMockStreamEvents`

`createMockWebSearchResult` and `createMockWebSearchResults` live in `src/__tests__/utils/test-factories.ts` and are not re-exported from the barrel. Import them from that file. The web search result fields are `title`, `url`, `snippet`, and `source`.

### Mock API Responses

Mock response data for all endpoints:

```typescript
import { mockCompareResponse, mockLoginResponse } from '@/__tests__/utils';

const compareResponse = mockCompareResponse(payload, {
  metadata: customMetadata,
});
const loginResponse = mockLoginResponse({ email: 'user@example.com' });
```

`mock-api-responses.ts` exports those helpers, plus `mockCompareStreamResponse`, conversation mocks, and error helpers. Web-search cases go through `compareStream` in `compareService.websearch.test.ts`.

### Mocking services

Prefer MSW for service tests (see above). For a hook, `vi.mock` the service module:

```typescript
import { vi } from 'vitest';

vi.mock('../../services/compareService', () => ({
  compareStream: vi.fn(),
  getRateLimitStatus: vi.fn(),
}));
```

Web search rides on `compareStream` (`enable_web_search`). Coverage is `src/__tests__/services/compareService.websearch.test.ts`.

## E2E Testing with Playwright

> **Note**: E2E tests were restructured in January 2025 to focus on **user journeys** rather than technical features. Tests are now organized by user workflows (unregistered → registered → advanced features) for better maintainability and user-centric testing.

### Writing E2E Tests

E2E tests are written from a **user experience perspective**, focusing on real user workflows:

```typescript
import { test, expect } from './fixtures'; // Use fixtures for authenticated state

// Example: Unregistered user journey
test('Unregistered user can perform a comparison', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  
  // Enter comparison prompt
  const inputField = page.getByTestId('comparison-input-textarea');
  await inputField.fill('What is artificial intelligence?');
  
  // Select models (unregistered users limited to 3)
  const modelCheckboxes = page.locator('input[type="checkbox"]');
  const modelsToSelect = Math.min(3, await modelCheckboxes.count());
  for (let i = 0; i < modelsToSelect; i++) {
    await modelCheckboxes.nth(i).check();
  }
  
  // Submit comparison
  await page.getByTestId('comparison-submit-button').click();
  
  // Wait for results
  const results = page.locator('[data-testid^="result-card-"], .result-card');
  await expect(results.first()).toBeVisible({ timeout: 30000 });
});

// Example: Using fixtures for authenticated tests
test('User can perform a complete comparison', async ({ authenticatedPage }) => {
  // authenticatedPage is already logged in and ready
  const inputField = authenticatedPage.getByTestId('comparison-input-textarea');
  await inputField.fill('Explain machine learning.');
  
  // Select multiple models
  const modelCheckboxes = authenticatedPage.locator('input[type="checkbox"]');
  await modelCheckboxes.first().check();
  
  // Submit and verify results
  await authenticatedPage.getByTestId('comparison-submit-button').click();
  const results = authenticatedPage.locator('.result-card');
  await expect(results.first()).toBeVisible({ timeout: 30000 });
});
```

### E2E Test Structure

Tests are organized by user journey with clear, descriptive test names:

```typescript
import { test, expect } from './fixtures';

test.describe('Authenticated User Comparison Flow', () => {
  test('User can perform a complete comparison', async ({ authenticatedPage }) => {
    await test.step('Enter comparison prompt', async () => {
      const inputField = authenticatedPage.getByTestId('comparison-input-textarea');
      await inputField.fill('What are the key differences between supervised and unsupervised learning?');
    });

    await test.step('Select multiple models', async () => {
      const modelCheckboxes = authenticatedPage.locator('input[type="checkbox"]');
      await modelCheckboxes.first().check();
      await modelCheckboxes.nth(1).check();
    });

    await test.step('Submit and verify results', async () => {
      await authenticatedPage.getByTestId('comparison-submit-button').click();
      const results = authenticatedPage.locator('.result-card');
      await expect(results.first()).toBeVisible({ timeout: 30000 });
    });
  });
});
```

### Using Test Steps

Break complex user workflows into logical steps:

```typescript
test('User can register and perform first comparison', async ({ page }) => {
  await test.step('Register new account', async () => {
    await page.goto('/');
    await page.getByTestId('nav-sign-up-button').click();
    await page.waitForSelector('[data-testid="auth-modal"]');
    await page.locator('input[type="email"]').first().fill('test@example.com');
    await page.locator('input[type="password"]').first().fill('Password123!');
    await page.getByTestId('register-submit-button').click();
    await expect(page.getByTestId('user-menu-button')).toBeVisible({ timeout: 10000 });
  });

  await test.step('Perform first comparison', async () => {
    const inputField = page.getByTestId('comparison-input-textarea');
    await inputField.fill('What is Python?');
    await page.locator('input[type="checkbox"]').first().check();
    await page.getByTestId('comparison-submit-button').click();
    const results = page.locator('.result-card');
    await expect(results.first()).toBeVisible({ timeout: 30000 });
  });
});
```

### E2E Test Files (User Journey Focused)

Tests are organized by user journey and real-world workflows:

- **`01-unregistered-user-journey.spec.ts`**: First-time visitor experience, unregistered comparisons, rate limits, sign-up prompts
- **`02-registration-onboarding.spec.ts`**: User registration, email verification, login/logout flows, first comparison
- **`03-authenticated-comparison.spec.ts`**: Core comparison functionality, model selection, streaming results, follow-up conversations
- **`04-conversation-management.spec.ts`**: Conversation history, saving, loading, deleting, continuing conversations
- **`05-advanced-features.spec.ts`**: Web search functionality, file uploads, saved model selections, model filtering
- **`06-navigation-content.spec.ts`**: Footer navigation, SEO content pages, scroll behavior, consistent navigation
- **`07-admin-functionality.spec.ts`**: Admin panel access, user management, filtering, statistics, user CRUD operations
- **`08-mobile-platforms.spec.ts`**: Mobile-specific functionality, touch interactions, responsive design, mobile navigation

### E2E Test Fixtures

Fixtures provide reusable setup code that prepares your test environment. Instead of writing login/navigation code in every test, you use fixtures that handle this automatically.

The `fixtures.ts` file provides comprehensive test fixtures for common scenarios. Import fixtures in your tests:

```typescript
import { test, expect } from './fixtures';

test('My test', async ({ freeTierPage }) => {
  // freeTierPage is already logged in as a free tier user
  await freeTierPage.getByTestId('comparison-input-textarea').fill('Test input')
});
```

#### Authentication Fixtures

**Subscription Tier Fixtures**

Use these when you need to test tier-specific functionality:

```typescript
// Free tier user (default registered user)
test('Free tier test', async ({ freeTierPage }) => {
  // Already logged in as free tier user
});

// Starter tier user
test('Starter tier test', async ({ starterTierPage }) => {
  // Already logged in as starter tier user
  // Note: User must be upgraded to starter tier in backend/admin
});

// Starter Plus tier user
test('Starter Plus tier test', async ({ starterPlusTierPage }) => {
  // Already logged in as starter_plus tier user
});

// Pro tier user
test('Pro tier test', async ({ proTierPage }) => {
  // Already logged in as pro tier user
});

// Pro Plus tier user
test('Pro Plus tier test', async ({ proPlusTierPage }) => {
  // Already logged in as pro_plus tier user
});
```

**User Role Fixtures**

```typescript
// Admin user (already on admin panel)
test('Admin test', async ({ adminPage }) => {
  // Already logged in as admin and on /admin page
  const userList = adminPage.locator('[data-testid="user-list"]')
  await expect(userList).toBeVisible()
});

// Moderator user
test('Moderator test', async ({ moderatorPage }) => {
  // Already logged in as moderator
  // Note: User must have moderator role set in backend/admin
});

// Generic authenticated user (free tier)
test('Authenticated test', async ({ authenticatedPage }) => {
  // Already logged in as free tier user
  // Use when tier doesn't matter
});
```

**Unregistered User Fixture**

```typescript
// Unregistered (unauthenticated) user
test('Unregistered test', async ({ unregisteredPage }) => {
  // All cookies and storage cleared
  // No user menu visible
  const signUpButton = unregisteredPage.getByTestId('nav-sign-up-button')
  await expect(signUpButton).toBeVisible()
});
```

#### Page Navigation Fixtures

Use these when you need to start on a specific page:

```typescript
// Comparison page (home page with form ready)
test('Comparison test', async ({ comparisonPage }) => {
  // Already on / with comparison form visible
  await comparisonPage.getByTestId('comparison-input-textarea').fill('Test')
});

// Admin panel page
test('Admin panel test', async ({ adminPanelPage }) => {
  // Already on /admin as admin user
});

// Content pages
test('About page test', async ({ aboutPage }) => {
  // Already on /about
});

test('FAQ page test', async ({ faqPage }) => {
  // Already on /faq
});

test('Features page test', async ({ featuresPage }) => {
  // Already on /features
});

test('Privacy page test', async ({ privacyPage }) => {
  // Already on /privacy-policy
});

test('Terms page test', async ({ termsPage }) => {
  // Already on /terms-of-service
});
```

#### Test Data Helpers

Generate test data dynamically:

```typescript
test('Test with generated data', async ({ page, testData }) => {
  const email = testData.generateEmail('user')
  // email = "user-1234567890-1234@example.com"

  const password = testData.generatePassword()
  // password = "TestPassword123!"

  const comparisonInput = testData.generateComparisonInput()
  // Random comparison prompt from predefined list
});
```

#### API Helpers

Wait for API calls or mock responses:

```typescript
test('Test with API wait', async ({ page, apiHelpers }) => {
  // Wait for a specific API call to complete
  await apiHelpers.waitForApiCall('/api/compare-stream', 30000)

  // Or wait for a pattern
  await apiHelpers.waitForApiCall(/\/api\/models/, 10000)
});

test('Test with mocked API', async ({ page, apiHelpers }) => {
  // Mock an API response
  await apiHelpers.mockApiResponse('/api/models', {
    models: [{ id: 'test-model', name: 'Test Model' }],
  })

  // Now API calls to /api/models will return mocked data
});
```

#### Combining Fixtures

You can use multiple fixtures in a single test:

```typescript
test('Complex test', async ({ freeTierPage, testData, apiHelpers }) => {
  // freeTierPage is already logged in
  const input = testData.generateComparisonInput()

  await apiHelpers.waitForApiCall('/api/compare-stream')
  await freeTierPage.getByTestId('comparison-input-textarea').fill(input)
  // ... rest of test
});
```

#### Fixture Examples

**Example 1: Testing Free Tier Limits**

```typescript
import { test, expect } from './fixtures';

test('Free tier has 3 model limit', async ({ freeTierPage }) => {
  // Already logged in as free tier user
  const modelCheckboxes = freeTierPage.locator('input[type="checkbox"]')
  const count = await modelCheckboxes.count()

  // Free tier can select up to 3 models
  expect(count).toBeLessThanOrEqual(3)
});
```

**Example 2: Testing Admin Functionality**

```typescript
import { test, expect } from './fixtures';

test('Admin can view user list', async ({ adminPage }) => {
  // Already on admin panel
  const userList = adminPage.locator('[data-testid="user-list"]')
  await expect(userList).toBeVisible()

  const userRows = adminPage.locator('tbody tr')
  const count = await userRows.count()
  expect(count).toBeGreaterThan(0)
});
```

**Example 3: Testing Unregistered User Flow**

```typescript
import { test, expect } from './fixtures';

test('Unregistered user sees sign up prompt', async ({ unregisteredPage }) => {
  // Already unregistered (no auth)
  const signUpButton = unregisteredPage.getByTestId('nav-sign-up-button')
  await expect(signUpButton).toBeVisible()

  const comparisonInput = unregisteredPage.getByTestId('comparison-input-textarea')
  await expect(comparisonInput).toBeVisible()
});
```

**Example 4: Testing with Generated Data**

```typescript
import { test, expect } from './fixtures';

test('User can register with unique email', async ({ page, testData }) => {
  const uniqueEmail = testData.generateEmail('newuser')

  await page.goto('/')
  await page.getByTestId('nav-sign-up-button').click()
  await page.locator('input[type="email"]').first().fill(uniqueEmail)
  await page.locator('input[type="password"]').first().fill(testData.generatePassword())
  await page.getByTestId('register-submit-button').click()

  // Verify registration succeeded
  await expect(page.getByTestId('user-menu-button')).toBeVisible({ timeout: 10000 })
});
```

**Example 5: Testing Comparison Flow**

```typescript
import { test, expect } from './fixtures';

test('User can perform comparison', async ({ comparisonPage, testData }) => {
  // Already on comparison page
  const input = testData.generateComparisonInput()

  await comparisonPage.getByTestId('comparison-input-textarea').fill(input)
  await comparisonPage.getByRole('button', { name: /compare|submit/i }).click()

  // Wait for results
  const results = comparisonPage.locator('.result-card')
  await expect(results.first()).toBeVisible({ timeout: 60000 })
});
```

#### Fixture Best Practices

1. **Use the most specific fixture**: If you need a pro tier user, use `proTierPage` instead of `authenticatedPage`
2. **Combine fixtures**: Use `testData` and `apiHelpers` with authentication fixtures
3. **Don't duplicate setup**: If a fixture already does what you need, use it instead of writing custom setup
4. **Use unregistered fixture**: Use `unregisteredPage` when testing unauthenticated flows
5. **Override credentials**: Use environment variables for CI/CD or different test environments

#### Fixture Troubleshooting

**Fixture fails to authenticate**

- Check that test users exist in the database
- Verify backend is running
- Check environment variables if using custom credentials
- Look at browser console for errors

**Tier-specific fixtures don't work**

- Ensure users are upgraded to the correct tier in backend/admin
- Check that tier upgrade was successful
- Verify user's `subscription_tier` field in database

**Admin fixture fails**

- Ensure admin user exists with `is_admin=true` and `role='admin'`
- Verify admin user can access `/admin` route
- Check backend logs for authorization errors

### E2E Test Selectors

`data-testid` attributes provide stable selectors that don't break when CSS classes change. This guide explains how to add `data-testid` attributes to components and use them in tests.

#### Why Use data-testid?

`data-testid` attributes provide:

- **Stable selectors** that don't break when CSS classes change
- **Clear intent** - explicitly marked for testing
- **Better maintainability** - easier to find and update test selectors

#### Adding data-testid Attributes

Add `data-testid` attributes to key UI elements. Here are examples for common components:

**Navigation Buttons**

```tsx
// File: frontend/src/components/layout/Navigation.tsx
<button
  className="nav-button-text"
  onClick={onSignInClick}
  data-testid="nav-sign-in-button"
>
  Sign In
</button>
<button
  className="nav-button-primary"
  onClick={onSignUpClick}
  data-testid="nav-sign-up-button"
>
  Sign Up
</button>
```

**Auth Modal**

`frontend/src/components/auth/AuthModal.tsx` sets `data-testid="auth-modal"` on the dialog.

```tsx
<div className="auth-modal" data-testid="auth-modal">
```

**Login Form**

```tsx
// File: frontend/src/components/auth/LoginForm.tsx
<input
  id="email"
  type="email"
  value={email}
  onChange={(e) => setEmail(e.target.value)}
  placeholder="your@email.com"
  required
  autoComplete="email"
  disabled={isLoading}
  data-testid="login-email-input"
/>

<input
  id="password"
  type={showPassword ? 'text' : 'password'}
  value={password}
  onChange={(e) => setPassword(e.target.value)}
  placeholder="Password"
  required
  autoComplete="current-password"
  disabled={isLoading}
  data-testid="login-password-input"
/>

<button
  type="submit"
  className="auth-submit-button"
  disabled={isLoading}
  data-testid="login-submit-button"
>
  {isLoading ? 'Signing in...' : 'Sign In'}
</button>
```

**Register Form**

`frontend/src/components/auth/RegisterForm.tsx` sets test ids on the confirm-password field and the submit button.

```tsx
data-testid="register-confirm-password-input"
data-testid="register-submit-button"
```

The email and password inputs in that file are selected by label or `input[type]`.

**Comparison Form**

```tsx
// File: frontend/src/components/comparison/ComparisonForm.tsx
<textarea
  ref={textareaRef}
  value={input}
  onChange={(e) => setInput(e.target.value)}
  placeholder="Enter your input here..."
  className="hero-input-textarea"
  rows={1}
  data-testid="comparison-input-textarea"
/>

<button
  onClick={onSubmitClick}
  disabled={/* ... */}
  className="textarea-icon-button submit-button"
  data-testid="comparison-submit-button"
>
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M7 14l5-5 5 5" stroke="currentColor" strokeWidth="2" />
  </svg>
</button>
```

**Model Selection**

`frontend/src/components/comparison/ModelsSection.tsx` sets `data-testid={`model-checkbox-${model.id}`}` on each model checkbox. Provider headers are selected by their visible name.

```tsx
<input
  type="checkbox"
  checked={isSelected}
  disabled={isDisabled}
  onChange={() => !isDisabled && handleModelToggle(model.id)}
  className="model-checkbox"
  data-testid={`model-checkbox-${model.id}`}
/>
```

**Results Display**

`frontend/src/components/comparison/ResultCard.tsx` marks each answer with the class `result-card`. Select it with `page.locator('.result-card')`. Related test ids on the results chrome: `results-model-pager`, `results-tab-swipe-hint`, `share-comparison-button`, `show-all-results-button`, `breakout-button`.

**User Menu**

```tsx
// File: frontend/src/components/auth/UserMenu.tsx
<button
  className="user-menu-button"
  onClick={handleMenuToggle}
  data-testid="user-menu-button"
>
  {/* ... */}
</button>

<button
  onClick={handleLogout}
  data-testid="logout-button"
>
  Logout
</button>
```

#### Using Selectors in Tests

Update E2E tests to use `data-testid` attributes:

**Before (fragile selectors):**

```typescript
const signUpButton = page.getByRole('button', { name: /sign up|register|create account/i })
await signUpButton.click()

await page.fill('input[type="email"]', testEmail)
await page.fill('input[type="password"]', testPassword)
```

**After (stable selectors):**

```typescript
const signUpButton = page.getByTestId('nav-sign-up-button')
await signUpButton.click()

await page.getByLabel(/email/i).fill(testEmail)
await page.getByLabel(/^password$/i).fill(testPassword)
await page.getByTestId('register-confirm-password-input').fill(testPassword)
await page.getByTestId('register-submit-button').click()
```

**Comparison Test Example:**

```typescript
// Before:
const inputField = page.locator('textarea, input[type="text"]').first()
await inputField.fill(testInput)

const modelCheckboxes = page.locator('input[type="checkbox"]')
await modelCheckboxes.first().check()

const compareButton = page.getByRole('button', { name: /compare|submit|run/i })
await compareButton.click()

// After:
await page.getByTestId('comparison-input-textarea').fill(testInput)

// Option 1: Select by specific model ID
await page.getByTestId('model-checkbox-openai/gpt-4').check()

// Option 2: Select first available model checkbox
const firstCheckbox = page.locator('[data-testid^="model-checkbox-"]').first()
await firstCheckbox.check()

await page.getByTestId('comparison-submit-button').click()

// Wait for results (class on ResultCard; there is no result-card-* test id)
await expect(page.locator('.result-card').first()).toBeVisible({ timeout: 30000 })
```

#### Quick Reference: Common Selectors

| Element                 | data-testid                 | Usage in Tests                                    |
| ----------------------- | --------------------------- | ------------------------------------------------- |
| Sign In Button          | `nav-sign-in-button`        | `page.getByTestId('nav-sign-in-button')`          |
| Sign Up Button          | `nav-sign-up-button`        | `page.getByTestId('nav-sign-up-button')`          |
| Login Email Input       | `login-email-input`         | `page.getByTestId('login-email-input')`           |
| Login Password Input    | `login-password-input`      | `page.getByTestId('login-password-input')`        |
| Login Submit            | `login-submit-button`       | `page.getByTestId('login-submit-button')`         |
| Register confirm password | `register-confirm-password-input` | `page.getByTestId('register-confirm-password-input')` |
| Register Submit         | `register-submit-button`    | `page.getByTestId('register-submit-button')`      |
| Comparison Textarea     | `comparison-input-textarea` | `page.getByTestId('comparison-input-textarea')`   |
| Comparison Submit       | `comparison-submit-button`  | `page.getByTestId('comparison-submit-button')`    |
| Model Checkbox          | `model-checkbox-{modelId}`  | `page.getByTestId('model-checkbox-openai/gpt-4')` |
| Result card             | class `result-card`         | `page.locator('.result-card')`                    |
| User Menu               | `user-menu-button`          | `page.getByTestId('user-menu-button')`            |
| Logout Button           | `logout-button`             | `page.getByTestId('logout-button')`               |

#### Selector Best Practices

1. **Use descriptive names**: `comparison-input-textarea` is better than `input-1`
2. **Include context**: `login-email-input` is better than `email-input`
3. **Be consistent**: Use kebab-case for all `data-testid` values
4. **Don't overuse**: Only add `data-testid` to elements that tests actually need to interact with
5. **Prefer semantic selectors first**: Use `getByRole`, `getByText`, `getByLabelText` when possible, fallback to `data-testid`
6. **Document**: Keep selector guide updated as you add new test IDs

#### Testing Your Selector Changes

1. **Add data-testid attributes** to components
2. **Update test selectors** to use `getByTestId()`
3. **Run tests** to verify:
   ```bash
   npm run test:e2e
   ```
4. **Fix any issues** - if selectors don't work, check:
   - Is the `data-testid` attribute correctly added?
   - Is the element visible when the test runs?
   - Are there timing issues (add `await page.waitForLoadState('networkidle')`)?

### E2E Best Practices

1. **User-Centric Approach**: Write tests from the user's perspective, focusing on what users see and do
2. **Use data-testid attributes**: Add `data-testid` to key UI elements for stable selectors (see [E2E Test Selectors](#e2e-test-selectors) section)
3. **Wait for network idle**: Use `await page.waitForLoadState('networkidle')` after navigation
4. **Meaningful test names**: Describe what the test verifies from a user perspective
5. **Keep tests independent**: Each test should run in isolation
6. **Use test fixtures**: Leverage fixtures from `fixtures.ts` for authenticated state and common scenarios (see [E2E Test Fixtures](#e2e-test-fixtures) section)
7. **Organize by user journey**: Group tests by user workflows rather than technical features
8. **Graceful error handling**: Handle cases where features might not be available (e.g., backend not running)
9. **Use test steps**: Break complex workflows into logical steps using `test.step()`
10. **Prefer semantic selectors**: Use `getByRole`, `getByText`, `getByLabelText` when possible, fallback to `data-testid`

### Mobile Testing

Playwright supports comprehensive mobile device testing through device emulation. All E2E tests automatically run on configured mobile devices, ensuring your application works correctly on iOS and Android platforms.

#### Mobile Device Configuration

Mobile devices are configured in `playwright.config.ts`:

**iOS Devices:**
- iPhone SE (smallest iPhone)
- iPhone 12 (standard iPhone)
- iPhone 13 Pro (Pro iPhone)
- iPhone 14 Pro Max (large iPhone)
- iPad Mini (small iPad)
- iPad Pro (large iPad)

**Android Devices:**
- Pixel 5 (standard Android phone)
- Pixel 7 (larger Android phone)
- Galaxy S21 (Samsung phone)
- Galaxy Tab S4 (Android tablet)

#### Running Mobile Tests

```bash
# Run all tests (including mobile devices)
npm run test:e2e

# Run only mobile tests (iPhone 12 and Pixel 5)
npm run test:e2e:mobile

# Run only iOS tests
npm run test:e2e:mobile:ios

# Run only Android tests
npm run test:e2e:mobile:android

# Run mobile-specific test suite
npm run test:e2e:mobile:all

# Run on specific device
npx playwright test --project="Mobile Safari - iPhone 12"
npx playwright test --project="Mobile Chrome - Pixel 5"
npx playwright test --project="Mobile Safari - iPad Pro"
```

#### Mobile-Specific Test Suite

The `08-mobile-platforms.spec.ts` file contains comprehensive mobile-specific tests covering:

- **Touch Interactions**: Tap, swipe, and gesture support
- **Mobile Navigation**: Mobile menus, hamburger menus, navigation patterns
- **Responsive Design**: Viewport adaptation, no horizontal scrolling
- **Mobile Keyboard**: Keyboard appearance, dismissal, input handling
- **Touch Targets**: Minimum size requirements (44x44px)
- **Mobile Forms**: Form interactions optimized for touch
- **Performance**: Load times and asset loading on mobile
- **Mobile Comparison Flow**: Complete user journey on mobile devices

#### Mobile Testing Best Practices

1. **Use Touch Interactions**: Prefer `tap()` over `click()` for mobile-specific tests
   ```typescript
   // Mobile-friendly
   await button.tap()
   
   // Also works (Playwright converts automatically)
   await button.click()
   ```

2. **Check Touch Target Sizes**: Ensure interactive elements are at least 44x44px
   ```typescript
   const box = await button.boundingBox()
   expect(box.width).toBeGreaterThanOrEqual(44)
   expect(box.height).toBeGreaterThanOrEqual(44)
   ```

3. **Test Viewport Dimensions**: Verify content adapts to mobile viewports
   ```typescript
   const viewport = page.viewportSize()
   expect(viewport.width).toBeLessThan(1024) // Mobile viewport
   ```

4. **Handle Mobile Keyboard**: Account for keyboard appearance/disappearance
   ```typescript
   await input.tap()
   await page.waitForTimeout(500) // Wait for keyboard
   await input.fill('text')
   await input.blur() // Dismiss keyboard
   ```

5. **Test Responsive Layout**: Ensure no horizontal scrolling
   ```typescript
   const bodyWidth = await page.evaluate(() => document.body.scrollWidth)
   const viewportWidth = page.viewportSize()!.width
   expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 10)
   ```

6. **Mobile-Specific Selectors**: Some elements may be hidden/shown differently on mobile
   ```typescript
   const mobileMenu = page.getByTestId('mobile-menu-button')
   if (await mobileMenu.isVisible()) {
     await mobileMenu.tap()
   }
   ```

#### Mobile Test Example

```typescript
import { test, expect } from './fixtures'

test.describe('Mobile Platform Tests', () => {
  test('Touch interactions work correctly', async ({ page }) => {
    // Tap navigation button
    await page.getByTestId('nav-sign-up-button').tap()
    
    // Verify modal appears
    await expect(page.locator('[data-testid="auth-modal"]')).toBeVisible()
  })

  test('Mobile viewport renders correctly', async ({ page }) => {
    const viewport = page.viewportSize()
    expect(viewport.width).toBeLessThan(1024) // Mobile viewport
    
    // Content should be visible
    await expect(page.getByTestId('comparison-input-textarea')).toBeVisible()
  })
})
```

#### Where mobile projects run

`npm run test:e2e` with no `--project` runs every project in `playwright.config.ts`, including the iPhone, iPad, Pixel, and Galaxy projects.

The CI job **E2E Tests - Cross-Browser & Mobile** (`e2e-test-browsers`) runs five projects, four shards each, on both push and pull request (when the frontend or backend path filter matches): chromium, firefox, webkit, `Mobile Safari - iPhone 12`, `Mobile Chrome - Pixel 5`. The other device projects run when you pass `--project` locally (`npm run test:e2e:mobile` is iPhone 12 and Pixel 5 only).

Playwright:
- Converts `click()` to `tap()` on touch projects
- Uses the device viewport from `devices[...]`
- Keeps projects isolated from each other

#### CI/CD Integration

Tests run automatically in CI/CD pipelines via GitHub Actions. The workflows include comprehensive testing across multiple environments and mobile devices.

**CI workflow** (`.github/workflows/ci.yml`):

1. **Frontend** (when the `frontend` path filter matches, or `workflow_dispatch`):
   - Frontend Lint & Type Check (`frontend-lint`)
   - Frontend Unit Tests (`frontend-test`) — Vitest coverage, Codecov, artifact
   - Frontend Build & Bundle Analysis (`frontend-build`)
   - Lighthouse Performance (`frontend-lighthouse`, `npm run lighthouse:ci`)
   - E2E Tests - Prerendered Build (`e2e-test-prerendered`)

2. **Backend** (when the `backend` path filter matches, or `workflow_dispatch`):
   - Backend Lint & Type Check (`backend-lint`)
   - Backend Tests (`backend-test`) — unit, integration, backend `tests/e2e/`, Alembic, coverage `--fail-under=69.99`

3. **Playwright** (when frontend or backend changes, or `workflow_dispatch`):
   - Critical user flows (`e2e-test-critical`): two Chromium shards
   - Cross-browser and mobile (`e2e-test-browsers`): chromium, firefox, webkit, Mobile Safari (iPhone 12), Mobile Chrome (Pixel 5). Push and pull request both run all five. Each project is four shards
   - Smoke (`e2e-test-smoke`), accessibility (`e2e-test-accessibility`, `frontend/e2e/10-accessibility.spec.ts`)

4. **Other jobs:**
   - Security Scan (`security-scan`): `pip-audit`, `npm audit`, gitleaks
   - Dependency Review (`dependency-review`) on pull requests
   - Rendering Harness Tests when `rendering-harness/**` (and related style/test paths) change
   - Extension Tests when `extension/**`, `packages/compare-core/**`, or `ci.yml` changes
   - Submit URLs to IndexNow on a `master` push when the `seo` filter matches (`scripts/submit-indexnow.sh`). The script exits 0 when the live key file is not deployed yet, on HTTP 429, and on a network error. Any other 4xx exits non-zero and fails this job: the step has no `continue-on-error` and is not wrapped in `|| true`

A push or pull request whose diff is only `**.md`, `docs/**`, or `.gitignore` does not start this workflow (`paths-ignore` on the trigger). When the workflow does start, path filters skip the heavy jobs that do not match the diff. `workflow_dispatch` runs the jobs.

**Bundle Size Check:**

The bundle size check is part of the `frontend-build` job in the CI workflow:
- Bundle size analysis and limit enforcement
- PR comments with bundle analysis
- Uploads bundle analysis artifacts

**Skipping a run:**

GitHub skips `push` and `pull_request` workflows when the commit message contains `[skip ci]`, `[ci skip]`, `[no ci]`, `[skip actions]`, or `[actions skip]`. `workflow_dispatch` still runs.

**Playwright browsers in CI:**

The cross-browser job installs one engine per project through `./.github/actions/install-playwright-browsers`: firefox for the firefox project, webkit for webkit and Mobile Safari, chromium for chromium and Pixel 5. Mobile device projects are Playwright device descriptors; they use those engines.

#### Troubleshooting Mobile Tests

**Tests fail on mobile but pass on desktop:**
- Check touch target sizes (minimum 44x44px)
- Verify responsive CSS is working
- Check for mobile-specific UI elements that may be hidden
- Ensure viewport meta tag is set correctly

**Touch interactions not working:**
- Use `tap()` explicitly for mobile-specific tests
- Verify elements are visible and enabled before tapping
- Add appropriate waits for animations/transitions

**Viewport issues:**
- Verify `viewportSize` matches expected device dimensions
- Check for horizontal scrolling (should be minimal)
- Ensure content adapts to smaller screens

## Testing Major Features

### 1. Model Comparison Testing

**Location**: `src/components/comparison/__tests__/ComparisonForm.test.tsx`, `ResultCard.test.tsx`, and `src/__tests__/hooks/useModelComparison.test.ts`

**Coverage**:
- Comparison form rendering
- Model selection
- Input validation
- Streaming response handling
- Result card display
- Error handling
- Loading states
- Token estimation

**Example**:
```typescript
describe('ComparisonForm', () => {
  it('should render comparison form', () => {
    renderWithProviders(<ComparisonForm />);
    expect(screen.getByPlaceholderText(/enter your prompt/i)).toBeInTheDocument();
  });

  it('should handle model selection', async () => {
    const { user } = renderWithProviders(<ComparisonForm />);
    const modelCheckbox = screen.getByLabelText('GPT-4');
    await user.click(modelCheckbox);
    expect(modelCheckbox).toBeChecked();
  });
});
```

### 2. Web Search Testing

**Location**: `src/__tests__/services/compareService.websearch.test.ts`, `e2e/05-advanced-features.spec.ts`

**Coverage**:
- `enable_web_search` on compare-stream payloads
- Web search-related stream events (`compareService.processStreamEvents`, tool calls)
- E2E: user enables web search for supported models

**Example**: See [`compareService.websearch.test.ts`](../../frontend/src/__tests__/services/compareService.websearch.test.ts) and MSW-backed service tests once migrated.

### 3. Authentication Testing

**Location**: `src/__tests__/services/authService.test.ts`, `e2e/02-registration-onboarding.spec.ts`

**Coverage**:
- Login flow
- Registration flow
- Logout functionality
- Token refresh
- Password reset
- Email verification
- Protected route handling

**Example**:
`src/__tests__/services/authService.test.ts` stubs HTTP with MSW (`server.use(http...)`), the same pattern as the billing example above.

### 4. Conversation History Testing

**Location**: `src/__tests__/hooks/useConversationHistory.test.ts`, `src/__tests__/services/conversationService.test.ts`, `e2e/04-conversation-management.spec.ts`

**Coverage**:
- Conversation list retrieval
- Conversation creation
- Conversation deletion
- Per-model conversation tracking
- Conversation message storage
- Follow-up question handling

**Example**:
`useConversationHistory` takes an options object (`frontend/src/hooks/useConversationHistory.ts`). `src/__tests__/hooks/useConversationHistory.test.ts` calls `renderHook(() => useConversationHistory({ ... }))` and waits with Testing Library's `waitFor`.

### 5. Rate Limiting Testing

**Location**: `src/__tests__/hooks/useRateLimitStatus.test.ts`

**Coverage**:
- Rate limit status fetching
- Credit balance display
- Rate limit warnings
- Over-limit handling
- Reset time display

**Example**:
`useRateLimitStatus` takes `{ isAuthenticated, browserFingerprint }` (`frontend/src/hooks/useRateLimitStatus.ts`). The tests are in `src/__tests__/hooks/useRateLimitStatus.test.ts`.

### 6. File Upload Testing

**Location**: `src/components/comparison/__tests__/FileUpload.test.tsx` and `ComparisonForm.test.tsx`

**Coverage**:
- File selection
- File type validation
- File size validation
- File content extraction
- File display in input
- File removal

**Example**:
```typescript
describe('File Upload', () => {
  it('should handle file selection', async () => {
    const { user } = renderWithProviders(<ComparisonForm />);
    const fileInput = screen.getByLabelText(/upload file/i);
    
    const file = new File(['test content'], 'test.txt', { type: 'text/plain' });
    await user.upload(fileInput, file);
    
    expect(screen.getByText('test.txt')).toBeInTheDocument();
  });
});
```

### 7. Admin Panel Testing

**Location**: `src/__tests__/services/adminService.test.ts`, `e2e/07-admin-functionality.spec.ts`

**Coverage**:
- User list retrieval
- User update functionality
- Role management
- Mock mode toggling
- Statistics display

**Example**:
`src/__tests__/services/adminService.test.ts` uses MSW and `createMockUser` from `@/__tests__/utils`. The admin list payload includes a `users` array (`AdminUserListResponse` on the backend).

## Best Practices

### 1. Test Organization

- **One test file per component/hook/service**: `MyComponent.test.tsx` for `MyComponent.tsx`
- **Group related tests**: Use `describe` blocks for related functionality
- **Descriptive names**: Test names should clearly describe what is tested
- **AAA Pattern**: Arrange, Act, Assert

### 2. Test Behavior, Not Implementation

- Test what the component does, not how it does it
- Focus on user-visible behavior
- Avoid testing internal state unless necessary
- Test user interactions, not implementation details

### 3. Use User-Centric Queries

Prefer queries that users would use:

```typescript
// ✅ Good - user-centric
screen.getByRole('button', { name: 'Submit' });
screen.getByLabelText('Email');
screen.getByText('Welcome');

// ❌ Avoid - implementation details
screen.getByTestId('submit-button');
screen.getByClassName('btn-primary');
```

### 4. Test Edge Cases

- Empty states
- Loading states
- Error states
- Boundary conditions
- Invalid inputs
- Network failures

### 5. Keep Tests Simple

- One assertion per test when possible
- Test one thing at a time
- Use helper functions for complex setup
- Keep test data minimal

### 6. Mock External Dependencies

- Mock API calls
- Mock browser APIs (localStorage, fetch, etc.)
- Mock third-party libraries
- Use test utilities for common mocks

### 7. Async Testing

- Use `waitFor` for async operations
- Use `findBy*` queries for elements that appear asynchronously
- Handle loading states properly
- Test error scenarios

### 8. E2E Test Best Practices

- **User-Centric**: Write tests from the user's perspective, focusing on workflows
- **Use fixtures**: Leverage `fixtures.ts` for authenticated state (`authenticatedPage`, `adminPage`, etc.)
- **Stable selectors**: Use `data-testid` attributes for key elements, fallback to semantic selectors
- **Wait for network idle**: Use `await page.waitForLoadState('networkidle')` after navigation
- **Keep tests independent**: Each test should run in isolation
- **Test critical flows**: Focus on user journeys, not every technical detail
- **Organize by journey**: Group tests by user workflows (unregistered → registered → advanced)
- **Graceful handling**: Handle cases where features might not be available

## Troubleshooting

### Tests Fail with Import Errors

**Problem**: Cannot import modules in tests

**Solution**:
- Check `tsconfig.json` path aliases (`@/` should map to `src/`)
- Verify imports use correct paths
- Check that files exist at specified paths
- Restart test watcher

### Tests Fail with "Cannot find module"

**Problem**: Module resolution errors

**Solution**:
- Check `vite.config.ts` alias configuration
- Verify `tsconfig.json` paths match vite config
- Ensure file extensions are correct
- Check node_modules installation

### Component Tests Fail with Context Errors

**Problem**: "useContext must be used within Provider" errors

**Solution**:
- Use `renderWithProviders` instead of `render`
- Ensure all required providers are included
- Check provider setup in test utilities

### Async Tests Timeout

**Problem**: Tests timeout waiting for async operations

**Solution**:
- Increase timeout: `it('test', async () => { ... }, { timeout: 10000 })`
- Use `waitFor` for async elements
- Check that mocks are set up correctly
- Verify async operations complete

### E2E Tests Fail with "Target closed"

**Problem**: Browser closes unexpectedly

**Solution**:
- Ensure dev server is running or webServer config is correct
- Check that base URL is accessible
- Verify backend is running for E2E tests
- Check Playwright browser installation

### E2E Tests Timeout

**Problem**: E2E tests exceed timeout

**Solution**:
- Increase timeout in `playwright.config.ts`
- Check network conditions
- Verify backend is running
- Use `page.waitForLoadState('networkidle')` after navigation

### Coverage Not Showing

**Problem**: Coverage report shows 0%

**Solution**:
- Ensure `--coverage` flag is used
- Check coverage excludes in `vite.config.ts`
- Verify source files are in `src/` directory
- Check that `@vitest/coverage-v8` is installed

### Mock Not Working

**Problem**: Mock doesn't affect test

**Solution**:
- Ensure mock is set up before import
- Use `vi.mock` at top level
- Check mock path matches actual import path
- Verify mock is called correctly

### Playwright Selectors Not Found

**Problem**: E2E tests can't find elements

**Solution**:
- Use Playwright's codegen: `npx playwright codegen`
- Add `data-testid` attributes to key elements
- Check that elements are visible (not hidden)
- Wait for elements to appear: `await page.waitForSelector(...)`

## Additional Resources

- [Vitest Documentation](https://vitest.dev/)
- [React Testing Library](https://testing-library.com/react)
- [Testing Library Best Practices](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
- [Playwright Documentation](https://playwright.dev/)
- [Playwright Best Practices](https://playwright.dev/docs/best-practices)

---

**Last Updated**: December 2026  
**Test Framework**: Vitest 4.x  
**E2E Framework**: Playwright  
**Coverage Tool**: @vitest/coverage-v8  
**Target Coverage**: Vitest thresholds in `frontend/vite.config.ts` (statements 32, branches 24, functions 35, lines 32)
