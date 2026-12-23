import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { CommittedPage } from '../carried.ts'
import type { BuildResult, RawReport } from '../types.ts'
import { buildObjectives } from '../build.ts'
import { carriedReports, isRefusal } from '../carried.ts'
import { HttpError, RequestFailedError } from '../errors.ts'
import { REGIONS, UNSORTED } from '../regions.ts'
import { renderRegionPage } from '../render.ts'
import { regionsOf } from '../types.ts'

/** The pages a run would commit for `result`, the catch-all page included. */
function pagesOf(result: BuildResult): CommittedPage[] {
  return [
    ...REGIONS.map(region => ({ regionId: region.id, markdown: renderRegionPage(region, result.byRegion.get(region.id) ?? []) })),
    { regionId: undefined, markdown: renderRegionPage(UNSORTED, result.unplaced) }
  ]
}

const spectacular = (title: string, path: string, objectives: string[], sourceRegion?: string): RawReport => ({
  sourceId: 'spectacularmountains',
  title,
  url: `https://sm.test/${path}`,
  objectives,
  ...(sourceRegion ? { sourceRegion } : {})
})

const reports: RawReport[] = [
  spectacular('Mount Kidd', 'kidd/', ['Mount Kidd'], 'canada/kananaskis'),
  spectacular('Black Rock Mountain (+ Devils Head)', 'black-rock/', ['Black Rock Mountain', 'Devils Head'], 'canada/ghost'),
  spectacular('Nameless Knob', 'knob/', ['Nameless Knob']),
  // Another blog files Mount Kidd elsewhere, so its entry credits two regions.
  { sourceId: 'spirko', title: 'Mount Kidd', url: 'https://bs.test/kidd', objectives: ['Mount Kidd'], sourceRegion: 'Banff' }
]

describe('carriedReports', () => {
  const before = buildObjectives(reports)
  const carried = carriedReports(pagesOf(before), 'spectacularmountains')

  it('reads back each of the source’s reports once, with every objective its entries link it from', () => {
    assert.deepEqual(carried.map(report => [report.url, report.title, [...report.objectives].sort()]).sort(), [
      ['https://sm.test/black-rock/', 'Black Rock Mountain (+ Devils Head)', ['Black Rock Mountain', 'Devils Head']],
      ['https://sm.test/kidd/', 'Mount Kidd', ['Mount Kidd']],
      ['https://sm.test/knob/', 'Nameless Knob', ['Nameless Knob']]
    ])
  })

  it('credits each report with the region the pages say its source states, and none from the catch-all page', () => {
    assert.deepEqual(carried.map(report => [report.url, report.carriedRegion]).sort(), [
      ['https://sm.test/black-rock/', 'ghost-front-ranges'],
      ['https://sm.test/kidd/', 'kananaskis-canmore'],
      ['https://sm.test/knob/', undefined]
    ])
  })

  it('places every objective where the scrape it replaces did', () => {
    const others = reports.filter(report => report.sourceId !== 'spectacularmountains')
    const after = buildObjectives([...others, ...carried])
    const placements = (result: BuildResult) => result.objectives.map(objective => [objective.name, regionsOf(objective).sort()]).sort()
    assert.deepEqual(placements(after), placements(before))
  })

  it('reads both objectives of a name split into two mountains, on their two pages', () => {
    const yoho = [
      '- **South Peak** — [Explor8ion](https://e.test/duchesnay/ "Duchesnay, Mount (+ South Peak)")',
      '  - **Yoho National Park**: Explor8ion'
    ].join('\n')
    const crowsnest = [
      '- **South Peak** — [Spectacular Mountains](https://sm.test/south-peak/)',
      '  - **Crowsnest Pass and the Castle**: Spectacular Mountains'
    ].join('\n')
    const pages = [{ regionId: 'yoho', markdown: yoho }, { regionId: 'crowsnest-castle', markdown: crowsnest }]
    assert.deepEqual(carriedReports(pages, 'spectacularmountains').map(report => [report.url, report.carriedRegion]),
      [['https://sm.test/south-peak/', 'crowsnest-castle']])
  })

  it('credits no region a blog is only inferred from, rather than stated by', () => {
    const page = [
      '- **Astral Peak** — [Spectacular Mountains](https://sm.test/astral/)',
      '  - **The Ghost and the Front Ranges**: inferred from 3 of the 3 placed Spectacular Mountains reports it links to'
    ].join('\n')
    assert.equal(carriedReports([{ regionId: 'ghost-front-ranges', markdown: page }], 'spectacularmountains')[0]!.carriedRegion, undefined)
  })

  it('reads a destination in angle brackets, and undoes the escaping of names and titles', () => {
    const page = [
      '- **Peak \\{North\\}** — [Spectacular Mountains](<https://sm.test/a(b)/> "Peak \\\\ North")',
      '  - **Banff National Park**: Spectacular Mountains'
    ].join('\n')
    assert.deepEqual(carriedReports([{ regionId: 'banff', markdown: page }], 'spectacularmountains'), [{
      sourceId: 'spectacularmountains',
      title: 'Peak \\ North',
      url: 'https://sm.test/a(b)/',
      objectives: ['Peak {North}'],
      carriedRegion: 'banff'
    }])
  })
})

describe('isRefusal', () => {
  it('is a 403 or a 429, and no other failure', () => {
    assert.equal(isRefusal(new HttpError(403, 'Forbidden', 'https://x.test')), true)
    assert.equal(isRefusal(new HttpError(429, 'Too Many Requests', 'https://x.test')), true)
    assert.equal(isRefusal(new HttpError(404, 'Not Found', 'https://x.test')), false)
    assert.equal(isRefusal(new HttpError(503, 'Service Unavailable', 'https://x.test')), false)
    assert.equal(isRefusal(new RequestFailedError('https://x.test', new Error('reset'))), false)
  })
})
