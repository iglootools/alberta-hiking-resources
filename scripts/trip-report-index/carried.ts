/**
 * A source that refuses the run's requests keeps the reports the committed
 * pages list for it, read back from those pages, instead of failing the run.
 *
 * A blog that puts a bot check in front of every page (Spectacular Mountains
 * did, in December 2026) would otherwise block every refresh, and dropping it
 * would empty its reports from every region page. The committed pages are the
 * last good scrape of it, so its reports are carried over from them until it
 * answers again. Only a refusal is carried over: a 403 or a 429. A source that
 * changed shape, timed out or lost a page still fails the run, since carrying
 * those over would hide a broken adapter.
 *
 * What the pages keep of a report is its URL, its title, every objective whose
 * entry links it, and the region they credit the source with. What they do not
 * keep is the report's links to the author's other reports and its locality,
 * so an objective placed only by inference from those can move, and an entry's
 * sub-range is the objective's, not the report's. Each run that carries a
 * source over says so in its summary and its review worksheet.
 *
 * See docs/architecture-decision-record.md › ADR-016.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { RawReport } from './types.ts'
import type { SourceId } from './sources/catalog.ts'
import { HttpError } from './errors.ts'
import { REGIONS, UNSORTED } from './regions.ts'
import { pageName } from './pages.ts'
import { sourceLabel } from './sources/catalog.ts'

/** The statuses a site answers with when it refuses automated clients, rather than failing. */
const REFUSAL_STATUSES: ReadonlySet<number> = new Set([403, 429])

/** Whether `error` is a site refusing the run's requests, which carries its source over. */
export function isRefusal(error: unknown): error is HttpError {
  return error instanceof HttpError && REFUSAL_STATUSES.has(error.status)
}

/** A generated page and the region it lists, or undefined for the catch-all page. */
export interface CommittedPage {
  readonly regionId: string | undefined
  readonly markdown: string
}

/** The committed region pages and the catch-all page in `pagesDir`, those that exist. */
export async function readCommittedPages(pagesDir: string): Promise<CommittedPage[]> {
  const pages = [
    ...REGIONS.map((region, index) => ({ regionId: region.id as string | undefined, name: pageName(index + 2, region.id) })),
    { regionId: undefined, name: pageName(REGIONS.length + 2, UNSORTED.id) }
  ]
  const read: CommittedPage[] = []
  for (const { regionId, name } of pages) {
    try {
      read.push({ regionId, markdown: await readFile(join(pagesDir, name), 'utf8') })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return read
}

const REGION_IDS_BY_TITLE = new Map(REGIONS.map(region => [region.title, region.id]))

/** Undoes render.ts's escapeText. */
function unescapeText(value: string): string {
  return value.replace(/\\(.)/g, '$1')
}

/** Undoes render.ts's escapeTitle, but for the quote, which it turned into a curly one for good. */
function unescapeTitle(value: string): string {
  return value.replace(/\\\\/g, '\\')
}

const ENTRY = /^- \*\*((?:[^*\\]|\\.)+)\*\*/
/** `[Label](destination "title")`, the destination in angle brackets when it holds a parenthesis. */
const LINK = /\[([^\]]+)\]\((?:<([^>]*)>|([^\s)]+))(?: "((?:[^"\\]|\\.)*)")?\)/g
/** One clause of the evidence line: the region, bold on its own page or linked from another, then its signals. */
const CLAUSE = /^(?:\*\*(.+?)\*\*|\[(.+?)\]\([^)]*\)): (.*)$/

/** The regions the evidence line under an entry credits `label` with stating. */
function statedBy(evidence: string, label: string): Set<string> {
  const regions = new Set<string>()
  for (const clause of evidence.replace(/^ {2}- /, '').split(' · ')) {
    const match = CLAUSE.exec(clause)
    if (!match) continue
    const regionId = REGION_IDS_BY_TITLE.get(match[1] ?? match[2]!)
    // The blogs that state a region come first, before any inferred signal.
    const blogs = match[3]!.split('; ')[0]!.split(', ')
    if (regionId && blogs.includes(label)) regions.add(regionId)
  }
  return regions
}

interface Carried {
  title: string | undefined
  readonly objectives: string[]
  /** The regions every entry linking the report agrees the source states, or undefined before the first. */
  regions: Set<string> | undefined
}

/**
 * The reports `pages` list for `sourceId`, one per URL, in the order the pages
 * first list them.
 *
 * A report gets the region its entries credit the source with when they agree
 * on one; an objective with two of the source's reports filed in different
 * regions credits it with both, so each report then takes the region its other
 * entries narrow it to, or none. A report listed only on the catch-all page
 * gets none, as it had none before.
 */
export function carriedReports(pages: readonly CommittedPage[], sourceId: SourceId): RawReport[] {
  const label = sourceLabel(sourceId)
  const byUrl = new Map<string, Carried>()
  const seenEntries = new Set<string>()

  for (const { markdown } of pages) {
    const lines = markdown.split('\n')
    lines.forEach((line, index) => {
      const entry = ENTRY.exec(line)
      if (!entry) return
      // An objective listed under two regions is on both pages, its entry line the
      // same on each. Its name alone is not enough: a name split into two
      // mountains is two objectives, on two pages, with different links.
      if (seenEntries.has(line)) return
      seenEntries.add(line)
      const name = unescapeText(entry[1]!)
      const evidence = lines[index + 1]?.startsWith('  - ') ? lines[index + 1]! : ''
      const stated = statedBy(evidence, label)

      for (const link of line.matchAll(LINK)) {
        if (link[1] !== label) continue
        const url = link[2] ?? link[3]!
        const carried = byUrl.get(url) ?? { title: undefined, objectives: [], regions: undefined }
        byUrl.set(url, carried)
        if (link[4] !== undefined) carried.title = unescapeTitle(link[4])
        if (!carried.objectives.includes(name)) carried.objectives.push(name)
        carried.regions = carried.regions === undefined
          ? new Set(stated)
          : new Set([...carried.regions].filter(regionId => stated.has(regionId)))
      }
    })
  }

  return [...byUrl].map(([url, { title, objectives, regions }]) => {
    const [region, ...others] = regions ?? []
    return {
      sourceId,
      // A link has a title only when the report's differs from the objective's name.
      title: title ?? objectives[0]!,
      url,
      objectives,
      ...(region && others.length === 0 ? { carriedRegion: region } : {})
    }
  })
}
