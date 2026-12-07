import cityCatalog from '../../data/scenarios/generated/cities.json'
import edges from '../../data/scenarios/generated/adjacency.json'
import { describe, it, expect } from 'vitest'
import { roadsForMap, worldCityPosition, lordSurname, CITY_SCALE } from './shanhe-map-view'

describe('地图常驻道路', () => {
  const cities = { 1: { x: 1, y: 0 }, 2: { x: 3, y: 2 }, 3: { x: 5, y: 4 } }

  it('北海恢复南移位置，北平至北海仍只在两城附近连接', () => {
    const beihai = worldCityPosition(10, 1)
    expect(beihai.y).toBeGreaterThan(worldCityPosition(8, 1).y)
    expect(Math.abs(beihai.y - worldCityPosition(9, 2).y)).toBeLessThan(20)
    const road = roadsForMap({ 2: { x: 9, y: 0 }, 8: { x: 10, y: 1 } }, { 2: [8], 8: [2] })[0]!
    for (const point of [road.control1, road.control2]) {
      expect(point.x).toBeGreaterThanOrEqual(road.start.x)
      expect(point.x).toBeLessThanOrEqual(road.end.x)
      expect(point.y).toBeGreaterThanOrEqual(road.start.y)
      expect(point.y).toBeLessThanOrEqual(road.end.y)
    }
  })

  it('缩小后的城池之间保留空隙，布局不碰地图边缘', () => {
    for (const [i, city] of cityCatalog.entries()) {
      const point = worldCityPosition(city.x, city.y)
      expect(point.x).toBeGreaterThan(80)
      expect(point.x).toBeLessThan(2320)
      for (const other of cityCatalog.slice(i + 1)) {
        const target = worldCityPosition(other.x, other.y)
        const dx = Math.abs(point.x - target.x)
        const dy = Math.abs(point.y - target.y)
        // 含旗帜和名牌的包围盒之间仍留白，避免相邻节点挤在一起。
        expect(
          dx > 80 * CITY_SCALE + 24 || dy > 110 * CITY_SCALE + 18,
          `${city.name} 与 ${other.name} 太近`
        ).toBe(true)
      }
    }
  })

  it('旗字使用君主姓氏，复姓保留完整', () => {
    expect(lordSurname('曹操')).toBe('曹')
    expect(lordSurname('刘备')).toBe('刘')
    expect(lordSurname('公孙瓒')).toBe('公孙')
    expect(lordSurname('司马懿')).toBe('司马')
    expect(lordSurname('夏侯惇')).toBe('夏侯')
    expect(lordSurname('')).toBe('')
  })

  it('正式地图全部邻接曲线互不交叉，也不穿过无关城池', () => {
    const cities = Object.fromEntries(cityCatalog.map((city) => [city.id, city]))
    const adjacency: Record<number, number[]> = {}
    for (const [from, to] of edges as [number, number][]) {
      adjacency[from] ??= []
      adjacency[to] ??= []
      adjacency[from].push(to)
      adjacency[to].push(from)
    }
    const roads = roadsForMap(cities, adjacency)
    expect(roads).toHaveLength(edges.length)
    const sampled = roads.map((road) =>
      Array.from({ length: 101 }, (_, i) => {
        const t = i / 100
        const u = 1 - t
        return {
          x:
            u ** 3 * road.start.x +
            3 * u ** 2 * t * road.control1.x +
            3 * u * t ** 2 * road.control2.x +
            t ** 3 * road.end.x,
          y:
            u ** 3 * road.start.y +
            3 * u ** 2 * t * road.control1.y +
            3 * u * t ** 2 * road.control2.y +
            t ** 3 * road.end.y,
        }
      })
    )
    type Point = { x: number; y: number }
    const cross = (a: Point, b: Point, c: Point) =>
      (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    for (const [i, road] of roads.entries()) {
      // 图标/名牌范围外再留少量余量；共享端点的道路允许在本城汇合。
      for (const city of cityCatalog) {
        if (city.id === road.from || city.id === road.to) continue
        const center = worldCityPosition(city.x, city.y)
        for (const point of sampled[i]!) {
          const inside =
            Math.abs(point.x - center.x) < 50 && point.y > center.y - 75 && point.y < center.y + 65
          expect(inside, `${road.from}–${road.to} 穿过 ${city.name}`).toBe(false)
        }
      }
      for (let j = i + 1; j < roads.length; j++) {
        for (let a = 0; a < 100; a++) {
          const p = sampled[i]![a]!,
            q = sampled[i]![a + 1]!
          for (let b = 0; b < 100; b++) {
            const r = sampled[j]![b]!,
              s = sampled[j]![b + 1]!
            if (
              Math.max(p.x, q.x) < Math.min(r.x, s.x) ||
              Math.max(r.x, s.x) < Math.min(p.x, q.x) ||
              Math.max(p.y, q.y) < Math.min(r.y, s.y) ||
              Math.max(r.y, s.y) < Math.min(p.y, q.y)
            )
              continue
            const intersects =
              cross(p, q, r) * cross(p, q, s) < 0 && cross(r, s, p) * cross(r, s, q) < 0
            expect(
              intersects,
              `${road.from}–${road.to} 与 ${roads[j]!.from}–${roads[j]!.to} 交叉`
            ).toBe(false)
          }
        }
      }
    }
  })

  it('所有有效邻接都显示，双向/重复只画一次，无关城或选中状态不参与道路生成', () => {
    const roads = roadsForMap(cities, { 1: [2, 2], 2: [1, 3], 3: [2, 3, 99] })
    expect(roads.map((road) => [road.from, road.to])).toEqual([
      [1, 2],
      [2, 3],
    ])
    expect(roadsForMap(cities, { 3: [2], 2: [3, 1], 1: [2] })).toEqual(roads)
    expect(roads[0]!.start).toEqual(worldCityPosition(1, 0))
    expect(roads[0]!.end).toEqual(worldCityPosition(3, 2))
  })

  it('路线连接原城池位置并有偏离直线的转弯，重复计算稳定且不改输入', () => {
    const adjacency = { 1: [2], 2: [1, 3], 3: [2] }
    const before = JSON.stringify({ cities, adjacency })
    const roads = roadsForMap(cities, adjacency)
    for (const road of roads) {
      const dx = road.end.x - road.start.x
      const dy = road.end.y - road.start.y
      const deviation =
        dx * (road.control1.y - road.start.y) - dy * (road.control1.x - road.start.x)
      expect(Math.abs(deviation)).toBeGreaterThan(1)
    }
    expect(roadsForMap(cities, adjacency)).toEqual(roads)
    expect(JSON.stringify({ cities, adjacency })).toBe(before)
  })
})
