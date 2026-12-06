import assert from 'node:assert/strict'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import type { IndexBuild, IndexEvent, IndexPaths } from '../run.ts'
import { buildObjectives } from '../build.ts'
import { GENERATED_PAGES } from '../pages.ts'
import { writeIndex } from '../run.ts'
import { tempDir } from './support.ts'

const build: IndexBuild = {
  reportCount: 1,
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
