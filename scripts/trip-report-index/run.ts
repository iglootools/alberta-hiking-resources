/**
 * The handler for one run of the trip report index: check the hand-written
 * content, scrape every source, place the objectives, draw the region map,
 * decide what to change (plan.ts), and carry it out.
 *
 * It prints nothing and words nothing. Its progress goes to the `onEvent`
 * callback as values, and it returns what it read and the plan it carried out,
 * or with `dryRun` merely decided; main.ts words both and writes the review
 * worksheet. Every path the run reads or writes is in `IndexPaths`, and every
 * choice the command line makes is in `RunOptions`, so a test can run any part
 * of it against a temporary tree.
 */
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Fetcher } from './fetch.ts'
import type { Gazetteer } from './gazetteer.ts'
import type { IndexPlan, IndexStep } from './plan.ts'
import type { BuildResult, CarriedSource, Objective, RawReport } from './types.ts'
import { buildObjectives } from './build.ts'
import { carriedReports, isRefusal, readCommittedPages } from './carried.ts'
import { checkIndexLinks, checkMirroredSections } from './checks.ts'
import { MinimumNotMetError } from './errors.ts'
import { clearCache, createFetcher } from './fetch.ts'
import { readGazetteer } from './gazetteer.ts'
import { readGuidebooks } from './guidebooks.ts'
import { inferRegions } from './inference.ts'
import { readBasemap } from './basemap.ts'
import { GENERATED_PAGES, INDEX_PAGE, findStalePages, previouslyUnsorted } from './pages.ts'
import { planIndex } from './plan.ts'
import { MAP_EXTENT, cellCount, dropIsolated, geoFeatures, mapPoints, projection, rasterize, svgRegion } from './region-map.ts'
import { REGIONS, UNSORTED } from './regions.ts'
import { ACCOMMODATION, TRIP_REPORTS, WEATHER } from './sections.ts'
import type { Credentials, SourceAdapter } from './sources/index.ts'
import { SOURCES } from './sources/index.ts'
import { entryName } from './render.ts'

/** Where a run reads and writes. */
export interface IndexPaths {
  /** The generated region pages, beside the hand-written index page. */
  readonly pagesDir: string
  /**
   * The weather and accommodation sections are written by hand but use this same
   * region taxonomy, so a region added here needs a page in each of them too.
   */
  readonly mirroredSections: readonly string[]
  readonly cacheDir: string
  /**
   * The SVG map's data is imported by its component, so it is bundled and
   * prerendered with the page. The GeoJSON is only fetched by the MapLibre
   * renderer, once a reader picks it, so it is a static file instead.
   */
  readonly mapSvgPath: string
  readonly mapGeojsonPath: string
}

/** The paths of a real run: the repository at `repo`, and the HTTP cache at `cacheDir`. */
export function repoPaths(repo: string, cacheDir: string): IndexPaths {
  return {
    pagesDir: join(repo, 'content', ...TRIP_REPORTS.dir),
    mirroredSections: [WEATHER, ACCOMMODATION].map(section => join(repo, 'content', ...section.dir)),
    cacheDir,
    mapSvgPath: join(repo, 'app', 'assets', 'region-map.json'),
    mapGeojsonPath: join(repo, 'public', 'region-map', 'regions.geojson')
  }
}

export interface RunOptions {
  /** Discard the HTTP cache and re-read every source. */
  readonly refresh: boolean
  /** Decide what would change, and change nothing. */
  readonly dryRun: boolean
  /** Read by the entry point before the run, so a missing one stops it before any request. */
  readonly credentials: Credentials
}

/** The progress of a run, as it happens. A real run also reports each step once carried out. */
export type IndexEvent
  = | { readonly kind: 'scrape-started', readonly sourceCount: number, readonly refresh: boolean }
    | { readonly kind: 'source-read', readonly label: string, readonly reportCount: number }
    | { readonly kind: 'source-carried', readonly source: CarriedSource }
    | { readonly kind: 'guidebooks-read', readonly objectiveCount: number }
    | { readonly kind: 'gazetteer-read', readonly nameCount: number }
    | { readonly kind: 'step-done', readonly step: IndexStep }

