import assert from 'node:assert/strict'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { buildObjectives } from '../build.ts'
import { GENERATED_PAGES, INDEX_PAGE, UNSORTED_PAGE, findStalePages, pageName, previouslyUnsorted } from '../pages.ts'
import { REGIONS, UNSORTED } from '../regions.ts'
import { renderRegionPage } from '../render.ts'
import { tempDir } from './support.ts'

const UNPLACED = 'Peak Untestable'
const unplaced = buildObjectives([{ sourceId: 'anugara', title: UNPLACED, url: 'https://x.test/1', objectives: [UNPLACED] }]).unplaced

describe('region pages', async () => {
  const root = await tempDir()
  after(() => rm(root, { recursive: true, force: true }))
  let count = 0
  /** A fresh pages folder holding the generated pages and the hand-written index. */
  const pagesDir = async () => {
    const dir = join(root, String(count += 1))
    await mkdir(dir)
    await writeFile(join(dir, INDEX_PAGE), 'hand-written')
    for (const name of GENERATED_PAGES) await writeFile(join(dir, name), renderRegionPage(REGIONS[0]!, []))
    return dir
  }
  const keep = new Set(GENERATED_PAGES)

  it('pads the position so the sidebar sorts numerically', () => {
    assert.equal(pageName(2, 'banff'), '02.banff.md')
  })

  it('finds the generated pages no region produces, leaving the index and other files', async () => {
    const dir = await pagesDir()
    await writeFile(join(dir, '99.retired-region.md'), renderRegionPage(REGIONS[0]!, []))
    await writeFile(join(dir, 'notes.txt'), 'not a page')
    assert.deepEqual(await findStalePages(dir, keep), ['99.retired-region.md'])
  })

  it('finds nothing stale before the first run', async () => {
    assert.deepEqual(await findStalePages(join(root, 'absent'), keep), [])
  })

  it('refuses a page it did not generate, naming it', async () => {
    const dir = await pagesDir()
    await writeFile(join(dir, '98.guide.md'), '# How to read the index\n')
    await writeFile(join(dir, '99.retired-region.md'), renderRegionPage(REGIONS[0]!, []))
    await assert.rejects(findStalePages(dir, keep), { name: 'UnknownPagesError', dir, pages: ['98.guide.md'] })
    assert.ok((await readdir(dir)).includes('99.retired-region.md'))
  })

  it('reads the names on the catch-all page the run replaces', async () => {
    const dir = await pagesDir()
    await writeFile(join(dir, UNSORTED_PAGE), renderRegionPage(UNSORTED, unplaced))
    assert.deepEqual([...await previouslyUnsorted(dir)], [UNPLACED])
  })

  it('reads no names before the first run', async () => {
    assert.deepEqual(await previouslyUnsorted(join(root, 'absent')), new Set())
  })
})
