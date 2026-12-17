/**
 * The handler for one run: read the station list, place each station in a
 * region by the region map, and rewrite the stations block of every weather
 * page whose block changes.
 *
 * It prints nothing. It returns what it read and the pages it changed, or with
 * `dryRun` would change, and main.ts words them. Every path is in
 * `StationPaths`, and the fetcher is a parameter, so a test can run it against
 * a temporary tree without the network.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Fetcher } from '../trip-report-index/fetch.ts'
import { REGIONS } from '../trip-report-index/regions.ts'
import { WEATHER } from '../trip-report-index/sections.ts'
import { MissingMirroredPagesError } from '../trip-report-index/errors.ts'
import type { Station } from './stations.ts'
import { STATION_LIST_URL, parseStationList } from './stations.ts'
import { regionAt, regionShapes } from './placement.ts'
import { renderBlock, spliceBlock } from './render.ts'

/** Where a run reads and writes. */
export interface StationPaths {
  /** The hand-written weather pages, one per region. */
  readonly weatherDir: string
  /** The region map's GeoJSON, which the trip report index draws. */
  readonly regionMapPath: string
  readonly cacheDir: string
}

/** The paths of a real run: the repository at `repo`, and the HTTP cache at `cacheDir`. */
export function repoPaths(repo: string, cacheDir: string): StationPaths {
  return {
    weatherDir: join(repo, 'content', ...WEATHER.dir),
    regionMapPath: join(repo, 'public', 'region-map', 'regions.geojson'),
    cacheDir
  }
}

/** One weather page the run rewrites. */
export interface PageChange {
  readonly path: string
  readonly regionId: string
  readonly stationCount: number
}

export interface StationRun {
  readonly dryRun: boolean
  readonly stations: readonly Station[]
  /** The stations in no region, which no page lists. */
  readonly unplaced: readonly Station[]
  /** The pages whose block changed, written unless `dryRun`. */
  readonly changes: readonly PageChange[]
}

/**
 * Reads the list through `fetchText`, places the stations and rewrites the
 * pages, unless `dryRun`. Every page is read and spliced before the first is
 * written, so a page with a broken block fails the run with nothing written.
 */
export async function runStations(paths: StationPaths, fetchText: Fetcher, dryRun: boolean): Promise<StationRun> {
  const stations = parseStationList(await fetchText(STATION_LIST_URL))
  const shapes = regionShapes(JSON.parse(await readFile(paths.regionMapPath, 'utf8')))

  const byRegion = new Map<string, Station[]>()
  const unplaced: Station[] = []
  for (const station of stations) {
    const regionId = regionAt(station, shapes)
    if (regionId === undefined) unplaced.push(station)
    else byRegion.set(regionId, [...(byRegion.get(regionId) ?? []), station])
  }

  const pages = await weatherPages(paths.weatherDir)
  const writes: { path: string, content: string, change: PageChange }[] = []
  for (const region of REGIONS) {
    const path = pages.get(region.id)!
    const regionStations = byRegion.get(region.id) ?? []
    const page = await readFile(path, 'utf8')
    const block = regionStations.length > 0 ? renderBlock(regionStations) : undefined
    const content = spliceBlock(page, block, path)
    if (content !== page) {
      writes.push({ path, content, change: { path, regionId: region.id, stationCount: regionStations.length } })
    }
  }

  if (!dryRun) {
    for (const { path, content } of writes) await writeFile(path, content, 'utf8')
  }
  return { dryRun, stations, unplaced, changes: writes.map(write => write.change) }
}

/** Each region's weather page by region id. Fails, as the trip report index does, when one is missing. */
async function weatherPages(dir: string): Promise<Map<string, string>> {
  const pages = new Map((await readdir(dir))
    .filter(name => name.endsWith('.md'))
    .map(name => [name.replace(/^\d+\./, '').replace(/\.md$/, ''), join(dir, name)]))
  const missing = REGIONS.map(region => region.id).filter(id => !pages.has(id))
  if (missing.length > 0) throw new MissingMirroredPagesError(dir, missing)
  return pages
}