export type OnEvent = (event: IndexEvent) => void

/** A region drawn in fewer cells than this is hard to find or click on the map, and is reported. */
export const SMALL_REGION_CELLS = 20

/** What the sources yield: every report, and the sources whose reports were carried over. */
export interface Scraped {
  readonly reports: readonly RawReport[]
  readonly carried: readonly CarriedSource[]
}

/**
 * Reads every source in `sources`. One that refuses the run's requests keeps
 * the reports the pages in `pagesDir` list for it (carried.ts), unless it opts
 * out; any other failure fails the run.
 *
 * A carried-over source is not held to its minimum, which counts everything
 * its scrape reads, trips abroad included, where the pages list only what is in
 * scope. A refusal met with pages that list none of its reports still fails,
 * with the refusal, rather than empty the source from every page.
 */
export async function scrapeSources(
  sources: readonly SourceAdapter[],
  fetchText: Fetcher,
  pagesDir: string,
  credentials: Credentials,
  onEvent: OnEvent
): Promise<Scraped> {
  const reports: RawReport[] = []
  const carried: CarriedSource[] = []
  for (const source of sources) {
    let scraped: RawReport[]
    try {
      scraped = await source.scrape(fetchText, credentials)
    } catch (error) {
      if (!isRefusal(error) || source.carryOverWhenRefused === false) throw error
      const kept = carriedReports(await readCommittedPages(pagesDir), source.id)
      if (kept.length === 0) throw error
      const carriedSource = { label: source.label, reportCount: kept.length, status: error.status, url: error.url }
      onEvent({ kind: 'source-carried', source: carriedSource })
      carried.push(carriedSource)
      reports.push(...kept)
      continue
    }
    if (scraped.length < source.minimumReports) {
      throw new MinimumNotMetError(source.id, scraped.length, source.minimumReports, { kind: 'reports' })
    }
    onEvent({ kind: 'source-read', label: source.label, reportCount: scraped.length })
    reports.push(...scraped)
  }
  return { reports, carried }
}

/**
 * Fails when the hand-written content around the pages has drifted from the
 * regions: the index lacks a card, or the weather or accommodation section
 * lacks a page. They read only REGIONS and hand-written files, so they run
 * before anything is written.
 */
async function checkConsistency(paths: IndexPaths): Promise<void> {
  const slugs = REGIONS.map(region => region.id)
  await checkIndexLinks(join(paths.pagesDir, INDEX_PAGE), [...slugs, UNSORTED.id])
  await checkMirroredSections(paths.mirroredSections, slugs)
}

/** Both renderers' data, and the regions drawn too small to click easily, for the summary. */
export interface RegionMap {
  readonly svg: object
  readonly geojson: object
  readonly smallRegions: readonly string[]
}

/** Draws the region map from the placements over the Natural Earth basemap, which it fetches. */
async function drawRegionMap(cacheDir: string, result: BuildResult, gazetteer: Gazetteer): Promise<RegionMap> {
  const regionIds = REGIONS.map(region => region.id)
  const grid = rasterize(dropIsolated(mapPoints(result.objectives, gazetteer)), regionIds)
  const smallRegions = REGIONS.filter((_, index) => cellCount(grid, index) < SMALL_REGION_CELLS).map(region => region.id)

  const project = projection()
  const basemap = await readBasemap(createFetcher(cacheDir), MAP_EXTENT, project)
  const svg = {
    width: project.width,
    height: project.height,
    regions: REGIONS.map((region, index) => ({ ...svgRegion(grid, index, region.id, region.title, project), group: region.group })),
    ...basemap
  }
  const geojson = {
    type: 'FeatureCollection',
    features: REGIONS.flatMap((region, index) => geoFeatures(grid, index, region.id, region.title))
  }
  return { svg, geojson, smallRegions }
}

/** What the sources yield once placed and drawn: everything the run writes, not yet written. */
export interface IndexBuild {
  readonly reportCount: number
  /** Sources that refused the run, whose reports came from the committed pages instead. */
  readonly carried: readonly CarriedSource[]
  readonly result: BuildResult
  readonly map: RegionMap
}

