import type Phaser from 'phaser'
import type { BattleMap, Terrain } from '../../core'

export const TILE = 72
const ATLAS_TILE = 128
const NEIGHBORS = {
  N: [0, -1],
  E: [1, 0],
  S: [0, 1],
  W: [-1, 0],
  NE: [1, -1],
  SE: [1, 1],
  SW: [-1, 1],
  NW: [-1, -1],
} as const
const SIDES = [NEIGHBORS.N, NEIGHBORS.E, NEIGHBORS.S, NEIGHBORS.W] as const
type RiverIndex = {
  bits: Record<keyof typeof NEIGHBORS, number>
  frameForMask: readonly number[]
}
type MountainIndex = {
  groups: readonly { count: number; maxNeighbors: number; extent: number; first: number }[]
}

function terrainAt(map: BattleMap, x: number, y: number) {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return undefined
  return map.tiles[y * map.width + x]
}

/** 越界续水，八邻格的等价组合由图集索引收敛。 */
export function riverFrame(map: BattleMap, x: number, y: number, index: RiverIndex) {
  let mask = 0
  for (const direction of Object.keys(NEIGHBORS) as (keyof typeof NEIGHBORS)[]) {
    const [dx, dy] = NEIGHBORS[direction]
    const terrain = terrainAt(map, x + dx, y + dy)
    if (terrain === 'river' || terrain === undefined) mask |= index.bits[direction]
  }
  return index.frameForMask[mask]!
}

function terrainNeighbors(map: BattleMap, x: number, y: number, terrain: Terrain) {
  return SIDES.filter(([dx, dy]) => terrainAt(map, x + dx, y + dy) === terrain).length
}

function variationAt(x: number, y: number, id: number) {
  let value = Math.imul(x + 53, 0x1f123bb5) ^ Math.imul(y + 49 + id, 0x5f356495)
  value = Math.imul(value ^ (value >>> 15), 0x2c1b3c6d)
  return (value ^ (value >>> 12)) >>> 0
}

function paintGround(
  ctx: CanvasRenderingContext2D,
  map: BattleMap,
  plain: HTMLImageElement,
  grass: HTMLImageElement
) {
  const width = map.width * TILE
  const height = map.height * TILE
  const fill = (target: CanvasRenderingContext2D, source: HTMLImageElement) => {
    const pattern = target.createPattern(source, 'repeat')!
    const scale = (TILE * 4) / source.width
    pattern.setTransform(new DOMMatrix().scale(scale))
    target.fillStyle = pattern
    target.fillRect(0, 0, width, height)
  }
  // 地表以纸色承托纹理，保持地形连续，避免重复细纹压过部队。
  ctx.fillStyle = '#eee1c4'
  ctx.fillRect(0, 0, width, height)
  ctx.globalAlpha = 0.48
  fill(ctx, plain)
  ctx.globalAlpha = 1

  if (!map.tiles.includes('grass')) return
  const meadow = document.createElement('canvas')
  meadow.width = width
  meadow.height = height
  const layer = meadow.getContext('2d')!
  fill(layer, grass)
  layer.globalCompositeOperation = 'destination-in'
  layer.filter = `blur(${TILE / 5}px)`
  layer.beginPath()
  for (const [i, terrain] of map.tiles.entries()) {
    if (terrain !== 'grass') continue
    const x = (i % map.width) * TILE
    const y = Math.floor(i / map.width) * TILE
    // 在画布边缘延伸草地，避免在画布边缘褪色。
    const left = x === 0 ? -TILE : x
    const top = y === 0 ? -TILE : y
    const right = x + TILE === width ? width + TILE : x + TILE
    const bottom = y + TILE === height ? height + TILE : y + TILE
    layer.rect(left, top, right - left, bottom - top)
  }
  layer.fill()
  ctx.globalAlpha = 0.6
  ctx.drawImage(meadow, 0, 0)
  ctx.globalAlpha = 1
}

function paintMountainFoot(ctx: CanvasRenderingContext2D, map: BattleMap) {
  ctx.save()
  ctx.filter = `blur(${TILE / 7}px)`
  ctx.fillStyle = 'rgba(100,89,57,.24)'
  ctx.beginPath()
  for (const [i, terrain] of map.tiles.entries()) {
    if (terrain !== 'mountain') continue
    const x = i % map.width
    const y = Math.floor(i / map.width)
    const px = (x + 0.5) * TILE
    const py = (y + 0.57) * TILE
    if (terrainAt(map, x + 1, y) === 'mountain') {
      ctx.roundRect(px - TILE / 4, py - TILE / 4, TILE * 1.5, TILE / 2, TILE / 4)
    }
    if (terrainAt(map, x, y + 1) === 'mountain') {
      ctx.roundRect(px - TILE / 4, py - TILE / 4, TILE / 2, TILE * 1.5, TILE / 4)
    }
  }
  ctx.fill()
  ctx.restore()
}

