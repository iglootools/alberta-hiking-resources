import { relative } from 'node:path'
import type { Counted, IndexError, SourceChange } from './errors.ts'
import type { IndexStep } from './plan.ts'
import type { IndexEvent, IndexRun } from './run.ts'
import { REGIONS } from './regions.ts'
import { SMALL_REGION_CELLS } from './run.ts'
import { sourceLabel } from './sources/catalog.ts'
import { isInferredOnly, isMultiRegion } from './types.ts'

/**
 * Every word the indexer prints: its progress, the steps of its plan, its
 * summary and its failures, each worded from the values run.ts and errors.ts
 * return. Indentation is applied where a line is printed rather than baked
 * into the string, so the same text can be nested at any depth.
 */

const INDENT = '  '

export function indent(text: string, depth = 1): string {
  return `${INDENT.repeat(depth)}${text}`
}

/** A path relative to `cwd`, so a printed path can be pasted where the command was run. */
export function shown(path: string, cwd: string): string {
  return relative(cwd, path) || '.'
}

/** `text` labelled as what a dry run would do, rather than did. */
export function dryRunLabel(text: string): string {
  return `[dry-run] ${text}`
}

/** The line reporting `event`. */
export function progressLine(event: IndexEvent, cwd: string): string {
  switch (event.kind) {
    case 'scrape-started':
      return `Scraping ${event.sourceCount} sources${event.refresh ? ' (cache cleared)' : ''}…`
    case 'source-read':
      return counted(event.label, event.reportCount, 'reports')
    case 'source-carried':
      return `${counted(event.source.label, event.source.reportCount, 'reports')}, carried over: ${event.source.status} for ${event.source.url}`
    case 'guidebooks-read':
      return counted('Guidebook lists', event.objectiveCount, 'objectives')
    case 'gazetteer-read':
      return counted('Place names', event.nameCount, 'names')
    case 'step-done':
      return stepLine(event.step, false, cwd)
  }
}

function counted(label: string, count: number, unit: string): string {
  return `${label.padEnd(18)} ${String(count).padStart(5)} ${unit}`
}

/** The line for one step of the plan, as carried out or, with `dryRun`, as it would be. */
export function stepLine(step: IndexStep, dryRun: boolean, cwd: string): string {
  switch (step.kind) {
    case 'write-page':
      return dryRun
        ? dryRunLabel(`Would write ${step.name} (${step.objectiveCount} objectives)`)
        : `${String(step.objectiveCount).padStart(5)}  ${step.name}`
    case 'remove-stale-page':
      return dryRun ? dryRunLabel(`Would remove stale page ${step.name}`) : `removed stale page ${step.name}`
    case 'write-map': {
      const files = `${shown(step.svgPath, cwd)}, ${shown(step.geojsonPath, cwd)}`
      return dryRun ? dryRunLabel(`Would write the region map to ${files}`) : `region map  ${files}`
    }
  }
}

/** One paragraph of the summary: its lines, then the items listed under them. */
export interface Paragraph {
  readonly lines: readonly string[]
  readonly items: readonly string[]
}

/** The summary of a finished run, pointing at the review worksheet at `reviewPath`. */
export function summary(run: IndexRun, reviewPath: string, cwd: string): Paragraph[] {
  const { result, reportCount, carried, newlyUnsorted, map, dryRun } = run
  const listings = [...result.byRegion.values()].reduce((sum, list) => sum + list.length, 0)
  const placed = result.objectives.length - result.unplaced.length
  const multiRegion = result.objectives.filter(isMultiRegion).length
  const inferredOnly = result.objectives.filter(isInferredOnly).length
  const totals = `${placed} objectives placed, ${listings} listings across ${REGIONS.length} pages, `
    + `${reportCount} reports, ${result.dropped.length} out of scope.`
  const paragraphs: Paragraph[] = [{
    lines: [
      dryRun ? dryRunLabel(totals) : totals,
      `${multiRegion} in more than one region, ${inferredOnly} placed by inference alone, `
      + `${result.unplaced.length} unplaced — see ${shown(reviewPath, cwd)}`
    ],
    items: []
  }]
  if (carried.length > 0) {
    paragraphs.push({
      lines: ['Refused the run, so their reports were carried over from the committed pages, without the links '
        + 'between reports that place some objectives:'],
      items: carried.map(source => `${source.label}: ${source.reportCount} reports (${source.status} for ${source.url})`)
    })
  }
  if (newlyUnsorted.length > 0) {
    paragraphs.push({
      lines: [`${newlyUnsorted.length} new on the catch-all page:`],
      items: newlyUnsorted.map(objective => objective.name)
    })
  }
  if (map.smallRegions.length > 0) {
    paragraphs.push({
      lines: [`Drawn in fewer than ${SMALL_REGION_CELLS} cells on the region map, mostly because their `
        + 'objectives are shared with a neighbour:'],
      items: map.smallRegions
    })
  }
  return paragraphs
}

