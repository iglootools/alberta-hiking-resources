/**
 * The failures the run reports, as data: a kind and the fields it failed on.
 *
 * Callers branch on these fields rather than on message text — a pagination
 * loop ends on `HttpError.status === 400`, not on a message that happens to
 * contain "400" — and a test can assert on them the same way. None of them
 * holds a sentence: output.ts words each one, from its kind and fields, where
 * it is printed. The `message` every Error must have is only the kind, for a
 * stack trace.
 */
import type { SourceId } from './sources/catalog.ts'

/**
 * `url` with its `key=` query parameter masked. The YouTube Data API takes its
 * credential in the query string, so any URL an error carries, and so prints,
 * goes through this first.
 */
export function redactKey(url: string): string {
  return url.replace(/([?&]key=)[^&]*/i, '$1REDACTED')
}

/** Every failure the run reports, told apart by `kind`; output.ts words each one. */
export type IndexError
  = | HttpError
    | RequestTimeoutError
    | RequestFailedError
    | InvalidJsonError
    | MinimumNotMetError
    | PageLimitError
    | UsageError
    | MissingCredentialError
    | ApiError
    | SourceChangedError
    | UnknownRegionError
    | UnlinkedRegionsError
    | UnknownPagesError
    | MissingMirroredPagesError

/** The base of every IndexError, so the entry point can tell them from a bug. */
abstract class KindedError extends Error {
  abstract readonly kind: IndexError['kind']
}

/** Whether `error` is one of the failures the run reports, rather than a bug. */
export function isIndexError(error: unknown): error is IndexError {
  return error instanceof KindedError
}

/**
 * A response that came back, but not with a 2xx. Network failures are not this.
 * `url` is redacted with `redactKey`.
 */
export class HttpError extends KindedError {
  readonly kind = 'http'
  readonly status: number
  readonly statusText: string
  readonly url: string

  constructor(status: number, statusText: string, url: string) {
    super('http')
    this.name = 'HttpError'
    this.status = status
    this.statusText = statusText
    this.url = redactKey(url)
  }
}

/** A live request took longer than the fetcher allows. `url` is redacted with `redactKey`. */
export class RequestTimeoutError extends KindedError {
  readonly kind = 'request-timeout'
  readonly url: string
  readonly timeoutMs: number

  constructor(url: string, timeoutMs: number) {
    super('request-timeout')
    this.name = 'RequestTimeoutError'
    this.url = redactKey(url)
    this.timeoutMs = timeoutMs
  }
}

/**
 * A live request got no response at all: the host refused the connection, its
 * name did not resolve, or the connection dropped. `url` is redacted with
 * `redactKey`; `cause` is fetch's own error, whose `cause` in turn holds the
 * system's reason when there is one.
 */
export class RequestFailedError extends KindedError {
  readonly kind = 'request-failed'
  readonly url: string
  override readonly cause: Error

  constructor(url: string, cause: Error) {
    super('request-failed', { cause })
    this.name = 'RequestFailedError'
    this.url = redactKey(url)
    this.cause = cause
  }
}

/**
 * A 2xx response that should have been JSON and is not, such as a maintenance
 * page served as 200. `url` is redacted with `redactKey`; `cause` is the
 * parser's own error.
 */
export class InvalidJsonError extends KindedError {
  readonly kind = 'invalid-json'
  readonly url: string
  override readonly cause: Error

  constructor(url: string, cause: Error) {
    super('invalid-json', { cause })
    this.name = 'InvalidJsonError'
    this.url = redactKey(url)
    this.cause = cause
  }
}

/** What a minimum guard counted; output.ts words each kind. */
export type Counted
  /** A source's reports. */
  = | { readonly kind: 'reports' }
    /** A tick-list's table rows. */
    | { readonly kind: 'rows' }
    /** The gazetteer's named features in one country. */
    | { readonly kind: 'place-names', readonly country: 'canada' | 'united-states' }
    /** A Natural Earth layer's features inside the map's extent; `file` is the layer's file name. */
    | { readonly kind: 'map-features', readonly file: string }

/**
 * A source or list yielded fewer items than its guard allows: the site has
 * almost certainly changed shape, and the fix is the parser, never the minimum.
 * `counted` says what was counted.
 */
export class MinimumNotMetError extends KindedError {
  readonly kind = 'minimum-not-met'
  readonly subject: string
  readonly found: number
  readonly minimum: number
  readonly counted: Counted

  constructor(subject: string, found: number, minimum: number, counted: Counted) {
    super('minimum-not-met')
    this.name = 'MinimumNotMetError'
    this.subject = subject
    this.found = found
    this.minimum = minimum
    this.counted = counted
  }
}

/**
 * A paginated read reached its page cap without the API saying it had finished.
 * Stopping there would index part of the archive and look complete. `url` is
 * redacted with `redactKey`.
 */
