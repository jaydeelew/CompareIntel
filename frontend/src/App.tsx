import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'

import './styles/variables.css'
import './styles/base.css'
import './styles/animations.css'
import './styles/banners.css'
import './styles/components.css'
import './styles/navigation.css'
import './styles/layout.css'
import './styles/responsive.css'
import './App.css'

import { Layout, ThemeSync } from './components'
import { AccountDeletedNotice } from './components/auth/AccountDeletedNotice'
import { ErrorBoundary, LoadingSpinner } from './components/shared'
import { isVerdictPanelEnabled } from './config/featureFlags'
import { AuthProvider } from './contexts/AuthContext'
import { PWAInstallProvider } from './contexts/PWAInstallContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { AdminPage } from './pages'
import { MainPage } from './pages/MainPage'

const About = lazy(() =>
  import('./components/pages/About').then(module => ({ default: module.About }))
)
const Features = lazy(() =>
  import('./components/pages/Features').then(module => ({ default: module.Features }))
)
const FAQ = lazy(() => import('./components/pages/FAQ').then(module => ({ default: module.FAQ })))
const Pricing = lazy(() =>
  import('./components/pages/Pricing').then(module => ({ default: module.Pricing }))
)
const PrivacyPolicy = lazy(() =>
  import('./components/pages/PrivacyPolicy').then(module => ({ default: module.PrivacyPolicy }))
)
const HowItWorks = lazy(() =>
  import('./components/pages/HowItWorks').then(module => ({ default: module.HowItWorks }))
)
const TermsOfService = lazy(() =>
  import('./components/TermsOfService').then(module => ({ default: module.TermsOfService }))
)
const HelpMeChooseMethodology = lazy(() =>
  import('./components/pages/HelpMeChooseMethodology').then(module => ({
    default: module.HelpMeChooseMethodology,
  }))
)
const VerdictMethodology = lazy(() =>
  import('./components/pages/VerdictMethodology').then(module => ({
    default: module.VerdictMethodology,
  }))
)
const ImageGeneration = lazy(() =>
  import('./components/pages/ImageGeneration').then(module => ({
    default: module.ImageGeneration,
  }))
)
const NotFound = lazy(() =>
  import('./components/pages/NotFound').then(module => ({ default: module.NotFound }))
)
const SharedComparison = lazy(() =>
  import('./components/pages/SharedComparison').then(module => ({
    default: module.SharedComparison,
  }))
)
const ModelsIndex = lazy(() =>
  import('./components/pages/ModelsIndex').then(module => ({ default: module.ModelsIndex }))
)
const ModelPage = lazy(() =>
  import('./components/pages/ModelPage').then(module => ({ default: module.ModelPage }))
)
const CompareIndex = lazy(() =>
  import('./components/pages/ComparePage').then(module => ({ default: module.CompareIndex }))
)
const ComparePage = lazy(() =>
  import('./components/pages/ComparePage').then(module => ({ default: module.ComparePage }))
)

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AccountDeletedNotice />
          <PWAInstallProvider>
            <ThemeSync />
            <Routes>
              <Route element={<Layout />}>
                <Route
                  path="/about"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <About />
                    </Suspense>
                  }
                />
                <Route
                  path="/features"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <Features />
                    </Suspense>
                  }
                />
                <Route
                  path="/how-it-works"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <HowItWorks />
                    </Suspense>
                  }
                />
                <Route
                  path="/faq"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <FAQ />
                    </Suspense>
                  }
                />
                <Route
                  path="/pricing"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <Pricing />
                    </Suspense>
                  }
                />
                <Route
                  path="/privacy-policy"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <PrivacyPolicy />
                    </Suspense>
                  }
                />
                {/* Client-side alias. Production nginx 301s direct visits to /privacy-policy. */}
                <Route
                  path="/privacy"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <PrivacyPolicy />
                    </Suspense>
                  }
                />
                <Route
                  path="/terms-of-service"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <TermsOfService />
                    </Suspense>
                  }
                />
                <Route path="/terms" element={<Navigate to="/terms-of-service" replace />} />
                <Route
                  path="/help-me-choose-methodology"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <HelpMeChooseMethodology />
                    </Suspense>
                  }
                />
                {isVerdictPanelEnabled() ? (
                  <Route
                    path="/verdict-methodology"
                    element={
                      <Suspense fallback={<LoadingSpinner />}>
                        <VerdictMethodology />
                      </Suspense>
                    }
                  />
                ) : null}
                <Route
                  path="/image-generation"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <ImageGeneration />
                    </Suspense>
                  }
                />
                <Route
                  path="/models"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <ModelsIndex />
                    </Suspense>
                  }
                />
                <Route
                  path="/models/:slug"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <ModelPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/compare"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <CompareIndex />
                    </Suspense>
                  }
                />
                <Route
                  path="/compare/:pair"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <ComparePage />
                    </Suspense>
                  }
                />
                {/* MainPage is eager-loaded: lazy route + Vite dev can load a second `react` copy and break hooks (Invalid hook call / useRef null). */}
                <Route path="/" element={<MainPage />} />
                {/* Password-reset emails link here with ?token=. The modal lives on MainPage. */}
                <Route path="/reset-password" element={<MainPage />} />
                <Route
                  path="/c/:shareSlug"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <SharedComparison />
                    </Suspense>
                  }
                />
                <Route path="/admin" element={<AdminPage />} />
                <Route
                  path="*"
                  element={
                    <Suspense fallback={<LoadingSpinner />}>
                      <NotFound />
                    </Suspense>
                  }
                />
              </Route>
            </Routes>
          </PWAInstallProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  )
}

export default App
