import {
  Assets,
  BlurFilter,
  ColorMatrixFilter,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Texture,
  TilingSprite,
  type Renderer,
} from 'pixi.js'
import { BATTLE_ART, SHANHE_ART } from '../../ui/assets/registry'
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

export function preloadBattleArt() {
  void Assets.backgroundLoad([
    ...Object.values(BATTLE_ART.terrain),
    BATTLE_ART.riverIndex,
    BATTLE_ART.mountainIndex,
    SHANHE_ART.menuCloud,
    BATTLE_ART.attackIntro,
  ]).catch(() => {
    // 实际入场时重新加载，交给战场的重试界面处理。
  })
}

function groundLayer(texture: Texture, width: number, height: number, alpha: number) {
  const layer = new TilingSprite({ texture, width, height })
  layer.tileScale.set((TILE * 4) / texture.width)
  layer.alpha = alpha
  return layer
}

/** 按地形组装战场纹理，选图只依赖地图和格坐标。 */
export async function createTerrainTexture(
  renderer: Renderer,
  map: BattleMap,
  cancelled: () => boolean
) {
  const [entries, river, mountain] = await Promise.all([
    Promise.all(
      Object.entries(BATTLE_ART.terrain).map(
        async ([key, url]) => [key, await Assets.load<Texture>(url)] as const
      )
    ),
    Assets.load<RiverIndex>(BATTLE_ART.riverIndex),
    Assets.load<MountainIndex>(BATTLE_ART.mountainIndex),
  ])
  if (cancelled()) return
  const sources = Object.fromEntries(entries) as Record<Terrain, Texture>
  const width = map.width * TILE
  const height = map.height * TILE
  const frame = new Rectangle(0, 0, width, height)
  const ground = new Container()
  const temporary: Texture[] = []
  const grass = new Graphics()
  const feet = new Graphics()
  ground.addChild(new Graphics().rect(0, 0, width, height).fill(0xeee1c4))
  ground.addChild(groundLayer(sources.plain, width, height, 0.48))
  const land: {
    terrain: Terrain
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
    if (terrain === 'plain') continue
    if (terrain === 'grass') {
      // 边缘向外延伸一格，避免模糊后在地图边界褪色。
      const left = x === 0 ? -TILE : px
      const top = y === 0 ? -TILE : py
      const right = px + TILE === width ? width + TILE : px + TILE
      const bottom = py + TILE === height ? height + TILE : py + TILE
      grass.rect(left, top, right - left, bottom - top)
      continue
    }
    if (terrain === 'mountain') {
      const left = px + TILE / 4
      const top = py + TILE * 0.32
      if (terrainAt(map, x + 1, y) === 'mountain')
        feet.roundRect(left, top, TILE * 1.5, TILE / 2, TILE / 4)
      if (terrainAt(map, x, y + 1) === 'mountain')
        feet.roundRect(left, top, TILE / 2, TILE * 1.5, TILE / 4)
    }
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

  const frames = new Map<string, Texture>()
  const stamp = (
    layer: Container,
    terrain: Terrain,
    index: number,
    x: number,
    y: number,
    size: number
  ) => {
    const key = terrain + index
    let texture = frames.get(key)
    if (!texture) {
      const atlas = sources[terrain]
      const columns = atlas.width / ATLAS_TILE
      texture = new Texture({
        source: atlas.source,
        frame: new Rectangle(
          (index % columns) * ATLAS_TILE,
          Math.floor(index / columns) * ATLAS_TILE,
          ATLAS_TILE,
          ATLAS_TILE
        ),
      })
      frames.set(key, texture)
    }
    const sprite = layer.addChild(new Sprite(texture))
    sprite.position.set(x, y)
    sprite.width = sprite.height = size
  }

  // 只对低分辨率遮罩做模糊，整张地图只合成一次。
  const blur = new BlurFilter({ strength: TILE / 5, quality: 2, resolution: 0.25 })
  const tint = new ColorMatrixFilter()
  try {
    if (map.tiles.includes('grass')) {
      grass.fill(0xffffff)
      grass.filters = [blur]
      const texture = renderer.generateTexture({ target: grass, frame, resolution: 0.25 })
      temporary.push(texture)
      const mask = ground.addChild(new Sprite(texture))
      const meadow = ground.addChild(groundLayer(sources.grass, width, height, 0.6))
      meadow.setMask({ mask, channel: 'alpha' })
    }
    if (map.tiles.includes('mountain')) {
      feet.fill({ color: 0x645939, alpha: 0.24 })
      blur.strength = TILE / 7
      feet.filters = [blur]
      const texture = renderer.generateTexture({ target: feet, frame, resolution: 0.25 })
      temporary.push(texture)
      ground.addChild(new Sprite(texture))
    }
    land.sort((a, b) => a.y + a.size - b.y - b.size)
    for (const tile of land) stamp(ground, tile.terrain, tile.frame, tile.x, tile.y, tile.size)
    if (water.length) {
      const rivers = ground.addChild(new Container())
      for (const tile of water) stamp(rivers, 'river', tile.frame, tile.x, tile.y, TILE)
      // 对应原地形的 saturate(68%) sepia(12%)，保留河岸透明度。
      tint.matrix = [
        0.7015, 0.3012, 0.0394, 0, 0, 0.0983, 0.8888, 0.0373, 0, 0, 0.0898, 0.2706, 0.632, 0, 0, 0,
        0, 0, 1, 0,
      ]
      rivers.filters = [tint]
    }
    return renderer.generateTexture({ target: ground, frame, resolution: 1 })
  } finally {
    ground.destroy({ children: true })
    grass.destroy()
    feet.destroy()
    blur.destroy()
    tint.destroy()
    for (const texture of temporary) texture.destroy(true)
    for (const texture of frames.values()) texture.destroy(false)
  }
}
