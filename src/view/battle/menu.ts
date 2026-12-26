import { Container, Graphics } from 'pixi.js'
import type { Game, BattleState, BattleAction } from '../../core'
import { WEATHER_LABEL, TERRAIN_LABEL, TROOP_LABEL } from '../labels'
import { reasonText } from '../feedback/messages'
import {
  actToBattleAction,
  restAction,
  toAttack,
  toCast,
  toPickSkill,
  type ActDraft,
} from './act-draft'
import { backDraft, skillEffect, skillChoices } from './battle-presentation'
import { icon } from '../widgets/icon'
import { optionBackground, optionHover } from '../widgets/button'
import { paper } from '../widgets/paper'
import { scrollArea } from '../widgets/scroll-area'
import { TILE } from './terrain'
import { battleText } from './text'
import { hudLayout, hotspot } from './hud'

export function drawMenu({
  hud,
  game,
  battle,
  draft,
  world,
  zoom,
  width,
  height,
  skillOffset,
  onScroll,
  onDraft,
  execute,
}: {
  hud: Container
  game: Game
  battle: BattleState
  draft: Extract<ActDraft, { kind: 'unit' | 'cast-pick-skill' }>
  world: Container
  zoom: number
  width: number
  height: number
  skillOffset: number
  onScroll: (offset: number) => void
  onDraft: (next: ActDraft, open: boolean) => void
  execute: (action: BattleAction | null) => void
}) {
  const { top, headerHeight, bottom, compact } = hudLayout(height)
  const text = battleText(width)
  const actor: Extract<ActDraft, { kind: 'unit' }> = {
    kind: 'unit',
    officerId: draft.officerId,
    ...(draft.moveTo ? { moveTo: draft.moveTo } : {}),
  }
  const choices: [string, 'attack' | 'skill' | 'rest' | 'back', () => void][] = [
    ['攻击', 'attack', () => onDraft(toAttack(actor), false)],
    [
      '计谋',
      'skill',
      () => {
        onScroll(0)
        onDraft(toPickSkill(actor), true)
      },
    ],
    ['休息', 'rest', () => execute(restAction(actor))],
    ['取消', 'back', () => onDraft(backDraft(actor), false)],
  ]
  const pos = actor.moveTo ?? battle.units[actor.officerId]!.pos,
    anchor = {
      x: world.x + (pos.x + 0.5) * TILE * zoom,
      y: world.y + (pos.y + 0.5) * TILE * zoom,
    }
  const menuWidth = compact ? 134 : 152,
    rowHeight = compact ? 44 : 54,
    menuHeight = choices.length * rowHeight + 14,
    gap = compact ? 32 : 52
  const mx = Math.max(
      8,
      Math.min(
        width - menuWidth - 8,
        anchor.x <= width / 2 ? anchor.x + gap : anchor.x - gap - menuWidth
      )
    ),
    my = Math.max(
      top + headerHeight + 8,
      Math.min(bottom - menuHeight - (compact ? 68 : 100), anchor.y - 55)
    )
  paper(hud, mx, my, menuWidth, menuHeight)
  choices.forEach(([label, name, action], i) => {
    const y = my + 7 + i * rowHeight
    const row = hud.addChild(new Container())
    row.position.set(mx + 7, y)
    const active = name === 'skill' && draft.kind === 'cast-pick-skill'
    const bg = optionBackground(row, menuWidth - 14, rowHeight, active)
    if (active) row.addChild(new Graphics().rect(0, 6, 3, rowHeight - 12).fill(0xffe29c))
    icon(hud, name, mx + 36, y + (rowHeight - 18) / 2, 18)
    const t = text(
      hud,
      label,
      mx + 65,
      y + rowHeight / 2,
      compact ? 17 : 20,
      active ? 0xffe29c : 0xfff4d9
    )
    t.anchor.set(0, 0.5)
    const hit = hotspot(hud, mx + 7, y, menuWidth - 14, rowHeight, action)
    if (hit) {
      optionHover(hit, bg, active)
      hit.on('pointerover', (event) => {
        if (event.pointerType !== 'mouse') return
        if (name === 'skill' && draft.kind === 'unit') {
          onScroll(0)
          onDraft(toPickSkill(actor), true)
        } else if (name !== 'skill' && draft.kind === 'cast-pick-skill') {
          onDraft(actor, true)
        }
      })
    }
  })
  if (draft.kind === 'cast-pick-skill') {
    const skills = skillChoices(game, battle, draft)
    const submenuWidth = compact ? 224 : 280
    const rows = Math.max(1, Math.min(6, skills.length || 1, Math.floor((bottom - top - 100) / 68)))
    const submenuHeight = rows * 68 + 14
    const sx = Math.max(
      8,
      Math.min(
        width - submenuWidth - 8,
        mx + menuWidth + submenuWidth + 4 <= width - 8 ? mx + menuWidth + 4 : mx - submenuWidth - 4
      )
    )
    const sy = Math.max(top + 8, Math.min(bottom - submenuHeight - 8, my))
    paper(hud, sx, sy, submenuWidth, submenuHeight)
    const list = scrollArea(
      hud,
      sx + 7,
      sy + 7,
      submenuWidth - 14,
      rows * 68,
      skills.length * 68,
      skillOffset,
      onScroll,
      'battle'
    )
    skills.forEach(({ def, enabled, reason, restrictions }, i) => {
      const y = i * 68
      const row = list.content.addChild(new Container())
      row.y = y
      const bg = enabled ? optionBackground(row, submenuWidth - 14, 68) : null
      const why = !enabled
        ? reason
          ? reasonText(reason)
          : '无合适目标'
        : restrictions.blockedWeather
          ? `${WEATHER_LABEL[restrictions.blockedWeather]}天不可施放`
          : restrictions.blockedTerrain
            ? `身处${TERRAIN_LABEL[restrictions.blockedTerrain]}，须先移动`
            : ''
      const terrain = restrictions.terrains
      const condition =
        def.target === 'self'
          ? '无需指定目标'
          : [
              terrain.length === Object.keys(TERRAIN_LABEL).length
                ? '不限目标地形'
                : '目标在' + terrain.map((t) => TERRAIN_LABEL[t]).join('、'),
              ...restrictions.excluded.map((t) => '排除' + TROOP_LABEL[t]),
            ].join(' · ')
      const line = (value: string, at: number, size: number, color: number) => {
        const t = text(list.content, value, (submenuWidth - 14) / 2, y + at, size, color)
        t.anchor.set(0.5)
        t.style.wordWrap = false
        if (t.width > submenuWidth - 24) t.scale.set((submenuWidth - 24) / t.width)
      }
      line(
        `${def.name} · 计谋值 ${def.mp}${why ? ' · ' + why : ''}`,
        14,
        14,
        why ? 0xffb69d : 0x88cdb2
      )
      line(skillEffect(def), 35, 13, 0xf8f4dd)
      line(condition, 55, 12, 0xc6e4d8)
      const hit = hotspot(
        list.content,
        0,
        y,
        submenuWidth - 14,
        68,
        () => {
          if (!list.canTap() || !enabled) return
          if (def.target === 'self') execute(actToBattleAction(toCast(actor, def.id)))
          else onDraft(toCast(actor, def.id), false)
        },
        enabled
      )
      if (hit && bg) optionHover(hit, bg)
    })
  }
}
