import { describe, expect, it } from 'vitest'

import seoCatalog from '../data/generated/seoCatalog.json'
import featuredModels from '../data/seo/featuredModels.json'

import { PUBLIC_PAGES, getPageMetadata, getPageTitle } from './pageMetadata'
import staticPublicPages from './staticPublicPages.json'

describe('PUBLIC_PAGES shared route list', () => {
  it('includes static pages, the models index, and every featured model', () => {
    const paths = PUBLIC_PAGES.map(page => page.path)
    expect(paths).toContain('/')
    expect(paths).toContain('/models')
    expect(paths).toContain('/help-me-choose-methodology')
    expect(paths).toContain('/verdict-methodology')
    expect(paths).toContain('/models/claude-opus-5')
    expect(paths).toContain('/models/gpt-5-5')
    expect(paths).toEqual([
      ...staticPublicPages.map(page => page.path),
      seoCatalog.index.path,
      ...seoCatalog.models.map(model => model.path),
      seoCatalog.compareIndex.path,
      ...seoCatalog.comparePairs.map(pair => pair.path),
    ])
  })

  it('has unique titles, descriptions, and canonical paths', () => {
    const titles = PUBLIC_PAGES.map(page => page.title)
    const descriptions = PUBLIC_PAGES.map(page => page.description)
    const paths = PUBLIC_PAGES.map(page => page.path)
    expect(new Set(titles).size).toBe(titles.length)
    expect(new Set(descriptions).size).toBe(descriptions.length)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('skips models that are being removed', () => {
    const ids = seoCatalog.models.map(model => model.id)
    expect(ids).not.toContain('qwen/qwen3-next-80b-a3b-thinking')
    expect(ids).not.toContain('openai/gpt-6.1-terra')
    for (const skipId of featuredModels.skipIds) {
      expect(ids).not.toContain(skipId)
    }
  })

  it('includes the compare index and every generated compare pair', () => {
    expect(seoCatalog.comparePairs.length).toBeGreaterThanOrEqual(15)
    expect(seoCatalog.comparePairs.length).toBeLessThanOrEqual(30)
    expect(PUBLIC_PAGES.map(page => page.path)).toContain('/compare')
    for (const pair of seoCatalog.comparePairs) {
      expect(pair.path).toMatch(/^\/compare\/.+-vs-.+$/)
      expect(PUBLIC_PAGES.map(page => page.path)).toContain(pair.path)
      expect(pair.page.title).toBe(`${pair.page.h1}: side-by-side comparison | CompareIntel`)
      expect(pair.page.path).toBe(pair.path)
      expect(pair.models).toHaveLength(2)
    }
    const flagship = seoCatalog.comparePairs.find(
      pair => pair.path === '/compare/claude-opus-5-vs-gpt-5-5'
    )
    expect(flagship?.page.title).toBe(
      'Claude Opus 5 vs GPT-5.5: side-by-side comparison | CompareIntel'
    )
    expect(flagship?.page.description.length).toBeGreaterThan(40)
  })

  it('publishes the DeepSeek V4.1 Flash head-to-head pairs', () => {
    const byPath = new Map(seoCatalog.comparePairs.map(pair => [pair.path, pair]))
    const kimi = byPath.get('/compare/deepseek-v4-1-flash-vs-kimi-k3')
    const nemotron = byPath.get('/compare/deepseek-v4-1-flash-vs-nemotron-3-ultra-550b-a55b')
    expect(kimi).toMatchObject({
      a: 'deepseek/deepseek-v4.1-flash',
      b: 'moonshotai/kimi-k3',
    })
    expect(nemotron).toMatchObject({
      a: 'deepseek/deepseek-v4.1-flash',
      b: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    })
    expect(kimi?.reason).toBeTruthy()
    expect(nemotron?.reason).toBeTruthy()
    expect(PUBLIC_PAGES.map(page => page.path)).toEqual(
      expect.arrayContaining([
        '/compare/deepseek-v4-1-flash-vs-kimi-k3',
        '/compare/deepseek-v4-1-flash-vs-nemotron-3-ultra-550b-a55b',
      ])
    )
  })
})

describe('getPageMetadata', () => {
  it('returns model page metadata including title and canonical path', () => {
    const meta = getPageMetadata('/models/claude-opus-5')
    expect(meta?.title).toBe('Claude Opus 5 by Anthropic - CompareIntel')
    expect(meta?.h1).toBe('Claude Opus 5 by Anthropic')
    expect(meta?.path).toBe('/models/claude-opus-5')
  })

  it('ignores a trailing slash', () => {
    expect(getPageMetadata('/models/')?.path).toBe('/models')
  })

  it('resolves /privacy to the privacy-policy page', () => {
    const meta = getPageMetadata('/privacy')
    expect(meta?.path).toBe('/privacy-policy')
    expect(meta?.h1).toBe('Privacy Policy')
    expect(getPageTitle('/privacy')).toBe('Privacy Policy - CompareIntel')
  })

  it('lists /privacy as an alias of /privacy-policy', () => {
    const privacy = staticPublicPages.find(page => page.path === '/privacy-policy') as
      { aliases?: string[] } | undefined
    expect(privacy?.aliases).toContain('/privacy')
  })

  it('returns compare page metadata including a self canonical path', () => {
    const meta = getPageMetadata('/compare/claude-opus-5-vs-gpt-5-5')
    expect(meta?.path).toBe('/compare/claude-opus-5-vs-gpt-5-5')
    expect(meta?.title).toBe('Claude Opus 5 vs GPT-5.5: side-by-side comparison | CompareIntel')
    expect(meta?.h1).toBe('Claude Opus 5 vs GPT-5.5')
    expect(getPageMetadata('/compare')?.path).toBe('/compare')
  })

  it('returns undefined for unknown model slugs and unknown compare pairs', () => {
    expect(getPageMetadata('/models/not-a-real-model')).toBeUndefined()
    expect(getPageTitle('/models/not-a-real-model')).toBe('CompareIntel')
    expect(getPageMetadata('/compare/not-a-real-pair')).toBeUndefined()
    expect(getPageTitle('/compare/not-a-real-pair')).toBe('CompareIntel')
  })
})
