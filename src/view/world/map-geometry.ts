import type { ReadonlyGameState } from '../../core'
import {
  CITY_SCALE,
  roadsForMap,
  worldCityPosition as position,
} from '../../ui/world/shanhe-map-view'
export type Point = { x: number; y: number }
type Road = ReturnType<typeof roadsForMap>[number]
export const curve = (r: Road, t: number): Point => {
  const u = 1 - t
  return {
    x:
      u ** 3 * r.start.x +
      3 * u * u * t * r.control1.x +
      3 * u * t * t * r.control2.x +
      t ** 3 * r.end.x,
    y:
      u ** 3 * r.start.y +
      3 * u * u * t * r.control1.y +
      3 * u * t * t * r.control2.y +
      t ** 3 * r.end.y,
  }
}
export function cityAt(
  cities: ReadonlyGameState['cities'],
  click: Point,
  world: Point,
  zoom: number
) {
  const candidates = Object.values(cities)
    .map((city) => {
      const p = position(city.x, city.y),
        dx = click.x - (world.x + p.x * zoom),
        dy = click.y - (world.y + p.y * zoom),
        s = zoom * CITY_SCALE
      const body =
        Math.abs(dx) <= Math.max(42 * s, 22) &&
        dy >= -Math.max(30 * s, 22) &&
        dy <= Math.max(58 * s, 22)
      const banner =
        city.lordId !== null && dx >= -3 * s && dx <= 34 * s && dy >= -52 * s && dy <= -30 * s
      return { city, p, distance: Math.hypot(dx, dy), hit: body || banner }
    })
    .filter((c) => c.hit)
    .sort((a, b) => a.distance - b.distance || a.city.id - b.city.id)
  return candidates[0]
}
export function sampleRoads(state: ReadonlyGameState) {
  return roadsForMap(state.cities, state.adjacency).map((road) => {
    // Match the original seven-world-pixel dotted line spacing, independent of road length.
    const samples = Array.from({ length: 151 }, (_, i) => curve(road, i / 150))
    const lengths = [0]
    for (let i = 1; i < samples.length; i++)
      lengths.push(
        lengths[i - 1]! +
          Math.hypot(samples[i]!.x - samples[i - 1]!.x, samples[i]!.y - samples[i - 1]!.y)
      )
    const length = lengths[lengths.length - 1]!,
      count = Math.max(1, Math.floor(length / 7)),
      points: Point[] = []
    let sample = 1
    for (let i = 0; i <= count; i++) {
      const distance = (length * i) / count
      while (sample < lengths.length - 1 && lengths[sample]! < distance) sample++
      const a = samples[sample - 1]!,
        b = samples[sample]!,
        t = (distance - lengths[sample - 1]!) / (lengths[sample]! - lengths[sample - 1]! || 1)
      points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    }
    return { road, points }
  })
}
