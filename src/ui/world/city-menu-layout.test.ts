import { describe, expect, it } from 'vitest'
import { cityMenuLayout, cityPanelLayout } from './city-menu-layout'

describe('城池旁两级菜单', () => {
  it('可用空间决定左右展开，并使整组菜单保持在视口内', () => {
    for (const viewport of [
      { width: 1440, height: 796 },
      { width: 844, height: 292 },
      { width: 568, height: 222 },
    ]) {
      for (const anchor of [
        { x: 0, y: 0 },
        { x: viewport.width, y: 0 },
        { x: 0, y: viewport.height },
        { x: viewport.width, y: viewport.height },
        { x: viewport.width / 2, y: viewport.height / 2 },
      ]) {
        const menu = cityMenuLayout(anchor, viewport)
        for (const x of [menu.x, menu.submenuX]) {
          expect(x).toBeGreaterThanOrEqual(12)
          expect(x + menu.width).toBeLessThanOrEqual(viewport.width - 12)
        }
        expect(menu.y).toBeGreaterThanOrEqual(12)
        expect(menu.y + menu.maxHeight).toBeLessThanOrEqual(viewport.height - 12)
      }
    }
    expect(cityMenuLayout({ x: 100, y: 100 }, { width: 844, height: 292 }).direction).toBe('right')
    expect(cityMenuLayout({ x: 800, y: 100 }, { width: 844, height: 292 }).direction).toBe('left')
  })

  it('选将与数值浮层靠近来源城，空间不足时钳制而非溢出', () => {
    const viewport = { width: 568, height: 222 }
    for (const anchor of [
      { x: -10, y: 0 },
      { x: 500, y: 300 },
    ]) {
      const panel = cityPanelLayout(anchor, viewport)
      expect(panel.x).toBeGreaterThanOrEqual(12)
      expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width - 12)
      expect(panel.y + panel.maxHeight).toBeLessThanOrEqual(viewport.height - 12)
    }
  })

  it('宽卷宗优先靠城左右放置，窄横屏也留出安全边距', () => {
    expect(cityPanelLayout({ x: 100, y: 200 }, { width: 1440, height: 900 }, 'wide').x).toBe(124)
    const left = cityPanelLayout({ x: 1300, y: 200 }, { width: 1440, height: 900 }, 'wide')
    expect(left.x + left.width).toBe(1276)
    for (const viewport of [
      { width: 844, height: 390 },
      { width: 568, height: 320 },
    ]) {
      for (const anchor of [
        { x: 0, y: 0 },
        { x: viewport.width, y: viewport.height },
      ]) {
        const panel = cityPanelLayout(anchor, viewport, 'wide')
        expect(panel.width).toBeLessThanOrEqual(820)
        expect(panel.x).toBeGreaterThanOrEqual(12)
        expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width - 12)
        expect(panel.y + panel.maxHeight).toBeLessThanOrEqual(viewport.height - 12)
      }
    }
  })
})
