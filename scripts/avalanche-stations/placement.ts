/**
 * Which region's weather page lists a station: the region the region map draws
 * around it.
 *
 * The map (public/region-map/regions.geojson, drawn by the trip report index)
 * already turns the taxonomy into shapes, from where the trips are, so a
 * station inside a shape is where readers of that region go. A station in no
 * shape is in no region: most of the list is far from the Rockies, in the
 * northern Coast Mountains, the Yukon or the Gaspésie. Reading the map rather
 * than drawing boundaries here keeps the two from disagreeing, at the cost of
 * the map's staircase edges.
 */
import type { Coordinates } from '../trip-report-index/types.ts'

/** One region's shape: polygons of rings of [lon, lat] points, as in GeoJSON. */
export interface RegionShape {
  readonly regionId: string
  readonly polygons: readonly (readonly (readonly [number, number])[])[][]
}

interface MapFeature {
  readonly properties?: { readonly id?: unknown, readonly kind?: unknown }
  readonly geometry?: { readonly type?: unknown, readonly coordinates?: unknown }
}

/**
 * The filled region shapes of the map's GeoJSON. Its outline and label
 * features are for drawing, and are skipped.
 */
export function regionShapes(geojson: { readonly features?: readonly MapFeature[] }): RegionShape[] {
  return (geojson.features ?? []).flatMap((feature) => {
    const { properties, geometry } = feature
    if (properties?.kind !== 'fill' || typeof properties.id !== 'string') return []
    if (geometry?.type === 'MultiPolygon') {
      return [{ regionId: properties.id, polygons: geometry.coordinates as RegionShape['polygons'] }]
    }
    if (geometry?.type === 'Polygon') {
      return [{ regionId: properties.id, polygons: [geometry.coordinates as RegionShape['polygons'][number]] }]
    }
    return []
  })
}

/** The region whose shape holds `point`, the first in `shapes` when two do; undefined for none. */
export function regionAt(point: Coordinates, shapes: readonly RegionShape[]): string | undefined {
  return shapes.find(shape => shape.polygons.some(polygon => inPolygon(point, polygon)))?.regionId
}

/** Inside the outer ring and outside every hole. */
function inPolygon(point: Coordinates, rings: RegionShape['polygons'][number]): boolean {
  const [outer, ...holes] = rings
  return outer !== undefined && inRing(point, outer) && !holes.some(hole => inRing(point, hole))
}

/** Ray casting: a ray from the point crosses the ring's edges an odd number of times when inside. */
function inRing({ lat, lon }: Coordinates, ring: readonly (readonly [number, number])[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!
    const [xj, yj] = ring[j]!
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
