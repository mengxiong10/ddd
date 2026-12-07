import { describe, it, expect } from 'vitest'
import { roadsForMap, worldCityPosition, WORLD_WIDTH, WORLD_HEIGHT } from './shanhe-map-view'

describe('地图常驻道路', () => {
  const cities = { 1: { x: 1, y: 0 }, 2: { x: 3, y: 2 }, 3: { x: 5, y: 4 } }

  it('北平至北海的视觉路线绕渤海西岸，不穿过海湾', () => {
    const road = roadsForMap({ 2: { x: 9, y: 0 }, 8: { x: 10, y: 1 } }, { 2: [8], 8: [2] })[0]!
    const midpoint = {
      x: road.start.x / 8 + (road.control1.x * 3) / 8 + (road.control2.x * 3) / 8 + road.end.x / 8,
      y: road.start.y / 8 + (road.control1.y * 3) / 8 + (road.control2.y * 3) / 8 + road.end.y / 8,
    }
    expect(midpoint.x).toBeLessThan(WORLD_WIDTH * 0.7)
    expect(midpoint.y).toBeGreaterThan(WORLD_HEIGHT * 0.28)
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
