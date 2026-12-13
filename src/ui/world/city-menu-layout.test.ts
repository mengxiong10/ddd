import { describe, expect, it } from 'vitest'
import { cityPanelLayout } from './city-menu-layout'

describe('经营卷宗定位', () => {
  it('不同城池与不同宽度保持水平居中、顶部对齐', () => {
    const viewport = { width: 1440, height: 900 }
    const wide = cityPanelLayout({ x: 120, y: 200 }, viewport, 'wide')
    const compact = cityPanelLayout({ x: 1300, y: 700 }, viewport, 'compact')
    expect(wide.x + wide.width / 2).toBe(720)
    expect(compact.x + compact.width / 2).toBe(720)
    expect(wide.y).toBe(compact.y)
  })

  it('窄屏保留边距并限制高度', () => {
    expect(cityPanelLayout({ x: 0, y: 0 }, { width: 360, height: 200 }, 'wide')).toEqual({
      x: 12,
      y: 12,
      width: 336,
      maxHeight: 176,
    })
  })
})
