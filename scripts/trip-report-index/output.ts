import { relative } from 'node:path'
import type { IndexError, SourceChange } from './errors.ts'
import { sourceLabel } from './sources/catalog.ts'

/**
 * Console formatting, and the wording of every failure the run reports.
 * Indentation is applied where a line is printed rather than baked into the
 * string, so the same text can be nested at any depth.
 */

const INDENT = '  '

export function indent(text: string, depth = 1): string {
  return `${INDENT.repeat(depth)}${text}`
}

/** A path relative to `cwd`, so a printed path can be pasted where the command was run. */
export function shown(path: string, cwd: string): string {
  return relative(cwd, path) || '.'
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
    case 'invalid-json':
      return only(`Not JSON from ${error.url}: ${error.cause.message}`)
    case 'minimum-not-met':
      return {
        summary: `${error.subject}: found ${error.found} ${error.unit}, expected at least ${error.minimum}.`,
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
      return only(`${error.api}: ${error.detail}`)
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
