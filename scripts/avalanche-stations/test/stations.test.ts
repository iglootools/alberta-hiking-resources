import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { REGIONS } from '../../trip-report-index/regions.ts'
import { stubFetcher, tempDir } from '../../trip-report-index/test/support.ts'
import { regionAt, regionShapes } from '../placement.ts'
import { BEGIN_MARKER, END_MARKER, renderBlock, spliceBlock } from '../render.ts'
import { runStations } from '../run.ts'
import type { Station } from '../stations.ts'
import { MINIMUM_STATIONS, STATION_LIST_URL, mapUrl, measurementsUrl, parseStationList } from '../stations.ts'

/** A station list page holding `sections`, in the shape avalanche.ca serves it. */
function listPage(sections: unknown): string {
  const data = { props: { pageProps: { sections }, __N_SSG: true }, page: '/weather/stations' }
  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`
}

function record(stationId: number, name: string, latitude: number, longitude: number, elevation = 2000) {
  return { stationId, name, latitude, longitude, elevation, timezone: 'America/Edmonton', externalId: 'X', source: 'S' }
}

/** Enough filler stations, far away in Quebec, to pass the minimum. */
const filler = Array.from({ length: MINIMUM_STATIONS }, (_, index) => record(1000 + index, `Filler ${index}`, 49, -66))

const highwood = record(5, 'Highwood Pass', 50.598618, -114.98721, 2250)

describe('parseStationList', () => {
  it('reads every station, with the network that runs it', () => {
    const stations = parseStationList(listPage([['Kananaskis Country', [highwood]], ['Avalanche Quebec', filler]]))
    assert.equal(stations.length, MINIMUM_STATIONS + 1)
    assert.deepEqual(stations[0], {
      id: 5, name: 'Highwood Pass', lat: 50.598618, lon: -114.98721, elevation: 2250, operator: 'Kananaskis Country'
    })
  })

  it('leaves out an elevation the list marks unknown with a negative number', () => {
    const [station] = parseStationList(listPage([['BC', [record(67, 'Dease Lake Raws', 58.4, -130, -1), ...filler]]]))
    assert.equal(station?.elevation, undefined)
  })

  it('fails, naming what changed, when the data script is gone', () => {
    assert.throws(() => parseStationList('<html></html>'), { name: 'StationListChangedError', detail: 'no __NEXT_DATA__ script' })
  })

  it('fails when a station lacks its coordinates', () => {
    const broken = { stationId: 1, name: 'No Coordinates' }
    assert.throws(() => parseStationList(listPage([['S', [broken, ...filler]]])), { name: 'StationListChangedError' })
  })

  it('fails when it reads fewer stations than the minimum, rather than listing part of them', () => {
    assert.throws(() => parseStationList(listPage([['S', [highwood]]])), { name: 'StationListChangedError' })
  })
})

describe('mapUrl', () => {
  it('opens Avalanche Canada\'s map at the station', () => {
    assert.equal(mapUrl({ lat: 51.174593, lon: -115.862713 }), 'https://avalanche.ca/map?lat=51.174593&lng=-115.862713')
  })
})

describe('measurementsUrl', () => {
  it('opens the station\'s own page', () => {
    assert.equal(measurementsUrl({ id: 5 }), 'https://avalanche.ca/weather/stations/5')
  })
})

/** A square region of 1° a side, its south-west corner at (`lat`, `lon`), as the map's GeoJSON draws one. */
function square(id: string, lat: number, lon: number, hole = false) {
  const ring = (inset: number) => [
    [lon + inset, lat + inset], [lon + 1 - inset, lat + inset], [lon + 1 - inset, lat + 1 - inset], [lon + inset, lat + 1 - inset], [lon + inset, lat + inset]
  ]
  return {
    type: 'Feature',
    properties: { id, kind: 'fill' },
    geometry: { type: 'MultiPolygon', coordinates: [hole ? [ring(0), ring(0.4)] : [ring(0)]] }
  }
}

describe('regionAt', () => {
  const shapes = regionShapes({
    features: [
      square('kananaskis-canmore', 50, -116),
      square('banff', 51, -117, true),
      { type: 'Feature', properties: { id: 'banff', kind: 'outline' }, geometry: { type: 'MultiLineString', coordinates: [] } }
    ]
  })

  it('places a point in the region drawn around it', () => {
    assert.equal(regionAt({ lat: 50.6, lon: -115.5 }, shapes), 'kananaskis-canmore')
  })

  it('places no point outside every region, or in a hole', () => {
    assert.equal(regionAt({ lat: 49, lon: -66 }, shapes), undefined)
    assert.equal(regionAt({ lat: 51.5, lon: -116.5 }, shapes), undefined)
  })

  it('reads only the filled shapes', () => {
    assert.deepEqual(shapes.map(shape => shape.regionId), ['kananaskis-canmore', 'banff'])
  })
})

describe('spliceBlock', () => {
  const station: Station = { id: 5, name: 'Highwood Pass', lat: 50.6, lon: -115, elevation: 2250, operator: 'Kananaskis Country' }
  const block = renderBlock([station])
  const page = '---\ntitle: Kananaskis\n---\n\nHand-written.\n'

  it('appends the block to a page that has none', () => {
    assert.equal(spliceBlock(page, block, 'p'), `${page}\n${block}\n`)
  })

  it('replaces the block in place, keeping what follows it', () => {
    const withBlock = `${page}\n${BEGIN_MARKER}\nold\n${END_MARKER}\n\nAfter.\n`
    assert.equal(spliceBlock(withBlock, block, 'p'), `${page}\n${block}\n\nAfter.\n`)
  })

  it('is unchanged by a second run', () => {
    const once = spliceBlock(page, block, 'p')
    assert.equal(spliceBlock(once, block, 'p'), once)
  })

  it('removes the block when the region has no station left', () => {
    assert.equal(spliceBlock(spliceBlock(page, block, 'p'), undefined, 'p'), page)
  })

  it('refuses a page with one marker and not the other', () => {
    assert.throws(() => spliceBlock(`${page}${BEGIN_MARKER}\n`, block, 'p'), { name: 'BrokenBlockError', page: 'p' })
  })
})

describe('renderBlock', () => {
  it('lists the stations by name, quoting names YAML would misread', () => {
    const at = (name: string): Station => ({ id: 1, name, lat: 50, lon: -115, operator: 'BC' })
    const block = renderBlock([at('Lee\'s Hill'), at('Fidelity')])
    assert.ok(block.indexOf('"Fidelity"') < block.indexOf('"Lee\'s Hill"'))
    assert.match(block, /map: https:\/\/avalanche\.ca\/map\?lat=50&lng=-115/)
    assert.match(block, /measurements: https:\/\/avalanche\.ca\/weather\/stations\/1\n/)
  })
})

describe('runStations', async () => {
  const dir = await tempDir()
  after(() => rm(dir, { recursive: true, force: true }))
  const weatherDir = join(dir, 'weather')
  await mkdir(weatherDir)
  for (const [index, region] of REGIONS.entries()) {
    await writeFile(join(weatherDir, `${index + 2}.${region.id}.md`), `# ${region.title}\n`)
  }
  const regionMapPath = join(dir, 'regions.geojson')
  await writeFile(regionMapPath, JSON.stringify({ type: 'FeatureCollection', features: [square('kananaskis-canmore', 50, -115.5)] }))
  const paths = { weatherDir, regionMapPath, cacheDir: join(dir, 'cache') }
  const fetchText = stubFetcher(url => url === STATION_LIST_URL ? listPage([['Kananaskis Country', [highwood]], ['Q', filler]]) : 404)

  it('changes nothing in a dry run, and reports what it would', async () => {
    const run = await runStations(paths, fetchText, true)
    assert.deepEqual(run.changes.map(change => [change.regionId, change.stationCount]), [['kananaskis-canmore', 1]])
    assert.equal(run.unplaced.length, MINIMUM_STATIONS)
    assert.doesNotMatch(await readFile(join(weatherDir, '2.kananaskis-canmore.md'), 'utf8'), /Highwood/)
  })

  it('writes the block into the region\'s page, and then has nothing left to change', async () => {
    await runStations(paths, fetchText, false)
    assert.match(await readFile(join(weatherDir, '2.kananaskis-canmore.md'), 'utf8'), /name: "Highwood Pass"/)
    assert.deepEqual((await runStations(paths, fetchText, false)).changes, [])
  })
})
