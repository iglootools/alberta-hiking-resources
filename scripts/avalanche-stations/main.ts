/**
 * Lists Avalanche Canada's weather stations on the weather pages.
 *
 *   mise run build-avalanche-stations -- [--dry-run] [--refresh]
 *
 * Reads the station list from avalanche.ca, places each station in the region
 * the region map draws around it, and rewrites the stations block of each
 * region's weather page (run.ts). Like the trip report index it is run by
 * hand and its output committed, never run by CI or at build time.
 *
 * This file is the command line's edge: it parses the arguments, reads the
 * environment and the repository's location, and prints. The result goes to
 * standard output, and a failure to standard error with exit code 1, or 2 for
 * a usage error.
 */
import { homedir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { isIndexError } from '../trip-report-index/errors.ts'
import { clearCache, createFetcher, userCacheDir } from '../trip-report-index/fetch.ts'
import { describeError } from '../trip-report-index/output.ts'
import type { StationRun } from './run.ts'
import { repoPaths, runStations } from './run.ts'
import { BrokenBlockError } from './render.ts'
import { StationListChangedError } from './stations.ts'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const USAGE = `Usage: mise run build-avalanche-stations -- [options]

Lists Avalanche Canada's weather stations on the weather pages under
content/4.weather-trail-conditions/2.popular-locations/, each in the region
the region map draws around it.

Options:
  -n, --dry-run    show which pages would change, writing none
      --refresh    discard the cached station list and read it again
  -h, --help       show this help`

class UsageError extends Error {}

function parseCommandLine(args: string[]): { help: boolean, dryRun: boolean, refresh: boolean } {
  try {
    const { values } = parseArgs({
      args,
      options: {
        'dry-run': { type: 'boolean', short: 'n' },
        'refresh': { type: 'boolean' },
        'help': { type: 'boolean', short: 'h' }
      },
      strict: true,
      allowPositionals: false
    })
    return { help: Boolean(values.help), dryRun: Boolean(values['dry-run']), refresh: Boolean(values.refresh) }
  } catch (error) {
    throw new UsageError((error as Error).message)
  }
}

async function main(): Promise<void> {
  const command = parseCommandLine(process.argv.slice(2))
  if (command.help) {
    console.log(USAGE)
    return
  }
  const paths = repoPaths(REPO, userCacheDir('avalanche-stations', process.env, homedir()))
  if (command.refresh) await clearCache(paths.cacheDir)
  const run = await runStations(paths, createFetcher(paths.cacheDir), command.dryRun)
  console.log(summary(run, process.cwd()).join('\n'))
}

function summary(run: StationRun, cwd: string): string[] {
  const placed = run.stations.length - run.unplaced.length
  const lines = [`${run.stations.length} stations listed, ${placed} of them in a region.`]
  if (run.changes.length === 0) return [...lines, 'No weather page changes.']
  const verb = run.dryRun ? '[dry-run] Would rewrite' : 'Rewrote'
  return [
    ...lines,
    ...run.changes.map(change => `  ${verb} ${relative(cwd, change.path)} (${change.stationCount} station${change.stationCount === 1 ? '' : 's'})`)
  ]
}

/**
 * The failures the run expects are worded and exit 1, or 2 for a usage error;
 * anything else is a bug, rethrown for its stack trace.
 */
await main().catch((error: unknown) => {
  const fail = (text: string, code: 1 | 2) => {
    console.error(`\nFailed: ${text}\n`)
    process.exit(code)
  }
  if (error instanceof UsageError) fail(`${error.message}\n  Run 'mise run build-avalanche-stations -- --help' for the options.`, 2)
  if (error instanceof StationListChangedError) {
    fail(`${error.url} changed shape: ${error.detail}.\n  Fix the parser in scripts/avalanche-stations/stations.ts.`, 1)
  }
  if (error instanceof BrokenBlockError) {
    fail(`${relative(process.cwd(), error.page)} has a broken stations block.\n  Restore both markers, once each, or delete both.`, 1)
  }
  if (isIndexError(error)) fail(describeError(error, process.cwd()).summary, 1)
  throw error
})
