import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { RawReport } from '../types.ts'
import { buildObjectives } from '../build.ts'
import { canonKey } from '../canon.ts'
import { GENERATED_PAGES, UNSORTED_PAGE, pageName } from '../pages.ts'
import { planIndex } from '../plan.ts'
import { REGIONS } from '../regions.ts'

// Names no source or curation entry will ever mention: one placed in Banff by
// a guidebook region, one nothing places.
const PLACED = 'Mount Testington'
const UNPLACED = 'Peak Untestable'
const reportOf = (name: string): RawReport => ({ sourceId: 'anugara', title: name, url: `https://x.test/${name}`, objectives: [name] })
const result = buildObjectives([reportOf(PLACED), reportOf(UNPLACED)],
  { entries: new Map(), regions: new Map([[canonKey(PLACED), 'banff']]) })

const BANFF_PAGE = pageName(REGIONS.findIndex(region => region.id === 'banff') + 2, 'banff')

const inputs = {
  pagesDir: '/repo/pages',
  mapSvgPath: '/repo/region-map.json',
  mapGeojsonPath: '/repo/regions.geojson',
  result,
  map: { svg: { regions: [] }, geojson: { features: [] } },
  stalePages: ['99.retired-region.md']
}

describe('planIndex', () => {
  const { steps } = planIndex(inputs)

  it('writes a page per region and the catch-all page last, then removes the stale pages and writes the map', () => {
    assert.deepEqual(steps.map(step => step.kind === 'write-map' ? step.kind : step.name),
      [...GENERATED_PAGES, '99.retired-region.md', 'write-map'])
    assert.equal(steps.filter(step => step.kind === 'write-page').at(-1)?.name, UNSORTED_PAGE)
  })

  it('puts each objective on the page of its region, or on the catch-all page', () => {
    const pages = steps.flatMap(step => step.kind === 'write-page' ? [step] : [])
    const banff = pages.find(page => page.name === BANFF_PAGE)!
    const unsorted = pages.find(page => page.name === UNSORTED_PAGE)!
    assert.deepEqual([banff.path, banff.regionId, banff.objectiveCount], [`/repo/pages/${BANFF_PAGE}`, 'banff', 1])
    assert.match(banff.content, new RegExp(PLACED))
    assert.equal(unsorted.objectiveCount, 1)
    assert.match(unsorted.content, new RegExp(UNPLACED))
  })

  it('serializes', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(planIndex(inputs))), planIndex(inputs))
  })
})
