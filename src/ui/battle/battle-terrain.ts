import type Phaser from 'phaser'
import type { BattleMap, Position, Terrain } from '../../store/selectors'

export const TILE = 72
const FRAME: Record<Terrain, number> = {
  grass: 0,
  plain: 1,
  forest: 2,
  mountain: 3,
  river: 4,
  village: 5,
  camp: 6,
  city: 7,
}

/** 仅决定水岸表现，越界延续水面，避免地图边缘形成假岸。 */
export function riverNeighbors(map: BattleMap, p: Position) {
  const wet = (x: number, y: number) =>
    x < 0 || y < 0 || x >= map.width || y >= map.height || map.tiles[y * map.width + x] === 'river'
  return { n: wet(p.x, p.y - 1), e: wet(p.x + 1, p.y), s: wet(p.x, p.y + 1), w: wet(p.x - 1, p.y) }
}

/** 从独立瓦片组装地形；无整张战场美术，不读/推进对局 RNG。 */
export function createTerrainTexture(scene: Phaser.Scene, map: BattleMap) {
  const key = `battle-ground-${map.id}`
  if (scene.textures.exists(key)) return key
  const source = scene.textures.get('battle-terrain').getSourceImage() as HTMLImageElement
  const texture = scene.textures.createCanvas(key, map.width * TILE, map.height * TILE)!
  const ctx = texture.context
  const cell = source.width / 4
  const stamp = (frame: number, x: number, y: number, flip = false) => {
    ctx.save()
    ctx.translate(x + (flip ? TILE : 0), y)
    if (flip) ctx.scale(-1, 1)
    ctx.drawImage(
      source,
      (frame % 4) * cell,
      Math.floor(frame / 4) * cell,
      cell,
      source.height / 2,
      0,
      0,
      TILE,
      TILE
    )
    ctx.restore()
  }
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const terrain = map.tiles[y * map.width + x]!
      const px = x * TILE,
        py = y * TILE
      const variation = (x * 13 + y * 7 + map.id) % 4
      if (terrain !== 'river') {
        stamp(FRAME[terrain], px, py, terrain !== 'city' && variation > 1)
        continue
      }
      stamp(0, px, py)
      const n = riverNeighbors(map, { x, y })
      const left = n.w ? 0 : 7,
        top = n.n ? 0 : 7
      const right = n.e ? 0 : 7,
        bottom = n.s ? 0 : 7
      const corners = [
        !n.n && !n.w ? 15 : 0,
        !n.n && !n.e ? 15 : 0,
        !n.s && !n.e ? 15 : 0,
        !n.s && !n.w ? 15 : 0,
      ]
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(px + left, py + top, TILE - left - right, TILE - top - bottom, corners)
      ctx.clip()
      stamp(4, px, py)
      ctx.fillStyle = 'rgba(172,193,192,.24)'
      ctx.fillRect(px, py, TILE, TILE)
      ctx.restore()
      ctx.strokeStyle = 'rgba(106,103,77,.6)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      if (!n.n) {
        ctx.moveTo(px + left + 3, py + top)
        ctx.lineTo(px + TILE - right - 3, py + top)
      }
      if (!n.s) {
        ctx.moveTo(px + left + 3, py + TILE - bottom)
        ctx.lineTo(px + TILE - right - 3, py + TILE - bottom)
      }
      if (!n.w) {
        ctx.moveTo(px + left, py + top + 3)
        ctx.lineTo(px + left, py + TILE - bottom - 3)
      }
      if (!n.e) {
        ctx.moveTo(px + TILE - right, py + top + 3)
        ctx.lineTo(px + TILE - right, py + TILE - bottom - 3)
      }
      ctx.stroke()
      // 内凹水岸：两侧接水、对角为陆地时补四分之一岸角，边界与邻格的岸宽相等。
      const wet = (dx: number, dy: number) => {
        const nx = x + dx,
          ny = y + dy
        return (
          nx < 0 ||
          ny < 0 ||
          nx >= map.width ||
          ny >= map.height ||
          map.tiles[ny * map.width + nx] === 'river'
        )
      }
      const cornersToFill = [
        { enabled: n.n && n.w && !wet(-1, -1), x: px, y: py },
        { enabled: n.n && n.e && !wet(1, -1), x: px + TILE, y: py },
        { enabled: n.s && n.e && !wet(1, 1), x: px + TILE, y: py + TILE },
        { enabled: n.s && n.w && !wet(-1, 1), x: px, y: py + TILE },
      ]
      for (const corner of cornersToFill) {
        if (!corner.enabled) continue
        ctx.save()
        ctx.beginPath()
        ctx.rect(px, py, TILE, TILE)
        ctx.clip()
        ctx.beginPath()
        ctx.arc(corner.x, corner.y, 7, 0, Math.PI * 2)
        ctx.clip()
        stamp(0, px, py)
        ctx.restore()
      }
    }
  }
  ctx.strokeStyle = 'rgba(74,68,48,.17)'
  ctx.lineWidth = 0.8
  ctx.beginPath()
  for (let x = 0; x <= map.width; x++) {
    ctx.moveTo(x * TILE, 0)
    ctx.lineTo(x * TILE, map.height * TILE)
  }
  for (let y = 0; y <= map.height; y++) {
    ctx.moveTo(0, y * TILE)
    ctx.lineTo(map.width * TILE, y * TILE)
  }
  ctx.stroke()
  texture.refresh()
  return key
}
