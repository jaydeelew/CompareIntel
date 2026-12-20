import React, { useState } from 'react'

import LatexRenderer from '../components/LatexRenderer'
import { sanitizeShareHtml } from '../utils/shareHtmlSanitize'

type ResponseTab = 'formatted' | 'raw'

interface ShareResponseBodyProps {
  content: string
}

/**
 * One shared model reply. Formatted is the default and uses LatexRenderer,
 * the same component the comparison view uses, then the public-page sanitizer.
 */
export const ShareResponseBody: React.FC<ShareResponseBodyProps> = ({ content }) => {
  const [tab, setTab] = useState<ResponseTab>('formatted')

  return (
    <div className="share-response-body">
      <div className="share-response-tabs">
        <button
          type="button"
          className={tab === 'formatted' ? 'active' : undefined}
          aria-pressed={tab === 'formatted'}
          onClick={() => setTab('formatted')}
        >
          Formatted
        </button>
        <button
          type="button"
          className={tab === 'raw' ? 'active' : undefined}
          aria-pressed={tab === 'raw'}
          onClick={() => setTab('raw')}
        >
          Raw
        </button>
      </div>
      {tab === 'formatted' ? (
        <LatexRenderer className="shared-comparison-formatted" sanitizeHtml={sanitizeShareHtml}>
          {content}
        </LatexRenderer>
      ) : (
        <pre className="shared-comparison-raw" data-testid="shared-response-raw">
          {content}
        </pre>
      )}
    </div>
  )
}

ShareResponseBody.displayName = 'ShareResponseBody'
