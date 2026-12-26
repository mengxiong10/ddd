import { selectableReason } from './battle-presentation'
import { Container, Graphics, Rectangle } from 'pixi.js'
import type { BattleState, BattleUnit, Game } from '../../core'
import { WEATHER_LABEL, TROOP_LABEL } from '../labels'
import { battleSurface, buttonFeedback } from '../widgets/button'
import { paper } from '../widgets/paper'
import { icon } from '../widgets/icon'
import { portrait } from '../widgets/portrait'
import { battleText } from './text'
import type { BattleModal } from './dialog'

export function hudLayout(height: number) {
  const compact = height < 600
  return {
    compact,
    top: compact ? 5 : 18,
    headerWidth: compact ? 210 : 300,
    headerHeight: compact ? 56 : 86,
    bottom: height - (compact ? 8 : 22),
  }
}
export const hotspot = (
  parent: Container,
  x: number,
  y: number,
  w: number,
  h: number,
  action: () => void,
  enabled = true
) => {
  if (!enabled) return
  const node = new Container()
  node.position.set(x, y)
  node.eventMode = 'static'
  node.cursor = 'pointer'
  node.hitArea = new Rectangle(0, 0, w, h)
  node.on('pointerdown', (e) => e.stopPropagation())
  node.on('pointertap', (e) => {
    e.stopPropagation()
    action()
  })
  parent.addChild(node)
  return node
}

export function drawHud({
  hud,
  game,
  battle,
  unit,
  width,
  height,
  busy,
  notice,
  showMoveHint,
  confirm,
  onHome,
  onEndDay,
}: {
  hud: Container
  game: Game
  battle: BattleState
  unit: BattleUnit | null | undefined
  width: number
  height: number
  busy: boolean
  notice: string
  showMoveHint: boolean
  confirm: (modal: BattleModal) => void
  onHome: () => void
  onEndDay: () => void
}) {
  const text = battleText(width)
  const state = game.getSnapshot()
  const { compact, top, headerWidth, headerHeight, bottom } = hudLayout(height)
  battleSurface(hud, 'fade', 0, top, headerWidth, headerHeight)
  const sealX = compact ? 10 : 20,
    sealY = top + (compact ? 5 : 7),
    sealSize = compact ? 20 : 28
  const sealBackground = hud.addChild(
    new Graphics().rect(-sealSize / 2, -sealSize / 2, sealSize, sealSize).fill(0x983d29)
  )
  sealBackground.position.set(sealX + sealSize / 2, sealY + sealSize / 2)
  sealBackground.rotation = -0.09
  const seal = text(
    hud,
    battle.mode === 'attack' ? '攻' : '守',
    sealX + sealSize / 2,
    sealY + sealSize / 2,
    compact ? 13 : 18,
    0xffe5b1
  )
  seal.anchor.set(0.5)
  seal.rotation = sealBackground.rotation
  text(
    hud,
    `${state.cities[battle.targetCityId]!.name}之战`,
    compact ? 39 : 58,
    top,
    compact ? 23 : 34,
    0xffe29c
  )
  text(
    hud,
    `第${battle.day}日  ${WEATHER_LABEL[battle.weather]}  │  粮草 ${battle.playerProvisions}`,
    compact ? 12 : 24,
    top + (compact ? 33 : 52),
    compact ? 14 : 18,
    0xf8f4dd
  )
  hud.addChild(
    new Graphics()
      .moveTo(compact ? 12 : 24, top + (compact ? 30 : 44))
      .lineTo(headerWidth * 0.78, top + (compact ? 30 : 44))
      .stroke({ color: 0xdfc689, width: 1, alpha: 0.6 })
  )
  if (!busy) hotspot(hud, 0, top, headerWidth - 20, headerHeight, () => confirm('weather'))
  const toolWidth = compact ? 86 : 120,
    toolHeight = compact ? 46 : 58
  const tools: [string, 'home' | 'roster' | 'orders', () => void][] = [
    ['归阵', 'home', onHome],
    ['战况', 'roster', () => confirm('roster')],
    ['军令', 'orders', () => confirm('settings')],
  ]
  tools.forEach(([name, symbol, action], i) => {
    if (busy && i !== 0) return
    const x = width - (compact ? 6 : 18) - (3 - i) * (toolWidth + 4)
    battleSurface(hud, 'tool', x, top, toolWidth, toolHeight)
    icon(hud, symbol, x + 10, top + (toolHeight - 20) / 2, 20)
    const label = text(
      hud,
      name,
      x + toolWidth * 0.64,
      top + toolHeight / 2,
      compact ? 19 : 24,
      0xffe29c
    )
    label.anchor.set(0.5)
    if (!busy) buttonFeedback(hotspot(hud, x, top, toolWidth, toolHeight, action)!, label)
  })
  const ready = Object.values(battle.units).filter(
    (u) => u.side === 'player' && selectableReason(game, battle, u.officerId).ok
  ).length
  const endWidth = busy ? 108 : ready ? (compact ? 186 : 250) : compact ? 130 : 180,
    endHeight = compact ? 46 : 62,
    endX = width - endWidth - (compact ? 8 : 20)
  battleSurface(hud, busy ? 'tool' : 'advance', endX, bottom - endHeight, endWidth, endHeight)
  const endLabel = text(
    hud,
    busy ? '跳过' : `${ready ? ready + '将待命  ' : ''}结束当日`,
    endX + endWidth / 2,
    bottom - endHeight / 2,
    compact ? 19 : 24,
    0xffe29c
  )
  endLabel.anchor.set(0.5)
  buttonFeedback(hotspot(hud, endX, bottom - endHeight, endWidth, endHeight, onEndDay)!, endLabel)
  if (unit) {
    const side = compact ? 92 : 150,
      barHeight = compact ? 60 : 88,
      barWidth = compact ? 300 : 426
    battleSurface(hud, 'fade', 0, bottom - barHeight, barWidth, barHeight)
    portrait(hud, unit.officerId, 0, bottom - side, side)
    const name = text(
      hud,
      state.officers[unit.officerId]!.name,
      side,
      bottom - barHeight * 0.88,
      compact ? 23 : 34,
      0xffe29c
    )
    text(
      hud,
      TROOP_LABEL[game.query.effectiveTroopType(unit.officerId)] + '  〉',
      side + name.width + 10,
      bottom - barHeight * 0.8,
      compact ? 14 : 17,
      0xc6e4d8
    )
    text(
      hud,
      `兵力 ${unit.troops}  计谋 ${unit.mp}/${unit.maxMp}`,
      side,
      bottom - barHeight * 0.38,
      compact ? 14 : 18,
      0xf8f4dd
    )
    if (!busy)
      hotspot(hud, 0, bottom - barHeight, barWidth - 24, barHeight, () => confirm('detail'))
  }
  if (notice) {
    const w = Math.min(360, width - 32)
    const tip = paper(hud, (width - w) / 2, bottom - 48, w, 40)
    tip.eventMode = 'none'
    const n = text(tip, notice, w / 2, 20, 16, 0xfff4d9)
    n.anchor.set(0.5)
  }
  if (showMoveHint) {
    const hintWidth = compact ? 222 : 300
    hud.addChild(
      new Graphics()
        .rect((width - hintWidth) / 2, top + 6, hintWidth, compact ? 32 : 40)
        .fill({ color: 0x103733, alpha: 0.96 })
    )
    const hint = text(
      hud,
      '点选箭头移动，点原地展开军令',
      width / 2,
      top + 12,
      compact ? 14 : 18,
      0xfff4d9
    )
    hint.anchor.set(0.5, 0)
  }
  return ready
}