/** Reads every source and reference list, places the objectives and draws the map. Writes nothing. */
async function readIndex(paths: IndexPaths, { refresh, credentials }: RunOptions, onEvent: OnEvent): Promise<IndexBuild> {
  const { cacheDir } = paths
  onEvent({ kind: 'scrape-started', sourceCount: SOURCES.length, refresh })
  if (refresh) await clearCache(cacheDir)
  // Read before any page is rewritten, so a refusing source keeps what the committed pages list.
  const { reports, carried } = await scrapeSources(SOURCES, createFetcher(cacheDir), paths.pagesDir, credentials, onEvent)

  const guidebooks = await readGuidebooks(createFetcher(cacheDir))
  onEvent({ kind: 'guidebooks-read', objectiveCount: guidebooks.entries.size })
  const gazetteer = await readGazetteer(createFetcher(cacheDir))
  onEvent({ kind: 'gazetteer-read', nameCount: gazetteer.size })

  // Twice: inference reads where the first build placed things, and the second
  // lists every objective under every region a stated or inferred signal names.
  const statedOnly = buildObjectives(reports, guidebooks)
  const result = buildObjectives(reports, guidebooks, inferRegions(statedOnly, gazetteer))
  return { reportCount: reports.length, carried, result, map: await drawRegionMap(cacheDir, result, gazetteer) }
}

/** What a run read, and what it changed or, in a dry run, would change. */
export interface IndexRun extends IndexBuild {
  readonly dryRun: boolean
  /** Every step, carried out in order unless `dryRun`. A step that fails throws, so none here failed. */
  readonly plan: IndexPlan
  /** The objectives on the catch-all page that the page this run replaces did not list. */
  readonly newlyUnsorted: readonly Objective[]
}

/** Carries out one step of the plan. */
async function carryOut(step: IndexStep): Promise<void> {
  switch (step.kind) {
    case 'write-page':
      await mkdir(dirname(step.path), { recursive: true })
      await writeFile(step.path, step.content, 'utf8')
      return
    case 'remove-stale-page':
      await unlink(step.path)
      return
    case 'write-map':
      await mkdir(dirname(step.geojsonPath), { recursive: true })
      await writeFile(step.svgPath, step.svg, 'utf8')
      await writeFile(step.geojsonPath, step.geojson, 'utf8')
  }
}

/**
 * Plans the region pages, the stale pages' removal and the map from `build`,
 * then carries the plan out, unless `dryRun`.
 *
 * Fails with UnknownPagesError before writing anything when the pages folder
 * holds a page the indexer did not generate, so a failure leaves the committed
 * output whole rather than half rewritten.
 */
export async function writeIndex(
  paths: IndexPaths,
  build: IndexBuild,
  dryRun: boolean,
  onEvent: OnEvent = () => {}
): Promise<IndexRun> {
  const stalePages = await findStalePages(paths.pagesDir, new Set(GENERATED_PAGES))
  // Read before the pages are rewritten: this is the page the run replaces.
  const before = await previouslyUnsorted(paths.pagesDir)
  const newlyUnsorted = build.result.unplaced.filter(objective => !before.has(entryName(objective)))

  const plan = planIndex({ ...paths, result: build.result, map: build.map, stalePages })
  if (!dryRun) {
    for (const step of plan.steps) {
      await carryOut(step)
      onEvent({ kind: 'step-done', step })
    }
  }
  return { ...build, dryRun, plan, newlyUnsorted }
}

/**
 * Runs the index once, reporting its progress to `onEvent`, and returns what
 * it read and planned.
 *
 * Everything that can fail runs before the first write, in dry-run mode
 * too: the consistency checks before the scrape, since they read only REGIONS
 * and hand-written files, and the basemap fetch with the scrape. A failure
 * therefore leaves the committed output whole, and dry-run mode shows the
 * failure a real run would hit.
 *
 * Throws the typed errors in errors.ts for a source that changed shape or a
 * failed consistency check; main.ts reports them.
 */
export async function runIndex(paths: IndexPaths, options: RunOptions, onEvent: OnEvent = () => {}): Promise<IndexRun> {
  await checkConsistency(paths)
  return writeIndex(paths, await readIndex(paths, options, onEvent), options.dryRun, onEvent)
}
