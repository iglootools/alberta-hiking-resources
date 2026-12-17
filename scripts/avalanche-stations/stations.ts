/**
 * The weather stations Avalanche Canada lists, read from its station list page.
 *
 * The page is a Next.js page generated at build time, so the list arrives whole
 * in its `__NEXT_DATA__` script rather than from an API: one request reads
 * every station, grouped by the network that runs it. Each station's own page
 * (/weather/stations/<id>) carries the same record and nothing more, so it is
 * linked to but not read.
 */
import type { Coordinates } from '../trip-report-index/types.ts'

export const STATION_LIST_URL = 'https://avalanche.ca/weather/stations'

/**
 * Fewer than this means the page changed shape and the parser read part of
 * it, not that a hundred stations closed: it lists about 160.
 */
export const MINIMUM_STATIONS = 100

export interface Station extends Coordinates {
  readonly id: number
  readonly name: string
  /** Metres; absent when the list gives none, which it marks with a negative number. */
  readonly elevation?: number
  /** The network that runs it, as the list heads it: Parks Canada, Kananaskis Country… */
  readonly operator: string
}

/** The station list no longer has the shape the parser was written against. */
export class StationListChangedError extends Error {
  readonly url: string
  readonly detail: string

  constructor(url: string, detail: string) {
    super('station-list-changed')
    this.name = 'StationListChangedError'
    this.url = url
    this.detail = detail
  }
}

const NEXT_DATA = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/

/** Every station on the list page `html`, in the page's order. */
export function parseStationList(html: string, url = STATION_LIST_URL): Station[] {
  const changed = (detail: string) => new StationListChangedError(url, detail)
  const script = NEXT_DATA.exec(html)?.[1]
  if (script === undefined) throw changed('no __NEXT_DATA__ script')
  let data: unknown
  try {
    data = JSON.parse(script)
  } catch {
    throw changed('__NEXT_DATA__ is not JSON')
  }
  const sections = (data as { props?: { pageProps?: { sections?: unknown } } }).props?.pageProps?.sections
  if (!Array.isArray(sections)) throw changed('no props.pageProps.sections list')

  const stations = sections.flatMap((section: unknown) => {
    if (!Array.isArray(section) || typeof section[0] !== 'string' || !Array.isArray(section[1])) {
      throw changed('a section is not a [network, stations] pair')
    }
    return (section[1] as unknown[]).map(record => toStation(record, section[0] as string, changed))
  })
  if (stations.length < MINIMUM_STATIONS) {
    throw changed(`${stations.length} stations, expected at least ${MINIMUM_STATIONS}`)
  }
  return stations
}

function toStation(record: unknown, operator: string, changed: (detail: string) => Error): Station {
  const { stationId, name, latitude, longitude, elevation } = (record ?? {}) as Record<string, unknown>
  if (typeof stationId !== 'number' || typeof name !== 'string'
    || typeof latitude !== 'number' || typeof longitude !== 'number') {
    throw changed(`a station lacks its id, name or coordinates: ${JSON.stringify(record)}`)
  }
  return {
    id: stationId,
    name: name.trim(),
    lat: latitude,
    lon: longitude,
    operator,
    ...(typeof elevation === 'number' && elevation > 0 ? { elevation } : {})
  }
}

/** The station on Avalanche Canada's map, among the stations, forecasts and reports around it. */
export function mapUrl(station: Coordinates): string {
  return `https://avalanche.ca/map?lat=${station.lat}&lng=${station.lon}`
}

/** The station's own page, which tables its measurements hour by hour. */
export function measurementsUrl(station: { readonly id: number }): string {
  return `https://avalanche.ca/weather/stations/${station.id}`
}
