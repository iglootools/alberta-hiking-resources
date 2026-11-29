# Building and Testing

<!-- toc -->
**On this page**

- [Task reference](#task-reference)
- [Linting and type checking](#linting-and-type-checking)
- [Tests](#tests)
- [Building](#building)
- [CI pipeline](#ci-pipeline)
- [Bundling icon sets](#bundling-icon-sets)
- [Rebuilding the trip report index](#rebuilding-the-trip-report-index)
  - [Annie Ouellet's YouTube channel needs an API key](#annie-ouellets-youtube-channel-needs-an-api-key)
- [Dependency management](#dependency-management)
  - [Renovate and Dependabot are split by job, not by ecosystem](#renovate-and-dependabot-are-split-by-job-not-by-ecosystem)
  - [Further reading](#further-reading)
- [Testing notes](#testing-notes)
<!-- tocstop -->

## Task reference

`mise tasks` lists every task with its description, which is the one place the
full list is kept; [mise.toml](../mise.toml) and
[mise-tasks/](../mise-tasks/) define them. Tasks are named by family, so the
name says what a task does:

| Family | What it does | Run them all with |
|---|---|---|
| `lint-*` | fails without writing anything; each description says how to fix a failure | `mise run lint` |
| writers (`fmt-*`, `toc`) | rewrite files: `fmt` runs ESLint's fixes, dprint and rumdl | `mise run fmt` |
| `test` | runs the tests | `mise run test` |
| `preflight`, `preflight-quick` | every lint and the tests, then the build (`preflight-quick` leaves out the build) | — |
| `ci-*` | what one workflow job runs: `ci-preflight`, `ci-release` | — |

The entry points beyond those:

| Task | Description |
|---|---|
| `mise run install` | Install dependencies (frozen lockfile) |
| `mise run dev` | Start the Nuxt dev server |
| `mise run build` | Build the Nuxt application |
| `mise run build-pages` | Build for GitHub Pages deployment |
| `mise run preview` | Preview the production build |
| `mise run build-trip-index` | Rebuild the by-objective trip report index |
| `mise run renovate-dry-run` | List the updates Renovate would propose, writing nothing (needs `gh auth`) |
| `mise run release` | Release with semantic-release; `--dry-run` previews ([releasing-and-publishing.md](releasing-and-publishing.md)) |

The sections below cover the build, lint, and CI tasks in more detail; see
[setup-development-environment.md](setup-development-environment.md) for
`install` and `dev`.

## Linting and type checking

```bash
mise run lint      # every lint-* task
mise run fmt       # fix what the formatters can, then re-run the lint that failed
```

`lint-types` runs `pnpm typecheck`, which type-checks the Nuxt app with
`nuxt typecheck` and the scripts under [scripts/](../scripts/) with `tsc`.
`lint-markdown` checks the repository's Markdown, not the MDC pages under
`content/`.

## Tests

```bash
mise run test        # pnpm test: node --test over the *.test.ts files
```

The tests cover the trip report index under
[scripts/trip-report-index/test/](../scripts/trip-report-index/test/), and
mostly its failure paths: a scrape that degrades quietly is the failure that
matters there, and it is the one a normal run cannot show. They use Node's
built-in runner, so they add no dependency, and they never touch the network.
Every collaborator a test needs to replace — the HTTP client, the clock, the
environment, the directories — is a parameter, so tests pass a stub in rather
than patching a module, and assert on the fields of the typed errors in
[errors.ts](../scripts/trip-report-index/errors.ts) rather than on message text.

The app and the server have tests too (`app/**/*.test.ts` and
`server/**/*.test.ts`), run by the same runner in the same `mise run test`.

## Building

Build the application for production:

```bash
mise run build
```

Locally preview the production build:

```bash
mise run preview
```

`mise run build` is the ordinary Nuxt build. The deployed site is built by
`mise run build-pages` (`nuxt build --preset github_pages`), which is what
[`publish.yml`](../.github/workflows/publish.yml) runs — see
[releasing-and-publishing.md](releasing-and-publishing.md). The preset changes
the Nitro output, so a plain `mise run build` is not what ships.

## CI pipeline

`mise run ci-preflight` runs the same sequence as the
[`preflight.yml`](../.github/workflows/preflight.yml) workflow: `install` →
`preflight` (every lint and `test` in parallel, then `build`). The build is in
`preflight` because it is itself a check: a broken page fails the prerender.
[`release.yml`](../.github/workflows/release.yml) runs `ci-release`: `install` →
`release`.

[continuous-integration.md](continuous-integration.md) lists every workflow,
what triggers it and what it runs.

## Bundling icon sets

Icons come from [Iconify](https://iconify.design/) (browse them at
[icones.js.org](https://icones.js.org/)), and the site uses only the Lucide set
(`i-lucide-*`), from the `@iconify-json/lucide` package. The build bundles every
icon it finds in use through `icon.clientBundle.scan` in
[nuxt.config.ts](../nuxt.config.ts), so a new Lucide icon needs nothing more. An
icon from another set needs that set's `@iconify-json/<set>` package beside
Lucide's. Why, and the icons the scan cannot see, are in
[ADR-002](architecture-decision-record.md#adr-002--bundle-icons-at-build-time-extending-the-icon-scan-rather-than-replacing-its-globs).

## Rebuilding the trip report index

The region pages under
[content/3.hiking-scrambling-beta/3.trip-reports/](../content/3.hiking-scrambling-beta/3.trip-reports/)
are generated from the trip report sources registered in
[sources/index.ts](../scripts/trip-report-index/sources/index.ts), not written
by hand:

```bash
mise run build-trip-index              # re-read the sources and rewrite the pages
mise run build-trip-index -- --refresh # discard the HTTP cache first
mise run build-trip-index -- --dry-run # report what would change, writing no page
mise run build-trip-index -- --help    # every option
```

Responses are cached under `node_modules/.cache/trip-report-index`, so iterating
on a parser costs nothing; `--refresh` is what an actual content refresh uses. A
full read runs to thousands of throttled requests and takes a while. Most are
individual reports read only because their source's index gives no region (Bob
Spirko's and Golden Scrambles' for a locality line, Andrew Nugara's for his
links to neighbouring reports, On-Top's for the trailhead's coordinates, among
others). The rest read the federal gazetteer, and the USGS one for the American
side of the border, whose place-name positions place objectives by the placed
ones around them — see
[ADR-007](architecture-decision-record.md#adr-007--list-an-objective-under-every-region-a-signal-names-and-show-the-signals)
and
[ADR-009](architecture-decision-record.md#adr-009--empty-the-catch-all-page-from-evidence-the-sources-already-publish).
`--dry-run` (`-n`; `--review-only` is kept as an alias) runs everything a real
run does, the consistency checks and the basemap read included, and reports
what would change without touching any page. The consistency checks run before
the scrape, so a run that would fail them stops before fetching anything.

The task exits 0 on success, 1 when the run fails, and 2 for a usage error: an
unknown argument, or a missing `YOUTUBE_API_KEY`.

The same run draws the region map the three section index pages show, from where
the placed objectives are, and writes it as `app/assets/region-map.json` (the
SVG map) and `public/region-map/regions.geojson` (the MapLibre map). Its land,
lakes and borders are three Natural Earth files, read once and cached like
everything else. The summary lists any region drawn too small to click easily —
see
[ADR-010](architecture-decision-record.md#adr-010--trial-two-region-map-renderers-side-by-side-svg-by-default).

### Annie Ouellet's YouTube channel needs an API key

Every other source needs nothing. Annie Ouellet's channel is read through the
**YouTube Data API v3**, and the task **fails**, with exit code 2, unless
`YOUTUBE_API_KEY` is set:

```bash
export YOUTUBE_API_KEY=...      # in your shell profile, not in the repo
mise run build-trip-index -- --refresh
```

Create the key at
[console.cloud.google.com](https://console.cloud.google.com/apis/credentials) —
a project, *YouTube Data API v3* enabled, an API key, no billing. One run costs
about 7 of the 10,000 free daily quota units, so it is effectively free.

It is not scraped, and should not be: YouTube's `robots.txt` disallows
`/youtubei/`, which is what the channel page's own pagination calls, and
`/feeds/videos.xml`, which rules out the RSS feed. Scraping the channel page is
allowed but reaches only the newest 30 of some 270 videos. The API is the
sanctioned route and the only complete one.

The failure is deliberate, and it is a precondition rather than an error partway
through: every source's preflight runs before the first request, so a missing
key stops the run in the first second, having written nothing and fetched
nothing. Carrying on without it would be worse than stopping — the other sources
would scrape, every region page would be rewritten, and Annie's videos would
quietly disappear from every one of them. A missing key is a broken refresh, not
a smaller one.

`DEBUG=1` adds a stack trace, for a fault in the script rather than in the
configuration.

It is deliberately **not** part of `mise run preflight` or the build. The output
is committed, so a blog being unreachable delays a refresh rather than breaking
a deploy.

Each run also writes `trip-report-review.md` at the repo root (gitignored). It
opens with the objectives that are new on the catch-all page since the version
the run replaced — what a refresh brought in, to place first — then lists the
objectives nothing could place, the ones listed in more than one region, names
split into separate mountains, the ones placed by inference alone (about one in
ten of which is expected to be wrong), near-miss names that may be duplicates,
and names written without their "Mount" or "Peak" beside the objective that has
it. The last two are candidates for `ALIASES`, never merged automatically; a
pair confirmed to be two places goes in `DISTINCT_NAMES` instead, so it is not
offered again. It ends with every name dropped as out of scope and why, to catch
a peak excluded by mistake. Work through it and record the decisions in
[scripts/trip-report-index/curation.ts](../scripts/trip-report-index/curation.ts)
— that file, and the blogs themselves, are the only correct places to fix a
wrong entry. Editing a generated `.md` is pointless; the next run overwrites it.

If a source is redesigned, its adapter will usually return far fewer reports
than before and the run fails with the count it expected. Fix the adapter rather
than lowering the minimum in
[sources/index.ts](../scripts/trip-report-index/sources/index.ts); that guard is
what keeps a broken parser from silently emptying a region page.

The reasoning behind generating Markdown, and behind matching objective names
exactly rather than fuzzily, is in
[ADR-005](architecture-decision-record.md#adr-005--generate-the-by-objective-trip-report-index-into-markdown-and-match-objective-names-exactly).

## Dependency management

[Renovate](https://github.com/apps/renovate/installations/select_target) keeps
dependencies up to date. The GitHub app is installed on the repository; its
behavior is configured in [renovate.json](../renovate.json) (grouped "all"
updates, 14-day minimum age). The
[`renovate-mise-lock.yml`](../.github/workflows/renovate-mise-lock.yml) workflow
keeps the mise lock in sync with Renovate's updates.

Grouping and the 14-day `minimumReleaseAge` come from the shared
[dependency automation guidelines](https://github.com/iglootools/common/blob/main/guidelines/project-setup/dependency-automation.md),
where the reasoning is written up.

### Renovate and Dependabot are split by job, not by ecosystem

The 14-day delay is a supply-chain measure and it works by *waiting*. Waiting is
exactly the wrong response to a published advisory, where the fix is already
known. So the two tools run at opposite latencies over the same ecosystems:

| Tool | Handles | Latency |
|---|---|---|
| Renovate ([renovate.json](../renovate.json)) | routine version updates, grouped into one PR | delayed 14 days |
| Dependabot ([dependabot.yml](../.github/dependabot.yml)) | security updates only | immediate |

`open-pull-requests-limit: 0` is what implements the split: it switches off
Dependabot's *version* updates, and security PRs are exempt from that limit.
Letting both tools propose versions would mean duplicate PRs, half of which
ignore the 14-day delay.

**The config file is only half the setup.** Dependabot security updates are
*repository settings*, and `dependabot.yml` cannot switch them on — a repo with
the file committed and those settings off looks configured while watching
nothing. They are enabled here; see
[continuous-integration.md › GitHub Config](continuous-integration.md#github-config)
for the commands and how to verify.

Two traps worth knowing, both silent. `target-branch` must stay out of
`dependabot.yml` — pointing it at a non-default branch disables security updates
for that ecosystem. And `package-ecosystem` must match what the lockfile
actually is: `npm` is the correct value for pnpm (there is no `pnpm` value), and
a mismatch does not error, it just finds nothing and reports green.

### Further reading

See also the shared
[GitHub Workflows guidelines](https://github.com/iglootools/common/blob/main/guidelines/project-setup/workflows.md)
for the `workflow_dispatch`, lockable-mise-backend, and `timeout-minutes` rules
the workflows here follow.

## Testing notes

See [testing-notes.md](testing-notes.md) for manually validating Open Graph
images, the sitemap, and `robots.txt`.
