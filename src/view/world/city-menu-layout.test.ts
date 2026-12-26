import { describe, expect, it } from 'vitest'
import { cityMenuLayout, cityPanelLayout } from './city-menu-layout'

describe('经营弹窗定位', () => {
  it('靠近右下角的城池在菜单右侧，短屏保留上下边距', () => {
    const menu = cityMenuLayout({ x: 810, y: 350 }, { width: 844, height: 390 }, true)
    expect(menu.x + menu.width).toBeLessThan(810)
    expect(menu.y + menu.height).toBe(378)
  })
  it('敌方城池的信息框按实际高度贴近城池并避开屏幕边缘', () => {
    const menu = cityMenuLayout({ x: 500, y: 350 }, { width: 885, height: 406 }, false)
    expect(menu.y).toBe(262)
    expect(menu.y + menu.height).toBe(394)
  })
  it('窄屏的两列菜单和名册都不超出安全区', () => {
    const viewport = { width: 360, height: 200 }
    expect(cityMenuLayout({ x: 0, y: 0 }, viewport, true)).toEqual({
      x: 12,
      y: 12,
      width: 336,
      maxHeight: 176,
      height: 176,
      row: 22.4,
    })
    expect(cityPanelLayout(viewport, true)).toEqual({ width: 336, maxHeight: 176, height: 176 })
  })
})
