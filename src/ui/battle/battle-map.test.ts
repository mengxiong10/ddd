import { describe, expect, it } from 'vitest'
import { clampBattleView, panBattleView, zoomBattleView } from './battle-map-view'

describe('battle map viewport', () => {
  it('clamps every edge so the map cannot be dragged out of the viewport', () => {
    expect(clampBattleView({ scale: 2, tx: 20, ty: -80 })).toEqual({
      scale: 2,
      tx: 0,
      ty: -32,
    })
  })

  it('uses the rendered square size when converting pointer movement', () => {
    expect(panBattleView({ scale: 2, tx: -16, ty: -16 }, 80, -80, 800, 400)).toEqual({
      scale: 2,
      tx: -9.6,
      ty: -22.4,
    })
  })

  it('keeps the map centre fixed while zooming and clamps the result', () => {
    expect(zoomBattleView({ scale: 1, tx: 0, ty: 0 }, 2)).toEqual({
      scale: 2,
      tx: -16,
      ty: -16,
    })
  })
})