export class PageLimitError extends KindedError {
  readonly kind = 'page-limit'
  readonly url: string
  readonly limit: number

  constructor(url: string, limit: number) {
    super('page-limit')
    this.name = 'PageLimitError'
    this.url = redactKey(url)
    this.limit = limit
  }
}

/**
 * The command line asked for something the indexer does not offer. `cause` is
 * the argument parser's error, which names the offending argument.
 */
export class UsageError extends KindedError {
  readonly kind = 'usage'
  override readonly cause: Error

  constructor(cause: Error) {
    super('usage', { cause })
    this.name = 'UsageError'
    this.cause = cause
  }
}

/** The environment variables the sources read a credential from. */
export type CredentialVariable = 'YOUTUBE_API_KEY'

/** A credential the run needs is not in the environment. */
export class MissingCredentialError extends KindedError {
  readonly kind = 'missing-credential'
  /** The environment variable that should hold it. */
  readonly variable: CredentialVariable
  /** The source that cannot be read without it. */
  readonly source: SourceId
  /** Where to create one. */
  readonly obtainUrl: string

  constructor(variable: CredentialVariable, source: SourceId, obtainUrl: string) {
    super('missing-credential')
    this.name = 'MissingCredentialError'
    this.variable = variable
    this.source = source
    this.obtainUrl = obtainUrl
  }
}

/**
 * An API answered 2xx, but with an error in the body — YouTube and WordPress.com
 * both do this. `detail` is the API's own text, verbatim, or undefined when the
 * body gave none.
 */
export class ApiError extends KindedError {
  readonly kind = 'api'
  readonly api: string
  readonly detail: string | undefined

  constructor(api: string, detail: string | undefined) {
    super('api')
    this.name = 'ApiError'
    this.api = api
    this.detail = detail
  }
}

/** How a source's answer departs from the shape its adapter was written against. */
export type SourceChange
  /** A list was expected, at the top level or in `field`, and is not there. */
  = | { readonly kind: 'not-a-list', readonly url: string, readonly field?: string }
    /** An object was expected at the top level, and is not there. */
    | { readonly kind: 'not-an-object', readonly url: string }
    /** A tile came back as full as a page can be, so part of it was cut off. */
    | { readonly kind: 'page-full', readonly url: string }
    /** A category the adapter reads by name no longer exists. */
    | { readonly kind: 'category-gone', readonly category: string, readonly url: string }
    /** None of the categories the adapter reads by name exist any more. */
    | { readonly kind: 'no-categories-matched' }
    /** The YouTube channel has no uploads playlist. */
    | { readonly kind: 'no-uploads-playlist', readonly handle: string }

/**
 * A source answered, but not in the shape its adapter was written against: a
 * category gone, a playlist missing, a list that is not a list. Like a missed
 * minimum, the fix is the adapter.
 */
export class SourceChangedError extends KindedError {
  readonly kind = 'source-changed'
  readonly source: string
  readonly change: SourceChange

  constructor(source: string, change: SourceChange) {
    super('source-changed')
    this.name = 'SourceChangedError'
    this.source = source
    this.change = change
  }
}

/** Resolution produced a region id the taxonomy does not have. */
export class UnknownRegionError extends KindedError {
  readonly kind = 'unknown-region'
  readonly objective: string
  readonly regionId: string

  constructor(objective: string, regionId: string) {
    super('unknown-region')
    this.name = 'UnknownRegionError'
    this.objective = objective
    this.regionId = regionId
  }
}

/** The hand-written trip reports index has no card for some generated region pages. */
export class UnlinkedRegionsError extends KindedError {
  readonly kind = 'unlinked-regions'
  readonly page: string
  readonly missing: readonly string[]

  constructor(page: string, missing: readonly string[]) {
    super('unlinked-regions')
    this.name = 'UnlinkedRegionsError'
    this.page = page
    this.missing = missing
  }
}

/**
 * The generated pages' folder holds pages the indexer did not write. Only the
 * index page there is hand-written; any other page is the script's to replace
 * or delete, so it refuses rather than deleting someone's work.
 */
export class UnknownPagesError extends KindedError {
  readonly kind = 'unknown-pages'
  readonly dir: string
  readonly pages: readonly string[]

  constructor(dir: string, pages: readonly string[]) {
    super('unknown-pages')
    this.name = 'UnknownPagesError'
    this.dir = dir
    this.pages = pages
  }
}

/** A weather or accommodation section has no page for some regions. */
export class MissingMirroredPagesError extends KindedError {
  readonly kind = 'missing-mirrored-pages'
  readonly dir: string
  readonly missing: readonly string[]

  constructor(dir: string, missing: readonly string[]) {
    super('missing-mirrored-pages')
    this.name = 'MissingMirroredPagesError'
    this.dir = dir
    this.missing = missing
  }
}
