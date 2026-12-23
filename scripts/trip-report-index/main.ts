/**
 * Builds the by-objective trip report index.
 *
 *   mise run build-trip-index -- [--dry-run] [--refresh]
 *   mise run build-trip-index -- --help     for the options (cli.ts)
 *
 * It is never run by CI or at build time: the output is committed, so a blog
 * being down can delay a refresh but can never break a deploy.
 *
 * Besides the pages, it draws the region map the section index pages show
 * (region-map.ts), since the map's shapes come from the same placements.
 *
 * This file is the command line's edge: it reads the command line, the
 * environment, the clock and the repository's location, prints the run's
 * progress, steps and summary as output.ts words them, writes the review
 * worksheet, and reports a failure with its exit code. The result (a dry run's
 * plan and the summary) goes to standard output; progress goes to standard
 * error, as a log of the run. The command line is parsed in cli.ts, and the
 * run itself is the handler in run.ts.
 */
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IndexRun } from './run.ts'
import { USAGE, exitCodeFor, parseCommandLine } from './cli.ts'
import { isIndexError } from './errors.ts'
import { userCacheDir } from './fetch.ts'
import { describeError, indent, progressLine, stepLine, summary } from './output.ts'
import { renderReview } from './review.ts'
import { repoPaths, runIndex } from './run.ts'
import { readCredentials } from './sources/index.ts'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * The curation worksheet (review.ts), gitignored. It is the run's report rather
 * than a change to the site, so a dry run writes it too: that is what the older
 * `--review-only` name for a dry run was for.
 */
const REVIEW_PATH = join(REPO, 'trip-report-review.md')

async function main(): Promise<void> {
  const command = parseCommandLine(process.argv.slice(2))
  if (command.kind === 'help') {
    console.log(USAGE)
    return
  }
  // Read before the run announces itself or touches the network, so a missing
  // credential fails in the first second.
  const credentials = readCredentials(process.env)
  const startedAt = new Date()
  const cwd = process.cwd()
  const paths = repoPaths(REPO, userCacheDir('trip-report-index', process.env, homedir()))
  const run = await runIndex(paths, { refresh: command.refresh, dryRun: command.dryRun, credentials },
    event => showProgress(event.kind === 'scrape-started' ? progressLine(event, cwd) : indent(progressLine(event, cwd))))
  if (run.dryRun) {
    for (const step of run.plan.steps) console.log(indent(stepLine(step, true, cwd)))
  }
  await writeFile(REVIEW_PATH, renderReview(run.result, startedAt, { newlyUnsorted: run.newlyUnsorted, carried: run.carried }), 'utf8')
  printSummary(run, cwd)
}

/**
 * Print a progress line on standard error, so a run whose output is captured
 * holds its result alone. Each line says what was done, so it is printed off a
 * terminal too, as a log of the run.
 */
function showProgress(line: string): void {
  console.error(line)
}

function printSummary(run: IndexRun, cwd: string): void {
  for (const { lines, items } of summary(run, REVIEW_PATH, cwd)) {
    console.log(['', ...lines, ...items.map(item => indent(item))].join('\n'))
  }
}

/**
 * The failures the run expects, such as a missing credential or a source that
 * changed shape, are things to read rather than debug, so only their wording
 * is printed. Any other error is a bug in the script: it is rethrown, so Node
 * halts the run with its stack trace and exit code 1.
 */
await main().catch((error: unknown) => {
  if (!isIndexError(error)) throw error
  const { summary, hints } = describeError(error, process.cwd())
  console.error(['', `Failed: ${summary}`, ...hints.map(hint => indent(hint)), ''].join('\n'))
  process.exit(exitCodeFor(error))
})
