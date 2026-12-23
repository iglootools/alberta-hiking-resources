import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import type { IndexBuild, IndexEvent, IndexPaths } from '../run.ts'
import type { SourceAdapter } from '../sources/index.ts'
import type { RawReport } from '../types.ts'
import { buildObjectives } from '../build.ts'
import { HttpError } from '../errors.ts'
import { GENERATED_PAGES, pageName } from '../pages.ts'
import { renderRegionPage } from '../render.ts'
import { REGIONS } from '../regions.ts'
import { scrapeSources, writeIndex } from '../run.ts'
import { stubFetcher, tempDir } from './support.ts'

const build: IndexBuild = {
  reportCount: 1,
  carried: [],
  result: buildObjectives([{ sourceId: 'anugara', title: 'Peak Untestable', url: 'https://x.test/1', objectives: ['Peak Untestable'] }]),
  map: { svg: { regions: [] }, geojson: { features: [] }, smallRegions: [] }
}

describe('writeIndex', async () => {
  const root = await tempDir()
  after(() => rm(root, { recursive: true, force: true }))
  let count = 0

  /** A fresh tree with an empty pages folder and nothing written yet. */
  async function tree(): Promise<IndexPaths> {
    const dir = join(root, String(count += 1))
    const paths = {
      pagesDir: join(dir, 'pages'),
      mirroredSections: [],
      cacheDir: join(dir, 'cache'),
      mapSvgPath: join(dir, 'region-map.json'),
      mapGeojsonPath: join(dir, 'region-map', 'regions.geojson')
    }
    await mkdir(paths.pagesDir, { recursive: true })
    return paths
  }

  it('carries out the plan, reporting each step once done', async () => {
    const paths = await tree()
    const events: IndexEvent[] = []
    const run = await writeIndex(paths, build, false, event => events.push(event))
    assert.deepEqual((await readdir(paths.pagesDir)).sort(), [...GENERATED_PAGES].sort())
    assert.deepEqual((await readdir(join(paths.pagesDir, '..'))).sort(), ['pages', 'region-map', 'region-map.json'])
    assert.deepEqual(events, run.plan.steps.map(step => ({ kind: 'step-done', step })))
    assert.deepEqual(run.newlyUnsorted.map(objective => objective.name), ['Peak Untestable'])
  })

  it('returns the plan a real run carries out in dry-run mode, writing nothing and reporting no step', async () => {
    const paths = await tree()
    const events: IndexEvent[] = []
    const dryRun = await writeIndex(paths, build, true, event => events.push(event))
    assert.equal(dryRun.dryRun, true)
    assert.deepEqual(await readdir(paths.pagesDir), [])
    assert.deepEqual(await readdir(join(paths.pagesDir, '..')), ['pages'])
    assert.deepEqual(events, [])
    assert.deepEqual(dryRun.plan, (await writeIndex(paths, build, false)).plan)
  })

  it('writes nothing when the pages folder holds a page it did not generate', async () => {
    const paths = await tree()
    await writeFile(join(paths.pagesDir, '98.guide.md'), '# How to read the index\n')
    await assert.rejects(writeIndex(paths, build, false), { name: 'UnknownPagesError' })
    assert.deepEqual(await readdir(paths.pagesDir), ['98.guide.md'])
    assert.deepEqual(await readdir(join(paths.pagesDir, '..')), ['pages'])
  })
})

describe('scrapeSources', async () => {
  const root = await tempDir()
  after(() => rm(root, { recursive: true, force: true }))
  const credentials = { youtubeApiKey: 'unused' }
  const fetchText = stubFetcher(() => 404)

  const report = (sourceId: RawReport['sourceId'], name: string): RawReport =>
    ({ sourceId, title: name, url: `https://${sourceId}.test/${name.toLowerCase().replace(/ /g, '-')}`, objectives: [name], sourceRegion: 'canada/kananaskis' })

  /** A pages folder committing one Spectacular Mountains report, on the Kananaskis page. */
  async function committedPages(): Promise<string> {
    const pagesDir = await mkdtemp(join(root, 'pages-'))
    const result = buildObjectives([report('spectacularmountains', 'Mount Kidd')])
    const index = REGIONS.findIndex(region => region.id === 'kananaskis-canmore')
    await writeFile(join(pagesDir, pageName(index + 2, 'kananaskis-canmore')),
      renderRegionPage(REGIONS[index]!, result.byRegion.get('kananaskis-canmore') ?? []))
    return pagesDir
  }

  const source = (id: SourceAdapter['id'], scrape: SourceAdapter['scrape'], extra: Partial<SourceAdapter> = {}): SourceAdapter =>
    ({ id, label: id, home: `https://${id}.test/`, scrape, minimumReports: 1, ...extra })
  const refusing = (status: number) => async () => {
    throw new HttpError(status, 'Refused', 'https://spectacularmountains.test/wp-json')
  }

  it('carries a source that refuses the run over from the committed pages, and reads the others', async () => {
    const pagesDir = await committedPages()
    const events: IndexEvent[] = []
    const scraped = await scrapeSources([
      source('spirko', async () => [report('spirko', 'Mount Kidd')]),
      source('spectacularmountains', refusing(403))
    ], fetchText, pagesDir, credentials, event => events.push(event))

    assert.deepEqual(scraped.reports.map(each => [each.sourceId, each.url, each.carriedRegion]), [
      ['spirko', 'https://spirko.test/mount-kidd', undefined],
      ['spectacularmountains', 'https://spectacularmountains.test/mount-kidd', 'kananaskis-canmore']
    ])
    const carried = { label: 'spectacularmountains', reportCount: 1, status: 403, url: 'https://spectacularmountains.test/wp-json' }
    assert.deepEqual(scraped.carried, [carried])
    assert.deepEqual(events, [
      { kind: 'source-read', label: 'spirko', reportCount: 1 },
      { kind: 'source-carried', source: carried }
    ])
  })

  it('fails on any other failure, such as a 404', async () => {
    const pagesDir = await committedPages()
    await assert.rejects(scrapeSources([source('spectacularmountains', refusing(404))], fetchText, pagesDir, credentials, () => {}),
      { kind: 'http', status: 404 })
  })

  it('fails on a refusal from a source that opts out of being carried over', async () => {
    const pagesDir = await committedPages()
    await assert.rejects(scrapeSources([source('spectacularmountains', refusing(403), { carryOverWhenRefused: false })],
      fetchText, pagesDir, credentials, () => {}), { kind: 'http', status: 403 })
  })

  it('fails with the refusal when the committed pages list none of its reports', async () => {
    // The pages list a Spectacular Mountains report, and none of Bill Kerr's.
    const pagesDir = await committedPages()
    await assert.rejects(scrapeSources([source('billkerr', refusing(429))],
      fetchText, pagesDir, credentials, () => {}), { kind: 'http', status: 429 })
  })
})
