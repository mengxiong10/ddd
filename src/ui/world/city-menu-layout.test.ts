import { describe, expect, it } from 'vitest'
import { cityMenuLayout, cityPanelLayout } from './city-menu-layout'

describe('经营弹窗定位', () => {
  it('靠近右下角的城池在菜单右侧，短屏保留上下边距', () => {
    const menu = cityMenuLayout({ x: 810, y: 350 }, { width: 844, height: 390 }, true)
    expect(menu.x + menu.width).toBeLessThan(810)
    expect(menu.y).toBe(12)
    expect(menu.y + menu.maxHeight).toBe(378)
  })
  it('窄屏的两列菜单和名册都不超出安全区', () => {
    const viewport = { width: 360, height: 200 }
    expect(cityMenuLayout({ x: 0, y: 0 }, viewport, true)).toEqual({
      x: 12,
      y: 12,
      width: 336,
      maxHeight: 176,
    })
    expect(cityPanelLayout(viewport, true)).toEqual({ width: 336, maxHeight: 176, height: 176 })
  })
})
