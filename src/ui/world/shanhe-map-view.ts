import type { Adjacency, City, CityId } from '../../store/selectors'
import type { MenuPoint } from './city-menu-layout'

export const WORLD_WIDTH = 2400
export const WORLD_HEIGHT = 1350

/** 古地图的纯展示投影：海岸内收、西南展开、山东略南移，不参与可达性判断。 */
export const worldCityPosition = (x: number, y: number): MenuPoint => ({
  x:
    WORLD_WIDTH *
    (0.08 +
      ((x + 0.5) / 12) * 0.84 -
      Math.min(0.065, Math.max(0, x - 7) * Math.max(0, y - 1) * 0.008) +
      Math.max(0, 3 - x) * Math.max(0, y - 4) * 0.018),
  y: WORLD_HEIGHT * (0.12 + ((y + 0.5) / 9) * 0.78 + (y === 1 ? Math.max(0, x - 8) * 0.05 : 0)),
})

export interface MapRoad {
  readonly from: CityId
  readonly to: CityId
  readonly start: MenuPoint
  readonly control1: MenuPoint
  readonly control2: MenuPoint
  readonly end: MenuPoint
}

/** 全量无向邻接各画一次。控制点只决定道路外观，不消费对局 RNG。 */
export function roadsForMap(
  cities: Readonly<Record<CityId, Pick<City, 'x' | 'y'>>>,
  adjacency: Adjacency
): MapRoad[] {
  const seen = new Set<string>()
  const roads: MapRoad[] = []
  for (const id of Object.keys(adjacency)
    .map(Number)
    .sort((a, b) => a - b)) {
    for (const targetId of adjacency[id] ?? []) {
      const from = Math.min(id, targetId)
      const to = Math.max(id, targetId)
      const key = `${from}:${to}`
      const a = cities[from]
      const b = cities[to]
      if (from === to || !a || !b || seen.has(key)) continue
      seen.add(key)
      const start = worldCityPosition(a.x, a.y)
      const end = worldCityPosition(b.x, b.y)
      const dx = end.x - start.x
      const dy = end.y - start.y
      const distance = Math.hypot(dx, dy) || 1
      const bend = Math.min(90, distance * 0.18) * ((from + to) % 2 ? 1 : -1)
      const nx = (-dy / distance) * bend
      const ny = (dx / distance) * bend
      const sway = (from + to) % 3 === 0 ? -0.55 : 0.8
      // 这张底图的渤海湾需要向西绕岸，不把土路直接画进海中；仍是原来同一条邻接。
      const aroundBohai =
        start.y < WORLD_HEIGHT * 0.23 &&
        start.x > WORLD_WIDTH * 0.7 &&
        end.y > WORLD_HEIGHT * 0.3 &&
        end.x > WORLD_WIDTH * 0.78
      roads.push({
        from,
        to,
        start,
        end,
        control1: aroundBohai
          ? { x: WORLD_WIDTH * 0.57, y: WORLD_HEIGHT * 0.23 }
          : { x: start.x + dx * 0.32 + nx, y: start.y + dy * 0.32 + ny },
        control2: aroundBohai
          ? { x: WORLD_WIDTH * 0.72, y: WORLD_HEIGHT * 0.44 }
          : { x: start.x + dx * 0.68 + nx * sway, y: start.y + dy * 0.68 + ny * sway },
      })
    }
  }
  return roads.sort((a, b) => a.from - b.from || a.to - b.to)
}
