/**
 * Terms of Service Component
 * Legal document that protects the operator of compareintel.com from liability
 */

import React, { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { BackToMainCTA } from './shared'
import './TermsOfService.css'
import './pages/Pages.css'

export const TermsOfService: React.FC = () => {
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
    <div className="terms-of-service">
      <div className="terms-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span className="breadcrumb-separator">/</span>
          <span aria-current="page">Terms of Service</span>
        </nav>

        <div className="terms-header">
          <h1>Terms of Service</h1>
          {/* Paid-plan cancellation and refunds, December 15, 2026. */}
          <p className="last-updated">Last Updated: December 15, 2026</p>
        </div>

        <div className="terms-content">
          <section>
            <h2>1. Acceptance of Terms</h2>
            <p>
              These Terms of Service ("Terms") govern your access to and use of compareintel.com
              (the "Website" or "Service"), operated by an individual owner. By accessing and using
              this website and service, you accept and agree to be bound by the terms and provisions
              of this agreement. If you do not agree to abide by these Terms, please do not use this
              service.
            </p>
          </section>

          <section id="use-license">
            <h2>2. Use License</h2>
            <p>
              You may use compareintel.com, and the text and images it produces, for personal use
              and for commercial or business use. This license lets you use the Service. It does not
              transfer ownership of the Service to you.
            </p>
            <p>You may not:</p>
            <ul>
              <li>Resell, sublicense, or white-label the Service;</li>
              <li>Scrape the Service;</li>
              <li>
                Use automated, bulk, or programmatic access outside the CompareIntel app and browser
                extension, including bots or any attempt to get around rate limits or credit limits;
                or
              </li>
              <li>
                Use the Service in a way that breaks the law or a model provider's usage policies.
              </li>
            </ul>
            <p>
              This license ends if you break these restrictions. The operator of compareintel.com
              may also end it at any time.
            </p>
          </section>

          <section>
            <h2>3. User Accounts and Responsibilities</h2>
            <p>
              You are responsible for maintaining the confidentiality of your account and password.
              You agree to accept responsibility for all activities that occur under your account or
              password. The operator of compareintel.com reserves the right to refuse service,
              terminate accounts, or remove or edit content at its sole discretion.
            </p>
          </section>

          <section>
            <h2>4. Service Availability and Modifications</h2>
            <p>
              The operator of compareintel.com reserves the right to modify, suspend, or discontinue
              the Service (or any part thereof) at any time, with or without notice. You agree that
              the operator of compareintel.com shall not be liable to you or to any third party for
              any modification, suspension, or discontinuance of the Service.
            </p>
          </section>

          <section>
            <h2>5. Disclaimers and Limitations of Liability</h2>
            <p>
              THE INFORMATION ON COMPAREINTEL.COM IS PROVIDED ON AN "AS IS" BASIS. TO THE FULLEST
              EXTENT PERMITTED BY LAW, THE OPERATOR OF COMPAREINTEL.COM EXCLUDES ALL
              REPRESENTATIONS, WARRANTIES, CONDITIONS, AND TERMS RELATING TO THE WEBSITE AND THE USE
              OF THIS WEBSITE (INCLUDING, WITHOUT LIMITATION, THE WARRANTIES IMPLIED BY LAW IN
              REGARD TO SATISFACTORY QUALITY, FITNESS FOR PURPOSE, AND/OR THE USE OF REASONABLE CARE
              AND SKILL).
            </p>
            <p>
              IN NO EVENT SHALL THE OPERATOR OF COMPAREINTEL.COM OR ANY ASSOCIATED INDIVIDUALS,
              SERVICE PROVIDERS, OR THIRD-PARTY LICENSORS BE LIABLE FOR ANY DIRECT, INDIRECT,
              PUNITIVE, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR EXEMPLARY DAMAGES, INCLUDING WITHOUT
              LIMITATION DAMAGES FOR LOSS OF PROFITS, GOODWILL, USE, DATA, OR OTHER INTANGIBLE
              LOSSES, ARISING OUT OF OR RELATING TO THE USE OF, OR INABILITY TO USE, THE SERVICE.
            </p>
            <p>
              THE OPERATOR OF COMPAREINTEL.COM SHALL NOT BE LIABLE FOR ANY FAILURE OR DELAY IN
              PERFORMANCE UNDER THIS AGREEMENT WHICH IS DUE TO FIRE, EXPLOSION, STRIKE, EMBARGO, ACT
              OF GOD, WAR, TERRORISM, OR OTHER SIMILAR CAUSE BEYOND THE OPERATOR'S CONTROL.
            </p>
          </section>

          <section>
            <h2>6. Indemnification</h2>
            <p>
              You agree to defend, indemnify, and hold harmless the operator of compareintel.com and
              any associated individuals from and against any and all claims, damages, obligations,
              losses, liabilities, costs, or debt, and expenses (including but not limited to
              attorney's fees) arising from:
            </p>
            <ul>
              <li>Your use of and access to the Service;</li>
              <li>Your violation of any term of these Terms of Service;</li>
              <li>
                Your violation of any third party right, including without limitation any copyright,
                property, or privacy right;
              </li>
              <li>Any claim that your content caused damage to a third party.</li>
            </ul>
          </section>

          <section>
            <h2>7. No Warranties</h2>
            <p>
              THE OPERATOR OF COMPAREINTEL.COM MAKES NO WARRANTIES, EXPRESSED OR IMPLIED, AND HEREBY
              DISCLAIMS AND NEGATES ALL OTHER WARRANTIES, INCLUDING WITHOUT LIMITATION, IMPLIED
              WARRANTIES OR CONDITIONS OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR
              NON-INFRINGEMENT OF INTELLECTUAL PROPERTY OR OTHER VIOLATION OF RIGHTS.
            </p>
            <p>
              Further, the operator of compareintel.com does not warrant or make any representations
              concerning the accuracy, likely results, or reliability of the use of the materials on
              compareintel.com or otherwise relating to such materials or on any sites linked to
              this site.
            </p>
          </section>

          <section>
            <h2>8. Content and Intellectual Property</h2>
            <p>
              All content, features, and functionality of compareintel.com, including but not
              limited to text, graphics, logos, button icons, images, audio clips, digital
              downloads, data compilations, and software, are the property of the operator of
              compareintel.com or its content suppliers and are protected by international
              copyright, trademark, patent, trade secret, and other intellectual property or
              proprietary rights laws.
            </p>
            <p>
              You may not use, reproduce, distribute, modify, create derivative works of, publicly
              display, publicly perform, republish, download, store, or transmit any of the material
              on compareintel.com without the prior written consent of the operator of
              compareintel.com.
            </p>
          </section>

          <section>
            <h2>9. User Content</h2>
            <p>
              You retain ownership of any content you submit, post, or display on or through
              compareintel.com ("User Content"). By submitting, posting, or displaying User Content
              on or through the Service, you grant the operator of compareintel.com a worldwide,
              non-exclusive, royalty-free license (with the right to sublicense) to use, copy,
              reproduce, process, adapt, modify, publish, transmit, display, and distribute such
              User Content in any and all media or distribution methods.
            </p>
            <p>
              You are solely responsible for your User Content and the consequences of posting or
              publishing it. The operator of compareintel.com reserves the right to remove any User
              Content that violates these Terms or is otherwise objectionable in the operator's sole
              discretion.
            </p>
          </section>

          <section>
            <h2>10. Third-Party Links and Services</h2>
            <p>
              compareintel.com may contain links to third-party websites or services that are not
              owned or controlled by the operator of compareintel.com. The operator of
              compareintel.com has no control over, and assumes no responsibility for, the content,
              privacy policies, or practices of any third-party websites or services. You
              acknowledge and agree that the operator of compareintel.com shall not be responsible
              or liable, directly or indirectly, for any damage or loss caused or alleged to be
              caused by or in connection with the use of or reliance on any such content, goods, or
              services available on or through any such websites or services.
            </p>
          </section>

          <section>
            <h2>11. reCAPTCHA</h2>
            <p>
              This site is protected by reCAPTCHA and the Google{' '}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#0369a1', textDecoration: 'underline' }}
              >
                Privacy Policy
              </a>{' '}
              and{' '}
              <a
                href="https://policies.google.com/terms"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#0369a1', textDecoration: 'underline' }}
              >
                Terms of Service
              </a>{' '}
              apply.
            </p>
          </section>

          <section>
            <h2>12. Prohibited Uses</h2>
            <p>You agree not to use compareintel.com:</p>
            <ul>
              <li>
                In any way that violates any applicable federal, state, local, or international law
                or regulation;
              </li>
              <li>
                To transmit, or procure the sending of, any advertising or promotional material
                without prior written consent;
              </li>
              <li>
                To impersonate or attempt to impersonate the operator of compareintel.com, another
                user, or any other person or entity;
              </li>
              <li>
                In any way that infringes upon the rights of others, or in any way is illegal,
                threatening, fraudulent, or harmful;
              </li>
              <li>
                To engage in any other conduct that restricts or inhibits anyone's use or enjoyment
                of compareintel.com, or which, as determined by the operator, may harm the operator
                or users of the Service or expose them to liability.
              </li>
            </ul>
          </section>

          <section id="cancellation-and-refunds">
            <h2>13. Termination, cancellation, and refunds</h2>
            <p>
              The operator of compareintel.com may terminate or suspend your account and access to
              the Service immediately, without prior notice or liability, for any reason whatsoever,
              including without limitation if you breach these Terms of Service. Upon termination,
              your right to use compareintel.com will immediately cease.
            </p>
            <h3>Paid plans, cancellation, and refunds</h3>
            <p>
              Deleting a paid account cancels the Stripe subscription immediately. The rest of the
              billing period is forfeited with no prorated refund. Downgrading to the free plan
              instead keeps the plan until the period ends.
            </p>
            <p>
              You delete your own account from Settings. Type DELETE or your email to confirm. A
              verified email is required. Manage billing, in the account menu or in that
              confirmation, opens the Stripe Customer Portal. Use it to downgrade to the free plan
              if you want the current plan to stay active until the billing period ends. Deleting
              the account does not do that. Pay-as-you-go is turned off when the account is deleted,
              and overage you have already used is billed on that cancellation. CompareIntel does
              not issue a separate refund or account credit for unused time.
            </p>
            <p>
              If Stripe cannot cancel the subscription, the account is not deleted, and charges can
              continue. Email <a href="mailto:support@compareintel.com">support@compareintel.com</a>{' '}
              if you need help.
            </p>
          </section>

          <section>
            <h2>14. Governing Law and Dispute Resolution</h2>
            <p>
              These Terms shall be governed by and construed in accordance with the laws of the
              United States and the state in which the operator of compareintel.com resides, without
              regard to its conflict of law provisions. Any disputes arising under or in connection
              with these Terms shall be subject to the exclusive jurisdiction of the courts in that
              jurisdiction.
            </p>
            <p>
              You agree that any claim or cause of action arising out of or related to your use of
              compareintel.com or these Terms must be filed within one (1) year after such claim or
              cause of action arose or be forever barred.
            </p>
          </section>

          <section>
            <h2>15. Severability</h2>
            <p>
              If any provision of these Terms of Service is found to be unenforceable or invalid,
              that provision shall be limited or eliminated to the minimum extent necessary so that
              these Terms shall otherwise remain in full force and effect and enforceable.
            </p>
          </section>

          <section>
            <h2>16. Changes to Terms</h2>
            <p>
              The operator of compareintel.com reserves the right, at its sole discretion, to modify
              or replace these Terms at any time. If a revision is material, the operator will
              provide at least 30 days notice prior to any new terms taking effect. What constitutes
              a material change will be determined at the operator's sole discretion.
            </p>
            <p>
              By continuing to access or use compareintel.com after those revisions become
              effective, you agree to be bound by the revised terms. If you do not agree to the new
              terms, you are no longer authorized to use compareintel.com.
            </p>
          </section>

          <section>
            <h2>17. Entire Agreement</h2>
            <p>
              These Terms of Service, together with the Privacy Policy and any other legal notices
              published by the operator of compareintel.com on the Service, shall constitute the
              entire agreement between you and the operator of compareintel.com concerning
              compareintel.com.
            </p>
          </section>

          <section>
            <h2>18. Waiver</h2>
            <p>
              No waiver of any term of these Terms of Service shall be deemed a further or
              continuing waiver of such term or any other term, and the operator of
              compareintel.com's failure to assert any right or provision under these Terms of
              Service shall not constitute a waiver of such right or provision.
            </p>
          </section>

          <section>
            <h2>19. Contact Information</h2>
            <p>
              If you have any questions about these Terms of Service, please contact us at{' '}
              <a href="mailto:support@compareintel.com">support@compareintel.com</a>.
            </p>
          </section>

          <BackToMainCTA
            title="Ready to Get Started?"
            description="Now that you've reviewed our terms, start comparing AI models side-by-side and discover which one works best for your needs."
            primaryButtonText="Start Comparing AI Models"
          />
        </div>
      </div>
    </div>
  )
}
