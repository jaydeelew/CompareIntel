/**
 * Plain-language source lines for the expanded verdict rankings.
 * Kept out of app-main: only the lazy rankings chunk imports this module.
 */

export interface VerdictSourceLine {
  name: string
  /** What this ranking measures, in everyday language. */
  measures: string
  href: string | null
  /** ISO date the cited figure was current, when the catalog has one. */
  asOf: string | null
}

interface SourceGuide {
  match: RegExp
  name: string
  measures: string
}

const SOURCE_GUIDES: readonly SourceGuide[] = [
  {
    match: /swe-bench/i,
    name: 'SWE-Bench Pro',
    measures: 'Share of real coding tasks the model solved',
  },
  {
    match: /legalbench|vals\.ai/i,
    name: 'VALS LegalBench',
    measures: 'Score on legal tasks',
  },
  {
    match: /code arena|webdev/i,
    name: 'LM Arena Code Arena',
    measures: 'How people prefer coding answers',
  },
  {
    match: /creative writing/i,
    name: 'LM Arena Creative Writing',
    measures: 'How people prefer writing',
  },
  {
    match: /text-to-image|image arena/i,
    name: 'LM Arena image generation',
    measures: 'How people prefer generated images',
  },
  {
    match: /vision/i,
    name: 'LM Arena Vision',
    measures: 'How people prefer answers about images',
  },
  {
    match: /math/i,
    name: 'LM Arena math',
    measures: 'How people prefer math answers',
  },
  {
    match: /document/i,
    name: 'LM Arena documents',
    measures: 'How people prefer answers about documents',
  },
  {
    match: /medicine|healthcare|health/i,
    name: 'LM Arena health',
    measures: 'How people prefer health answers',
  },
  {
    match: /search arena/i,
    name: 'LM Arena search',
    measures: 'How people prefer answers that use search',
  },
  {
    match: /non-english|multilingual/i,
    name: 'LM Arena other languages',
    measures: 'How people prefer answers in languages other than English',
  },
  {
    match: /hard prompt/i,
    name: 'LM Arena hard prompts',
    measures: 'How people prefer answers to difficult prompts',
  },
  {
    match: /longer quer/i,
    name: 'LM Arena longer queries',
    measures: 'How people prefer answers to longer prompts',
  },
  {
    match: /legal and government/i,
    name: 'LM Arena legal prompts',
    measures: 'How people prefer answers to legal prompts',
  },
  {
    match: /overall|lmarena text/i,
    name: 'LM Arena text',
    measures: 'How people prefer general text answers',
  },
  {
    match: /lmspeed/i,
    name: 'LMSpeed',
    measures: 'Measured reply speed',
  },
  {
    match: /openrouter/i,
    name: 'OpenRouter prices',
    measures: 'Listed price per 1 million tokens',
  },
]

/** Sites named in the catalog. Paths stay at the site root. */
const NAMED_SITES: ReadonlyArray<{ match: RegExp; href: string }> = [
  { match: /arena\.ai/i, href: 'https://arena.ai' },
  { match: /vals\.ai/i, href: 'https://www.vals.ai' },
  { match: /lmspeed\.net/i, href: 'https://lmspeed.net' },
  { match: /openrouter(?:\.ai)?/i, href: 'https://openrouter.ai' },
]

const DOMAIN_RE = /\b((?:[a-z0-9-]+\.)+[a-z]{2,})\b/i

function readableFallbackName(sourceName: string): string {
  const name = sourceName
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name || sourceName.trim()
}

function sourceHref(sourceName: string): string | null {
  const named = NAMED_SITES.find(site => site.match.test(sourceName))
  if (named) return named.href
  const domain = sourceName.match(DOMAIN_RE)?.[1]?.toLowerCase()
  return domain ? `https://${domain}` : null
}

export function formatVerdictAsOf(iso: string | null | undefined): string | null {
  if (!iso) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!match) return iso.trim()
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function verdictSourceLead(categoryLabel: string): string {
  return `Highest on the ${categoryLabel} board among the models you compared. This ranking comes from public rating sites.`
}

/** Visible link text. Names the board and the site it opens. */
export function verdictSourceLinkLabel(name: string, href: string | null): string {
  if (!href) return name
  try {
    const host = new URL(href).hostname.replace(/^www\./, '')
    return host ? `${name} on ${host}` : name
  } catch {
    return name
  }
}

/**
 * One line per board that actually ranked this winner. Vote totals and raw
 * percentiles stay out of the label.
 */
export function verdictSourceLines(
  sourceName: string,
  asOf: string | null | undefined
): VerdictSourceLine[] {
  const raw = sourceName.trim()
  if (!raw) return []
  const guide = SOURCE_GUIDES.find(item => item.match.test(raw))
  return [
    {
      name: guide?.name ?? readableFallbackName(raw),
      measures: guide?.measures ?? 'Public ranking for this category',
      href: sourceHref(raw),
      asOf: asOf?.trim() || null,
    },
  ]
}