/** A failure as worded for the user: what went wrong, then how to fix it, one line each. */
export interface ErrorText {
  readonly summary: string
  readonly hints: readonly string[]
}

/** How `error` reads to the user, its paths shown relative to `cwd`. */
export function describeError(error: IndexError, cwd: string): ErrorText {
  const only = (summary: string): ErrorText => ({ summary, hints: [] })
  switch (error.kind) {
    case 'http':
      return only(`${error.status} ${error.statusText} for ${error.url}`)
    case 'request-timeout':
      return only(`No complete response within ${error.timeoutMs / 1000} s from ${error.url}`)
    case 'request-failed':
      return only(`No response from ${error.url}: ${failureReason(error.cause)}`)
    case 'invalid-json':
      return only(`Not JSON from ${error.url}: ${error.cause.message}`)
    case 'minimum-not-met':
      return {
        summary: `${error.subject}: found ${error.found} ${describeCounted(error.counted)}, expected at least ${error.minimum}.`,
        hints: ['The site has probably changed shape — fix the parser rather than lowering the minimum.']
      }
    case 'page-limit':
      return {
        summary: `Still paginating after ${error.limit} pages at ${error.url}.`,
        hints: ['Raise the cap; the archive has outgrown it.']
      }
    case 'usage':
      return { summary: error.cause.message, hints: ['Run \'mise run build-trip-index -- --help\' for the options.'] }
    case 'missing-credential':
      return {
        summary: `${error.variable} is not set, so ${sourceLabel(error.source)}'s channel cannot be read and the `
          + 'pages would be rewritten without her videos.',
        hints: [
          `Create a key at ${error.obtainUrl} — a project, the YouTube Data API v3 enabled, an API key, no billing.`,
          `Then: export ${error.variable}=... (one run costs about 7 of the 10,000 free daily quota units).`
        ]
      }
    case 'api':
      return only(`${error.api}: ${error.detail ?? 'an error with no message'}`)
    case 'source-changed':
      return only(`${error.source}: ${describeChange(error.change)}`)
    case 'unknown-region':
      return only(`Objective "${error.objective}" resolved to unknown region "${error.regionId}"`)
    case 'unlinked-regions':
      return { summary: `${error.page} does not link: ${error.missing.join(', ')}.`, hints: ['Add a card for each.'] }
    case 'unknown-pages':
      return {
        summary: `${shown(error.dir, cwd)} holds pages the indexer did not generate: ${error.pages.join(', ')}.`,
        hints: ['Move each out of this folder: the indexer owns every page in it but the index.']
      }
    case 'missing-mirrored-pages':
      return {
        summary: `${shown(error.dir, cwd)} has no page for: ${error.missing.join(', ')}.`,
        hints: ['Weather and accommodation use the same regions as the trip reports; add a page '
          + 'for each, or remove the region from regions.ts.']
      }
  }
}

/** fetch's own reason for a failed request: the system's, such as ECONNREFUSED, when it gives one. */
function failureReason(error: Error): string {
  return error.cause instanceof Error ? error.cause.message : error.message
}

function describeChange(change: SourceChange): string {
  switch (change.kind) {
    case 'not-a-list':
      return change.field ? `no ${change.field} array at ${change.url}` : `expected a JSON array at ${change.url}`
    case 'not-an-object':
      return `expected a JSON object at ${change.url}`
    case 'page-full':
      return `${change.url} returned a full page; split the tiles`
    case 'category-gone':
      return `no "${change.category}" category any more (${change.url})`
    case 'no-categories-matched':
      return 'none of the categories it reads matched; the site has been recategorised'
    case 'no-uploads-playlist':
      return `no uploads playlist for @${change.handle}`
  }
}

function describeCounted(counted: Counted): string {
  switch (counted.kind) {
    case 'reports':
      return 'reports'
    case 'rows':
      return 'rows'
    case 'place-names':
      return counted.country === 'canada' ? 'named features' : 'named US features'
    case 'map-features':
      return `${counted.file} features in the map extent`
  }
}
