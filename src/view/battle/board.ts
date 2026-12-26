import { Container, Graphics, Rectangle, Sprite, type Texture } from 'pixi.js'
import type { BattleState, BattleMap, Game } from '../../core'
import type { ActDraft } from './act-draft'
import { selectableReason } from './battle-presentation'
import { BATTLE_STATUS_LABEL } from '../labels'
import { TILE } from './terrain'
import { battleText } from './text'
import {
  FACTION_PLAYER,
  FACTION_ENEMY,
  FACTION_PLAYER_DARK,
  FACTION_ENEMY_DARK,
} from '../faction-colors'

const unitFrames = { infantry: 0, cavalry: 1, archer: 2, navy: 3, mystic: 4, elite: 5 }
export function drawBoard({
  game,
  battle,
  map,
  units,
  marks,
  rangeMarks,
  figures,
  spriteFrames,
  draft,
  selected,
  busy,
  menu,
  zoom,
  width,
  height,
}: {
  game: Game
  battle: BattleState
  map: BattleMap
  units: Container
  marks: Graphics
  rangeMarks: Graphics
  figures: Map<number, Container>
  spriteFrames: Texture[]
  draft: ActDraft
  selected: number | null
  busy: boolean
  menu: boolean
  zoom: number
  width: number
  height: number
}) {
  const text = battleText(width)
  const state = game.getSnapshot()
  let selectionHalo: Graphics | null = null
  if (draft.kind === 'unit' && !menu)
    for (const target of game.query.movementDestinations(battle, draft.officerId)) {
      const p = target.position,
        prev = target.previous
      if (!prev) continue
      const x = (p.x + 0.5) * TILE,
        y = (p.y + 0.5) * TILE,
        dx = p.x - prev.x,
        dy = p.y - prev.y
      const points = [-15, -3, 1, -3, 1, -10, 15, 0, 1, 10, 1, 3, -15, 3]
      rangeMarks
        .poly(
          points.map((v, i) =>
            i % 2 === 0 ? x + v * dx - points[i + 1]! * dy : y + points[i - 1]! * dy + v * dx
          )
        )
        .fill(0x44675e)
        .stroke({ color: 0xf6edcf, width: 1.3 })
    }
  if (draft.kind === 'attack' || draft.kind === 'cast') {
    const origin = draft.moveTo ?? battle.units[draft.officerId]!.pos
    const tiles =
      draft.kind === 'attack'
        ? game.query.attackableTiles(map, origin, game.query.effectiveTroopType(draft.officerId))
        : game.query.skillTargetTiles(map, origin, draft.skillId)
    for (const p of tiles) {
      const x = (p.x + 0.5) * TILE,
        y = (p.y + 0.5) * TILE
      for (const angle of [-Math.PI / 4, Math.PI / 4]) {
        const points = [0, -14, 5, -4, 1.5, -6, 1.5, 9, -1.5, 9, -1.5, -6, -5, -4]
        marks
          .poly(
            points.map((v, i) =>
              i % 2 === 0
                ? x + v * Math.cos(angle) - points[i + 1]! * Math.sin(angle)
                : y + points[i - 1]! * Math.sin(angle) + v * Math.cos(angle)
            )
          )
          .fill(draft.kind === 'attack' ? 0xa64b38 : 0x285c5f)
          .stroke({ color: 0xf6edcf, width: 1.1 })
      }
    }
  }
  const visibleUnits = Object.values(battle.units).filter(
    (u) => u.status !== 'dead' && u.troops > 0
  )
  const displayPosition = (u: (typeof visibleUnits)[number]) =>
    !busy && draft.kind !== 'idle' && draft.officerId === u.officerId && draft.moveTo
      ? draft.moveTo
      : u.pos
  for (const u of visibleUnits) {
    const pos = displayPosition(u)
    let nearestDistance = Infinity
    let facing = u.side === 'player' ? 1 : -1
    for (const enemy of visibleUnits) {
      if (enemy.side === u.side) continue
      const enemyPos = displayPosition(enemy)
      const dx = enemyPos.x - pos.x
      const distance = dx * dx + (enemyPos.y - pos.y) ** 2
      if (distance < nearestDistance) {
        nearestDistance = distance
        facing = Math.sign(dx) || (u.side === 'player' ? 1 : -1)
      }
    }
    const node = new Container()
    node.label = `battle-unit-${u.officerId}`
    node.eventMode = 'static'
    if (
      !busy &&
      !menu &&
      draft.kind !== 'attack' &&
      draft.kind !== 'cast' &&
      draft.kind !== 'cast-pick-skill' &&
      selectableReason(game, battle, u.officerId).ok
    )
      node.cursor = 'pointer'
    node.hitArea = new Rectangle(-34, -43, 68, 100)
    node.position.set((pos.x + 0.5) * TILE, (pos.y + 0.5) * TILE)
    const color = u.side === 'player' ? FACTION_PLAYER : FACTION_ENEMY
    if (map.tiles[pos.y * map.width + pos.x] === 'river')
      node.addChild(
        new Graphics()
          .poly([-32, 12, 32, 12, 17, 23, -17, 23])
          .fill(0x604631)
          .moveTo(-28, 13)
          .lineTo(28, 13)
          .stroke({ color: 0xceaa6b, width: 3 })
      )
    if (u.officerId === selected) {
      selectionHalo = new Graphics()
        .ellipse(0, 0, 22, 9.5)
        .fill({ color: 0xf2ad35, alpha: 0.42 })
        .stroke({ color: 0xb43f25, width: 2, alpha: 0.95 })
      selectionHalo.position.set(0, 18)
      node.addChild(selectionHalo)
    } else node.addChild(new Graphics().ellipse(0, 17, 20, 7.5).fill({ color, alpha: 0.26 }))
    const flag = new Graphics()
      .moveTo(0, -45)
      .lineTo(0, -23)
      .stroke({ color: 0x5b5541, width: 1.5 })
      .poly([0, -45, 20, -40, 0, -32])
      .fill(color)
    flag.scale.x = facing
    node.addChild(flag)
    if (spriteFrames.length) {
      const frame = unitFrames[game.query.effectiveTroopType(u.officerId)]
      const sprite = new Sprite(spriteFrames[frame])
      sprite.anchor.set(0.5)
      sprite.width = 77
      sprite.height = 77
      sprite.y = -5
      sprite.scale.x *= facing
      node.addChild(sprite)
    }
    const commander =
      u.officerId === battle.attackerCommanderId || u.officerId === battle.defenderCommanderId
    const name = text(
      node,
      (commander ? '◆' : '') + state.officers[u.officerId]!.name,
      0,
      34,
      height < 600 ? 13 : 15,
      0xfff4d9
    )
    name.anchor.set(0.5)
    name.scale.set(Math.min(1.7, Math.max(1, 1 / zoom)))
    name.style.fontWeight = '600'
    name.style.stroke = {
      color: u.side === 'player' ? FACTION_PLAYER_DARK : FACTION_ENEMY_DARK,
      width: 4,
    }
    const count = text(node, String(u.troops), 0, 57, 12, 0x51422d)
    count.anchor.set(0.5)
    count.scale.set(Math.min(1.8, Math.max(1, 1 / zoom)))
    count.style.stroke = { color: 0xf3e5c1, width: 3 }
    if (u.acted) node.alpha = 0.6
    if (u.status !== 'normal') text(node, BATTLE_STATUS_LABEL[u.status], 22, -26, 12, 0x99452f)
    units.addChild(node)
    figures.set(u.officerId, node)
  }
  return selectionHalo
}
