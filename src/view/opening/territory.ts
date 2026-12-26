import { Container, Graphics, GraphicsContext, GraphicsPath } from 'pixi.js'
import type { ScenarioId } from '../../data/scenarios'
import paths from './territory.json'

const land = new GraphicsPath(paths.land)
const rivers = new GraphicsPath(
  'M53 111Q95 131 134 112T205 129Q224 145 236 101T307 104L350 137 405 145M52 176Q99 184 134 213T210 231Q252 194 298 218T401 187M277 302Q308 285 296 257T350 239'
)
const ink = { color: 0x796149, width: 1.15, join: 'round' as const }
function regions(id: ScenarioId) {
  const map = paths[id]
  const context = new GraphicsContext().path(land).fill(0xf3e2c5)
  for (const [color, outline] of map.regions) {
    context
      .path(new GraphicsPath(outline!))
      .fill('#' + color)
      .stroke({ ...ink, width: 1.6, alpha: 0.8 })
  }
  return context
    .path(rivers)
    .stroke({ color: 0xbda587, width: 0.85, alpha: 0.55 })
    .path(land)
    .stroke(ink)
}

const maps = new Map<ScenarioId, GraphicsContext>()
export function territory(
  parent: Container,
  id: ScenarioId,
  x: number,
  y: number,
  width: number,
  height: number
) {
  let context = maps.get(id)
  if (!context) {
    context = regions(id)
    maps.set(id, context)
  }
  const map = new Graphics(context)
  const scale = Math.min(width / 512, height / 341)
  map.scale.set(scale)
  map.position.set(x + (width - 512 * scale) / 2, y + (height - 341 * scale) / 2)
  parent.addChild(map)
}
