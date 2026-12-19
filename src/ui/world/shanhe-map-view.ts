import type { Adjacency, City, CityId } from '../../core'
import type { MenuPoint } from './city-menu-layout'

export const WORLD_WIDTH = 2400
export const WORLD_HEIGHT = 1350
export const CITY_SCALE = 0.84

/** 古地图的纯展示投影；西凉右移给左上题字留白，不参与可达性判断。 */
export const worldCityPosition = (x: number, y: number): MenuPoint => ({
  x:
    WORLD_WIDTH *
    (0.045 +
      ((x + 0.5) / 12) * 0.84 -
      Math.min(0.055, Math.max(0, x - 7) * Math.max(0, y - 1) * 0.006) +
      Math.max(0, 3 - x) * Math.max(0, y - 4) * 0.018 +
      (x === 1 && y === 0 ? 0.055 : 0)),
  y: WORLD_HEIGHT * (0.105 + ((y + 0.5) / 9) * 0.82 + (y === 1 ? Math.max(0, x - 8) * 0.05 : 0)),
})

/** 旗面显示姓氏；覆盖剧本中的复姓，也适用于重选君主后的武将。 */
export function lordSurname(name: string): string {
  const compound = ['公孙', '司马', '夏侯', '诸葛', '皇甫', '淳于', '太史', '士孙', '令狐', '钟离']
  return compound.find((surname) => name.startsWith(surname)) ?? Array.from(name)[0] ?? ''
}

interface MapRoad {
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
      // 长安—汉中从河内南侧留出名牌空间；其余保持轻弯，避免跨越相邻道路。
      const bend =
        from === 11 && to === 15 ? -70 : Math.min(18, distance * 0.06) * ((from + to) % 2 ? 1 : -1)
      const nx = (-dy / distance) * bend
      const ny = (dx / distance) * bend
      const sway = (from + to) % 3 === 0 ? -0.55 : 0.8
      roads.push({
        from,
        to,
        start,
        end,
        control1: { x: start.x + dx * 0.32 + nx, y: start.y + dy * 0.32 + ny },
        control2: { x: start.x + dx * 0.68 + nx * sway, y: start.y + dy * 0.68 + ny * sway },
      })
    }
  }
  return roads.sort((a, b) => a.from - b.from || a.to - b.to)
}
