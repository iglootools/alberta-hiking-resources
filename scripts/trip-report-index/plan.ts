/**
 * What a run will change in the repository, decided before anything changes.
 *
 * The run gets its plan from `planIndex`, a pure function of what it read,
 * then carries the steps out in order; a dry run stops at the plan and
 * returns it. Both therefore come from the same decision, and a dry run shows
 * exactly what the real run would do. Each step holds the values it needs,
 * contents included, so it serializes and is carried out without deciding
 * anything.
 */
import { join } from 'node:path'
import type { BuildResult } from './types.ts'
import { GENERATED_PAGES } from './pages.ts'
import { REGIONS, UNSORTED } from './regions.ts'
import { renderRegionPage } from './render.ts'

/**
 * One change a run makes to the repository. Paths are absolute, and every
 * string beside one is that file's whole content. The map is one step, its two
 * files being the same map for two renderers.
 */
export type IndexStep
  = | {
    readonly kind: 'write-page'
    readonly path: string
    readonly name: string
    readonly regionId: string
    readonly objectiveCount: number
    readonly content: string
  }
  | { readonly kind: 'remove-stale-page', readonly path: string, readonly name: string }
  | {
    readonly kind: 'write-map'
    readonly svgPath: string
    readonly svg: string
    readonly geojsonPath: string
    readonly geojson: string
  }

/** The steps of one run, in the order they are carried out. */
export interface IndexPlan {
  readonly steps: readonly IndexStep[]
}

/** What `planIndex` decides from: the pages folder's state, and what the run read. */
export interface PlanInputs {
  readonly pagesDir: string
  readonly mapSvgPath: string
  readonly mapGeojsonPath: string
  readonly result: BuildResult
  /** The SVG and GeoJSON map data, as drawn. */
  readonly map: { readonly svg: object, readonly geojson: object }
  /** Generated pages in the folder that no region produces any more. */
  readonly stalePages: readonly string[]
}

/**
 * The steps that bring the repository up to date with `result`: a page per
 * region, the catch-all page last, the stale pages removed, then the map.
 *
 * The catch-all is not a region: the weather and accommodation sections
 * mirror REGIONS, and asking them to carry a forecast for "unsorted" would
 * make no sense.
 */
export function planIndex({ pagesDir, mapSvgPath, mapGeojsonPath, result, map, stalePages }: PlanInputs): IndexPlan {
  const pages = [
    ...REGIONS.map(region => ({ region, objectives: result.byRegion.get(region.id) ?? [] })),
    { region: UNSORTED, objectives: result.unplaced }
  ]
  const writes: IndexStep[] = pages.map(({ region, objectives }, index) => {
    const name = GENERATED_PAGES[index]!
    return {
      kind: 'write-page',
      path: join(pagesDir, name),
      name,
      regionId: region.id,
      objectiveCount: objectives.length,
      content: renderRegionPage(region, objectives)
    }
  })
  const removals: IndexStep[] = stalePages.map(name => ({ kind: 'remove-stale-page', path: join(pagesDir, name), name }))
  const mapStep: IndexStep = {
    kind: 'write-map',
    svgPath: mapSvgPath,
    svg: `${JSON.stringify(map.svg)}\n`,
    geojsonPath: mapGeojsonPath,
    geojson: `${JSON.stringify(map.geojson)}\n`
  }
  return { steps: [...writes, ...removals, mapStep] }
}
