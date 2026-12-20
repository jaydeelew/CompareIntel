import { describe, expect, it } from 'vitest'

import {
  addPinnedContext,
  applyActiveTabSnapshot,
  matchOpenTabsToContexts,
  MAX_PINNED_TABS,
  normalizePageUrl,
  pageHost,
  removePageContext,
  replaceActiveContext,
  tabIdsForPageContexts,
  promoteActiveContextsToPinned,
} from '../pageContextSnapshot'

describe('normalizePageUrl', () => {
  it('strips hash and trailing slash', () => {
    expect(normalizePageUrl('https://example.com/docs/#intro')).toBe(
      'https://example.com/docs'
    )
  })
})

describe('replaceActiveContext', () => {
  it('shows the current tab plus existing pins', () => {
    expect(
      replaceActiveContext(
        [{ url: 'https://example.com/p', title: 'P', source: 'pinned' }],
        { url: 'https://example.com/a', title: 'A', favIconUrl: 'https://example.com/a.ico' },
        true
      )
    ).toEqual([
      {
        url: 'https://example.com/a',
        title: 'A',
        favIconUrl: 'https://example.com/a.ico',
        source: 'active',
      },
      { url: 'https://example.com/p', title: 'P', source: 'pinned' },
    ])
  })

  it('drops a former active tab when the browser tab changes', () => {
    expect(
      replaceActiveContext(
        [
          { url: 'https://example.com/a', title: 'A', source: 'active' },
          { url: 'https://example.com/p', title: 'P', source: 'pinned' },
        ],
        { url: 'https://example.com/b', title: 'B' },
        true
      )
    ).toEqual([
      { url: 'https://example.com/b', title: 'B', source: 'active' },
      { url: 'https://example.com/p', title: 'P', source: 'pinned' },
    ])
  })

  it('does not add a second chip when the active tab is already pinned', () => {
    expect(
      replaceActiveContext(
        [{ url: 'https://example.com/a', title: 'A', source: 'pinned' }],
        { url: 'https://example.com/a', title: 'A live' },
        true
      )
    ).toEqual([{ url: 'https://example.com/a', title: 'A', source: 'pinned' }])
  })

  it('keeps only pins when sharing the active tab is off', () => {
    expect(
      replaceActiveContext(
        [
          { url: 'https://example.com/a', title: 'A', source: 'active' },
          { url: 'https://example.com/p', title: 'P', source: 'pinned' },
        ],
        { url: 'https://example.com/a', title: 'A' },
        false
      )
    ).toEqual([{ url: 'https://example.com/p', title: 'P', source: 'pinned' }])
  })

  it('keeps an existing active chip while the current tab is still unknown', () => {
    expect(
      replaceActiveContext(
        [
          { url: 'https://example.com/a', title: 'A', source: 'active' },
          { url: 'https://example.com/p', title: 'P', source: 'pinned' },
        ],
        null,
        true
      )
    ).toEqual([
      { url: 'https://example.com/a', title: 'A', source: 'active' },
      { url: 'https://example.com/p', title: 'P', source: 'pinned' },
    ])
  })
})

describe('addPinnedContext', () => {
  it('appends a new pin without dropping the active tab', () => {
    expect(
      addPinnedContext(
        [{ url: 'https://example.com/a', title: 'A', source: 'active' }],
        { url: 'https://example.com/b', title: 'B' }
      )
    ).toEqual([
      { url: 'https://example.com/a', title: 'A', source: 'active' },
      { url: 'https://example.com/b', title: 'B', source: 'pinned' },
    ])
  })

  it('upgrades the active tab to a pin in place', () => {
    expect(
      addPinnedContext(
        [{ url: 'https://example.com/a', title: 'A', source: 'active' }],
        { url: 'https://example.com/a', title: 'A' }
      )
    ).toEqual([{ url: 'https://example.com/a', title: 'A', source: 'pinned' }])
  })

  it('is idempotent for an already pinned URL', () => {
    const saved = [{ url: 'https://example.com/b', title: 'B', source: 'pinned' as const }]
    expect(addPinnedContext(saved, { url: 'https://example.com/b/', title: 'B2' })).toEqual([
      { url: 'https://example.com/b/', title: 'B2', source: 'pinned' },
    ])
  })

  it('does not add past the pin limit', () => {
    const saved = Array.from({ length: MAX_PINNED_TABS }, (_, index) => ({
      url: `https://example.com/${index}`,
      title: `${index}`,
      source: 'pinned' as const,
    }))
    expect(addPinnedContext(saved, { url: 'https://example.com/new', title: 'New' })).toEqual(
      saved
    )
  })
})

describe('removePageContext', () => {
  it('removes a pin without restoring it from other entries', () => {
    expect(
      removePageContext(
        [
          { url: 'https://example.com/a', title: 'A', source: 'active' },
          { url: 'https://example.com/b', title: 'B', source: 'pinned' },
        ],
        'https://example.com/b/'
      )
    ).toEqual([{ url: 'https://example.com/a', title: 'A', source: 'active' }])
  })
})

