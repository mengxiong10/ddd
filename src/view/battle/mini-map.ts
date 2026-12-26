import { Container, Graphics, Ticker } from 'pixi.js'
import type { BattleState, BattleMap } from '../../core'
import { TILE } from './terrain'
import { FACTION_PLAYER, FACTION_ENEMY } from '../faction-colors'
const terrainColors = {
  plain: 0xe3d9aa,
  grass: 0xb7bb86,
  forest: 0x829871,
  mountain: 0xaaa387,
  river: 0x85a9ad,
  village: 0xd0bb94,
  camp: 0xb89d74,
  city: 0x665f48,
}
export const miniSizeFor = (panelHeight: number) => Math.min(204, Math.max(110, panelHeight * 0.42))
export const MINI_PLAYER = FACTION_PLAYER
export const MINI_ENEMY = FACTION_ENEMY
export function addMini(
  parent: Container,
  panelHeight: number,
  map: BattleMap,
  battle: BattleState,
  world: Container,
  zoom: number,
  width: number,
  mapHeight: number
) {
  const miniSize = miniSizeFor(panelHeight),
    sx = miniSize / map.width,
    sy = miniSize / map.height
  const mini = new Container()
  mini.position.set(28, 82)
  parent.addChild(mini)
  const miniArt = new Graphics().rect(-3, -3, miniSize + 6, miniSize + 6).fill(0x5b5541)
  map.tiles.forEach((terrain, i) =>
    miniArt
      .rect((i % map.width) * sx, Math.floor(i / map.width) * sy, sx + 0.2, sy + 0.2)
      .fill(terrainColors[terrain])
  )
  const markers: { graphic: Graphics; phase: number }[] = []
  for (const u of Object.values(battle.units)) {
    if (u.status === 'dead') continue
    const commander =
      u.officerId === battle.attackerCommanderId || u.officerId === battle.defenderCommanderId
    const marker = mini.addChild(
      new Graphics()
        .circle(0, 0, commander ? 3.8 : 2.65)
        .fill(u.side === 'player' ? MINI_PLAYER : MINI_ENEMY)
        .stroke({ color: 0xf9efd5, width: 1 })
    )
    marker.position.set((u.pos.x + 0.5) * sx, (u.pos.y + 0.5) * sy)
    markers.push({ graphic: marker, phase: (u.officerId % 4) * 0.1 })
  }
  miniArt
    .rect(
      (-world.x / zoom / TILE) * sx,
      (-world.y / zoom / TILE) * sy,
      (width / zoom / TILE) * sx,
      (mapHeight / zoom / TILE) * sy
    )
    .stroke({ color: 0xffedb3, width: 1.5 })
  mini.addChild(miniArt)
  // Keep the viewport outline above terrain and below the animated markers.
  mini.setChildIndex(miniArt, 0)
  const pulse = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const time = performance.now() / 1000
    for (const { graphic, phase } of markers)
      graphic.alpha = still ? 1 : 0.25 + (0.75 * (1 + Math.cos((time - phase) * Math.PI * 2))) / 2
  }
  Ticker.shared.add(pulse)
  mini.once('destroyed', () => Ticker.shared.remove(pulse))
}
