import { describe, expect, it } from 'vitest'

import {
  extractExternalUrlsFromAnswer,
  MAX_LINK_PREVIEW_CARDS,
  splitAnswerIntoBlocksWithPreviewUrls,
} from '../extractAnswerLinks'

describe('extractExternalUrlsFromAnswer', () => {
  it('collects markdown and bare URLs up to max', () => {
    const text = [
      'See [Product](https://shop.example/item/1) and',
      'also https://news.example/story/2',
    ].join(' ')
    expect(extractExternalUrlsFromAnswer(text)).toEqual([
      'https://shop.example/item/1',
      'https://news.example/story/2',
    ])
  })

  it('skips localhost', () => {
    const urls = extractExternalUrlsFromAnswer('http://localhost:8000/secret')
    expect(urls).toHaveLength(0)
  })
})

describe('splitAnswerIntoBlocksWithPreviewUrls', () => {
  it('assigns one preview URL per list item and dedupes repeats', () => {
    const text = [
      'Sources cited:',
      '- https://a.example/first',
      '- https://a.example/first',
      '- https://b.example/second',
    ].join('\n')

    const blocks = splitAnswerIntoBlocksWithPreviewUrls(text)
    const withPreview = blocks.filter(b => b.previewUrls.length > 0)
    expect(withPreview).toHaveLength(2)
    expect(withPreview[0]?.previewUrls).toEqual(['https://a.example/first'])
    expect(withPreview[1]?.previewUrls).toEqual(['https://b.example/second'])
  })

  it('collects every link in a markdown table and strips a trailing pipe', () => {
    const table = [
      '| Retailer | Link |',
      '| --- | --- |',
      '| Amazon | https://www.amazon.com/s?k=steel+workbench|',
      '| Home Depot | https://www.homedepot.com/s/steel%20workbench |',
      '| Grainger | [Search](https://www.grainger.com/search?searchQuery=casters) |',
      '| Uline | https://www.uline.com/BL_1488/Stainless-Steel-Work-Tables-with-Casters |',
      '| Global | https://www.globalindustrial.com/searchResult?q=steel%20workbench%20casters |',
      '| Zoro | https://www.zoro.com/search?q=steel%20workbench |',
      '| Webstaurant | https://www.webstaurantstore.com/search/steel-workbench-casters.html |',
      '| McMaster | https://www.mcmaster.com/workbenches/ |',
    ].join('\n')

    const urls = splitAnswerIntoBlocksWithPreviewUrls(table).flatMap(block => block.previewUrls)
    expect(urls).toEqual([
      'https://www.amazon.com/s?k=steel+workbench',
      'https://www.homedepot.com/s/steel%20workbench',
      'https://www.grainger.com/search?searchQuery=casters',
      'https://www.uline.com/BL_1488/Stainless-Steel-Work-Tables-with-Casters',
      'https://www.globalindustrial.com/searchResult?q=steel%20workbench%20casters',
      'https://www.zoro.com/search?q=steel%20workbench',
      'https://www.webstaurantstore.com/search/steel-workbench-casters.html',
      'https://www.mcmaster.com/workbenches/',
    ])
    expect(urls.length).toBeLessThanOrEqual(MAX_LINK_PREVIEW_CARDS)
  })

  it('skips markdown images and urls inside fenced code', () => {
    const text = [
      '![bench](https://cdn.example/bench.jpg)',
      '[Bench](https://shop.example/bench)',
      '```',
      'https://secret.example/ignore',
      '```',
    ].join('\n')
    expect(extractExternalUrlsFromAnswer(text)).toEqual(['https://shop.example/bench'])
  })

  it('previews more than the old six-card cap and still stops at the limit', () => {
    const lines = Array.from(
      { length: MAX_LINK_PREVIEW_CARDS + 1 },
      (_, index) => `- https://shop.example/item/${index + 1}`
    )
    const urls = splitAnswerIntoBlocksWithPreviewUrls(lines.join('\n')).flatMap(
      block => block.previewUrls
    )
    expect(urls).toHaveLength(MAX_LINK_PREVIEW_CARDS)
    expect(urls[0]).toBe('https://shop.example/item/1')
  })
})