describe('promoteActiveContextsToPinned', () => {
  it('turns restored active pages into pins and dedupes by URL', () => {
    expect(
      promoteActiveContextsToPinned([
        { url: 'https://example.com/a', title: 'A', source: 'active' },
        { url: 'https://example.com/a/', title: 'A2', source: 'pinned' },
        { url: 'https://example.com/b', title: 'B', source: 'pinned' },
      ])
    ).toEqual([
      { url: 'https://example.com/a', title: 'A', source: 'pinned' },
      { url: 'https://example.com/b', title: 'B', source: 'pinned' },
    ])
  })
})

describe('pageHost', () => {
  it('returns the host, including a port', () => {
    expect(pageHost('https://example.com/docs')).toBe('example.com')
    expect(pageHost('http://localhost:5173/app')).toBe('localhost:5173')
    expect(pageHost('not a url')).toBe('')
  })
})

describe('applyActiveTabSnapshot', () => {
  const docs = {
    tabId: 12,
    url: 'https://example.com/docs',
    title: 'Docs',
    favIconUrl: 'https://example.com/i.png',
  }

  it('attaches the toolbar tab and asks the section to expand', () => {
    expect(
      applyActiveTabSnapshot(
        { sharePageContext: false, pageContexts: [], appliedInvocationId: 0 },
        { tab: docs, restrictionMessage: null, actionInvocationId: 1 },
      ),
    ).toEqual({
      sharePageContext: true,
      pageContexts: [
        {
          url: docs.url,
          title: 'Docs',
          favIconUrl: docs.favIconUrl,
          source: 'active',
          tabId: 12,
        },
      ],
      appliedInvocationId: 1,
      accessMessage: null,
      expand: true,
    })
  })

  it('does not attach a restricted toolbar tab and keeps pins', () => {
    const pinned = { url: 'https://example.com/p', title: 'P', source: 'pinned' as const }
    expect(
      applyActiveTabSnapshot(
        {
          sharePageContext: true,
          pageContexts: [
            { url: 'https://example.com/old', title: 'Old', source: 'active' },
            pinned,
          ],
          appliedInvocationId: 0,
        },
        {
          tab: null,
          restrictionMessage: "Chrome doesn't allow reading this page.",
          actionInvocationId: 2,
        },
      ),
    ).toEqual({
      sharePageContext: false,
      pageContexts: [pinned],
      appliedInvocationId: 2,
      accessMessage: "Chrome doesn't allow reading this page.",
      expand: true,
    })
  })

  it('does not put a removed page back on a later poll', () => {
    const result = applyActiveTabSnapshot(
      { sharePageContext: false, pageContexts: [], appliedInvocationId: 1 },
      { tab: docs, restrictionMessage: null, actionInvocationId: 1 },
    )
    expect(result.pageContexts).toEqual([])
    expect(result.sharePageContext).toBe(false)
    expect(result.expand).toBe(false)
  })

  it('keeps the attached chip when the next tab cannot be read', () => {
    const active = { url: docs.url, title: 'Docs', source: 'active' as const, tabId: 12 }
    const result = applyActiveTabSnapshot(
      { sharePageContext: true, pageContexts: [active], appliedInvocationId: 1 },
      {
        tab: null,
        restrictionMessage: "Chrome doesn't allow reading this page.",
        actionInvocationId: 1,
      },
    )
    expect(result.pageContexts).toEqual([active])
    expect(result.accessMessage).toBeNull()
  })
})

describe('tabIdsForPageContexts', () => {
  it('includes the attached page and pins, and drops a removed chip', () => {
    const contexts = [
      { url: 'https://example.com/docs', title: 'Docs', source: 'active' as const, tabId: 12 },
      { url: 'https://other.test/', title: 'Other', source: 'pinned' as const },
    ]
    const openTabs = [{ tabId: 3, url: 'https://other.test' }]
    expect(tabIdsForPageContexts(contexts, openTabs)).toEqual([12, 3])
    expect(tabIdsForPageContexts(removePageContext(contexts, contexts[0].url), openTabs)).toEqual([
      3,
    ])
  })
})

describe('matchOpenTabsToContexts', () => {
  it('matches only pinned saved pages to open tabs by normalized URL', () => {
    expect(
      matchOpenTabsToContexts(
        [
          { url: 'https://example.com/docs#top', title: 'Docs', source: 'active' },
          { url: 'https://other.test/', title: 'Other', source: 'pinned' },
        ],
        [
          { tabId: 3, url: 'https://other.test' },
          { tabId: 7, url: 'https://example.com/docs/' },
        ]
      )
    ).toEqual([3])
  })

  it('prefers a stored tabId when the open-tab list does not include the URL', () => {
    expect(
      matchOpenTabsToContexts(
        [{ url: 'https://pinned.test/a', title: 'Pinned', source: 'pinned', tabId: 42 }],
        [{ tabId: 9, url: 'https://compareintel.com/' }]
      )
    ).toEqual([42])
  })
})