/** 按地形组装战场纹理，选图只依赖地图和格坐标。 */
export function createTerrainTexture(scene: Phaser.Scene, map: BattleMap) {
  const key = `battle-ground-${map.id}`
  if (scene.textures.exists(key)) return key
  const source = (terrain: Terrain) =>
    scene.textures.get(`battle-${terrain}`).getSourceImage() as HTMLImageElement
  const texture = scene.textures.createCanvas(key, map.width * TILE, map.height * TILE)!
  const ctx = texture.context
  const river = scene.cache.json.get('battle-river-index') as RiverIndex
  const mountain = scene.cache.json.get('battle-mountain-index') as MountainIndex
  const sources = {
    river: source('river'),
    mountain: source('mountain'),
    forest: source('forest'),
    city: source('city'),
    village: source('village'),
    camp: source('camp'),
  }

  paintGround(ctx, map, source('plain'), source('grass'))
  paintMountainFoot(ctx, map)
  const land: {
    terrain: keyof typeof sources
    frame: number
    x: number
    y: number
    size: number
  }[] = []
  const water: { frame: number; x: number; y: number }[] = []
  for (const [i, terrain] of map.tiles.entries()) {
    const x = i % map.width
    const y = Math.floor(i / map.width)
    const px = x * TILE
    const py = y * TILE
    if (terrain === 'plain' || terrain === 'grass') continue
    if (terrain === 'river') {
      water.push({ frame: riverFrame(map, x, y, river), x: px, y: py })
      continue
    }
    if (terrain === 'mountain' || terrain === 'forest') {
      const seed = variationAt(x, y, map.id)
      const count = terrainNeighbors(map, x, y, terrain)
      const group =
        terrain === 'mountain' ? mountain.groups.find((g) => count <= g.maxNeighbors)! : null
      const frame = group
        ? group.first + (seed % group.count)
        : count < 2
          ? seed % 3
          : 1 + (seed % 2)
      const extent = group ? group.extent : (count < 2 ? 30 : 39) + ((seed >>> 12) % 9) - 4
      const size = (TILE * (extent + ((seed >>> 5) % 3) - 1)) / 32
      const offset = (TILE - size) / 2
      land.push({
        terrain,
        frame,
        x: px + offset + (seed % 15) - 7,
        y: py + offset + ((seed >>> 9) % 19) - 9,
        size,
      })
      // 在相连林地的接缝补小树丛，错开树冠，不跨到可行走的空地。
      if (terrain === 'forest') {
        for (const [dx, dy] of [NEIGHBORS.E, NEIGHBORS.S]) {
          if (terrainAt(map, x + dx, y + dy) !== 'forest' || ((seed >>> (dx ? 3 : 7)) & 3) === 0)
            continue
          const width = TILE * (0.56 + ((seed >>> 14) % 22) / 100)
          land.push({
            terrain,
            frame: seed % 3,
            x: px + ((1 + dx) * TILE) / 2 - width / 2,
            y: py + ((1 + dy) * TILE) / 2 - width / 2,
            size: width,
          })
        }
      }
    } else {
      land.push({ terrain, frame: 0, x: px, y: py, size: TILE })
    }
  }

  const stamp = (image: HTMLImageElement, frame: number, x: number, y: number, size: number) => {
    const columns = image.width / ATLAS_TILE
    ctx.drawImage(
      image,
      (frame % columns) * ATLAS_TILE,
      Math.floor(frame / columns) * ATLAS_TILE,
      ATLAS_TILE,
      ATLAS_TILE,
      x,
      y,
      size,
      size
    )
  }
  land.sort((a, b) => a.y + a.size - b.y - b.size)
  for (const { terrain, frame, x, y, size } of land) stamp(sources[terrain], frame, x, y, size)
  // 河岸仍用原八邻接帧。只在合成时降低水面饱和度，避免覆盖岸线。
  ctx.save()
  ctx.filter = 'saturate(68%) sepia(12%)'
  for (const { frame, x, y } of water) stamp(sources.river, frame, x, y, TILE)
  ctx.restore()

  texture.refresh()
  return key
}
