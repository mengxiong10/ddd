import Phaser from 'phaser'
import {
  SKILL_DEFS,
  type BattleState,
  type GameState,
  type Game,
  type OfficerId,
  type Position,
} from '../../core'
import { BATTLE_STATUS_LABEL, TERRAIN_LABEL, TROOP_LABEL, WEATHER_LABEL } from '../labels'
import { reasonText } from '../feedback/messages'
import { type ActDraft } from './act-draft'
import { skillChoices, type BattleModal } from './battle-presentation'

const INK = '#403b2d',
  RED = '#9e4938',
  BLUE = '#526e79'
export interface BattleSettings {
  animations: boolean
  fast: boolean
  watchEnemy: boolean
}
interface HudModel {
  sdk: Game
  game: GameState
  battle: BattleState
  draft: ActDraft
  selected: OfficerId | null
  tile: Position | null
  menu: boolean
  modal: BattleModal
  skillPage: number
  busy: boolean
  hint: string
  notice: string
  anchor: { x: number; y: number }
  settings: BattleSettings
}
interface HudCallbacks {
  command(command: string, value?: number): void
}

/** 固定屏幕坐标的 Phaser 控件层；不随地图缩放。 */
export class BattleHud {
  private root: Phaser.GameObjects.Container
  private get compact() {
    return this.scene.scale.width < 1000 || this.scene.scale.height < 550
  }
  private get stacked() {
    return this.scene.scale.width < 700
  }
  get footer() {
    return this.stacked ? 100 : this.compact ? 76 : 94
  }
  get mapBottom() {
    return this.scene.scale.height - this.footer
  }
  constructor(
    private scene: Phaser.Scene,
    private callbacks: HudCallbacks
  ) {
    this.root = scene.add.container(0, 0).setDepth(100)
  }
  private text(x: number, y: number, value: string, size = 16, color = INK) {
    const text = this.scene.add.text(x, y, value, {
      fontFamily: '"Shanhe Calligraphy", "Noto Serif SC", "Songti SC", "SimSun", serif',
      fontSize: size,
      color,
      lineSpacing: 8,
      padding: { top: 3, bottom: 3 },
    })
    this.root.add(text)
    return text
  }
  private panel(x: number, y: number, width: number, height: number, alpha = 0.97) {
    const g = this.scene.add.graphics()
    g.fillStyle(0xf3e8ce, alpha).fillRect(x, y, width, height)
    g.lineStyle(1, 0x9c8961, 0.9).strokeRect(x + 0.5, y + 0.5, width - 1, height - 1)
    g.lineStyle(1, 0xc3b18a, 0.6).strokeRect(x + 4, y + 4, width - 8, height - 8)
    this.root.add(g)
    return g
  }
  private button(
    x: number,
    y: number,
    width: number,
    label: string,
    command: string,
    enabled = true,
    value?: number,
    height = 40
  ) {
    const bg = this.scene.add
      .rectangle(x, y, width, height, 0xf9f0d9, 0.95)
      .setOrigin(0)
      .setStrokeStyle(1, 0xb7a47c)
    this.root.add(bg)
    const text = this.text(
      x + width / 2,
      y + height / 2,
      label,
      15,
      enabled ? INK : '#9c9585'
    ).setOrigin(0.5)
    bg.setInteractive({ useHandCursor: true })
    bg.on('pointerover', () => {
      if (enabled) bg.setFillStyle(0xe3d1ad)
    })
    bg.on('pointerout', () => bg.setFillStyle(0xf9f0d9, 0.95))
    bg.on(
      'pointerdown',
      (_p: unknown, _x: unknown, _y: unknown, event: Phaser.Types.Input.EventData) => {
        event.stopPropagation()
        if (enabled) this.callbacks.command(command, value)
      }
    )
    if (!enabled) text.setAlpha(0.75)
  }
  render(m: HudModel) {
    this.root.removeAll(true)
    const { width: w, height: h } = this.scene.scale
    const { compact, stacked, mapBottom: bottom } = this
    const b = m.battle
    const buttons = compact
      ? ([
          ['战况', 'overview', 64],
          ['军令', 'settings', 64],
        ] as const)
      : ([
          ['战况', 'overview', 72],
          ['军令', 'settings', 72],
          ['结束当日', 'endDay', 100],
          ['撤退', 'retreat', 72],
        ] as const)
    const controlsLeft = w - 16 - buttons.reduce((total, [, , width]) => total + width + 8, -8)
    const contentTop = bottom + (stacked ? 24 : 0)
    const row = compact ? 33 : 42
    const buttonHeight = compact ? 30 : 36
    this.panel(0, bottom, w, this.footer, 1)
    let bx = controlsLeft
    for (const [label, cmd, width] of buttons) {
      this.button(bx, contentTop + 7, width, label, cmd, !m.busy, undefined, buttonHeight)
      bx += width + 8
    }
    if (m.busy) {
      this.button(
        w - 152,
        contentTop + 7 + row,
        136,
        '跳过当前演出',
        'skip',
        true,
        undefined,
        buttonHeight
      )
    } else if (m.selected !== null || m.tile) {
      this.button(
        w - 104,
        contentTop + 7 + row,
        88,
        '情报',
        'detail',
        true,
        undefined,
        buttonHeight
      )
    }

    const unit = m.selected !== null ? b.units[m.selected] : undefined
    const infoX = stacked ? 16 : compact ? 272 : Math.round(w * 0.35)
    const status = m.notice || m.hint || (m.tile && !unit ? '拖动画卷查看战场' : '')
    this.text(
      infoX,
      bottom + (stacked ? 4 : 9),
      `第 ${b.day} 日 · ${WEATHER_LABEL[b.weather]}    粮 ${b.playerProvisions}`,
      compact ? 13 : 16
    )
    if (status) {
      const statusX = stacked ? 168 : infoX
      const statusWidth = (stacked ? w - 16 : controlsLeft - 12) - statusX
      this.text(
        statusX,
        bottom + (stacked ? 4 : row + 7),
        status,
        compact ? 12 : 15,
        m.notice ? RED : INK
      ).setWordWrapWidth(statusWidth, true)
    }

    if (unit) {
      const officer = m.game.officers[unit.officerId]!
      const side = unit.side === 'player' ? '我军' : '敌军'
      const portraitKey = `portrait-${officer.id}`
      const hasPortrait = this.scene.textures.exists(portraitKey)
      const portraitSize = compact ? 62 : 80
      const left = hasPortrait ? portraitSize + 19 : 18
      if (hasPortrait)
        this.root.add(
          this.scene.add
            .image(9 + portraitSize / 2, contentTop + (h - contentTop) / 2, portraitKey)
            .setDisplaySize(portraitSize, portraitSize)
        )
      this.text(
        left,
        contentTop + 7,
        `${officer.name}  ${side} · ${TROOP_LABEL[m.sdk.query.effectiveTroopType(officer.id)]} · Lv.${unit.level}`,
        compact ? 15 : 19,
        unit.side === 'player' ? BLUE : RED
      )
      this.text(
        left,
        contentTop + row + 3,
        `兵力 ${unit.troops}    MP ${unit.mp}/${unit.maxMp}    ${BATTLE_STATUS_LABEL[unit.status]}${unit.acted ? ' · 已行动' : ''}`,
        compact ? 12 : 15
      )
      if (!compact) {
        const eff = m.sdk.query.effectiveOfficer(officer.id)
        this.text(
          infoX,
          bottom + 67,
          `武力 ${eff.force}    智力 ${eff.intelligence}    移动 ${m.sdk.query.officerMovement(officer.id)}`,
          14
        )
      }
    } else if (m.tile) {
      const map = m.game.battleMaps[b.mapId]!
      this.text(
        18,
        contentTop + 9,
        `${TERRAIN_LABEL[map.tiles[m.tile.y * map.width + m.tile.x]!]}  ·  (${m.tile.x + 1}, ${m.tile.y + 1})`,
        18
      )
    } else {
      this.text(
        18,
        contentTop + 9,
        `${m.game.cities[b.targetCityId]?.name ?? ''}之战  ·  ${b.mode === 'attack' ? '进攻' : '防守'}`,
        19
      )
      this.text(18, contentTop + row + 3, '点选我军，选择落点', compact ? 12 : 15)
    }
    this.button(w - 62, bottom - 102, 44, '＋', 'zoomIn')
    this.button(w - 62, bottom - 56, 44, '－', 'zoomOut')
    this.button(14, bottom - 56, 74, '归阵', 'home')
    if (m.draft.kind !== 'idle' && !m.busy) this.button(96, bottom - 56, 74, '返回', 'back')
    if (m.menu && m.draft.kind !== 'idle' && !m.busy) this.actionMenu(m, bottom)
    if (m.modal) this.modal(m, compact)
    if (b.outcome && !m.busy) {
      this.scrim()
      const pw = Math.min(410, w - 36),
        ph = Math.min(240, h - 30),
        x = (w - pw) / 2,
        y = (h - ph) / 2
      this.panel(x, y, pw, ph)
      this.text(
        w / 2,
        y + 40,
        b.outcome === 'playerWin' ? '我军大胜' : '此战失利',
        36,
        RED
      ).setOrigin(0.5)
      this.text(w / 2, y + 101, '战局已定，收整军阵，再续征途。', 15).setOrigin(0.5)
      this.button(w / 2 - 85, y + ph - 65, 170, '继续征途', 'resume')
    }
  }
  private actionMenu(m: HudModel, bottom: number) {
    const { width: w } = this.scene.scale
    const draft = m.draft
    if (draft.kind === 'idle') return
    if (draft.kind === 'cast-pick-skill') {
      const choices = skillChoices(m.sdk, m.battle, draft)
      const rows = Math.max(2, Math.min(6, Math.floor((bottom - 100) / 42)))
      const pages = Math.max(1, Math.ceil(choices.length / rows))
      const page = Math.min(m.skillPage, pages - 1)
      const ph = (rows + 1) * 42 + 35,
        pw = Math.min(310, w - 30)
      const x = Math.min(w - pw - 12, Math.max(12, m.anchor.x + 22)),
        y = Math.max(8, Math.min(bottom - ph - 8, m.anchor.y - 35))
      this.panel(x, y, pw, ph)
      this.text(x + 14, y + 6, `计谋  ${page + 1}/${pages}`, 16)
      choices.slice(page * rows, (page + 1) * rows).forEach((c, i) => {
        const suffix = c.enabled ? `${c.def.mp} MP` : c.reason ? reasonText(c.reason) : '无合适目标'
        this.button(
          x + 8,
          y + 32 + i * 42,
          pw - 16,
          `${c.def.name}  ·  ${suffix}`,
          'skill',
          c.enabled,
          c.def.id
        )
      })
      if (!choices.length) this.text(x + 18, y + 50, '尚无可用计谋', 14)
      const by = y + ph - 47
      this.button(x + 8, by, (pw - 28) / 3, '上一页', 'skillPrev', page > 0)
      this.button(
        x + 14 + (pw - 28) / 3,
        by,
        (pw - 28) / 3,
        '下一页',
        'skillNext',
        page < pages - 1
      )
      this.button(x + 20 + ((pw - 28) * 2) / 3, by, (pw - 28) / 3, '返回', 'back')
      return
    }
    if (draft.kind !== 'unit') return
    const rowHeight = Math.min(42, Math.floor((bottom - 26) / 5))
    const ph = rowHeight * 5 + 10,
      pw = 136
    const x = Math.min(w - pw - 12, Math.max(12, m.anchor.x + 25))
    const y = Math.max(7, Math.min(bottom - ph - 7, m.anchor.y - 55))
    this.panel(x, y, pw, ph)
    const rows = [
      ['攻击', 'attack'],
      ['计谋', 'cast'],
      ['休息', 'rest'],
      ['情报', 'detail'],
      ['取消', 'cancel'],
    ]
    rows.forEach(([label, command], i) =>
      this.button(
        x + 7,
        y + 6 + i * rowHeight,
        pw - 14,
        label!,
        command!,
        true,
        undefined,
        rowHeight - 2
      )
    )
  }
  private scrim() {
    const bg = this.scene.add
      .rectangle(0, 0, this.scene.scale.width, this.scene.scale.height, 0x29251c, 0.4)
      .setOrigin(0)
    bg.setInteractive()
    bg.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) =>
      e.stopPropagation()
    )
    this.root.add(bg)
  }
  private modal(m: HudModel, compact: boolean) {
    this.scrim()
    const { width: w, height: h } = this.scene.scale
    const pw = Math.min(660, w - 32),
      ph = Math.min(490, h - 24),
      x = (w - pw) / 2,
      y = (h - ph) / 2
    this.panel(x, y, pw, ph)
    const title = {
      intro: '两军对阵',
      overview: '两军战况',
      detail: '军情卷宗',
      settings: '军令与演出',
      retreat: '全军撤退',
      'end-day': '结束当日',
    }[m.modal!]
    this.text(x + 22, y + 15, title, 23, RED)
    this.button(x + pw - 88, y + 12, 68, '返回', 'close')
    const b = m.battle
    if (m.modal === 'intro') {
      const attacker = m.game.officers[b.attackerCommanderId]?.name ?? '攻方'
      const defender = m.game.officers[b.defenderCommanderId]?.name ?? '守方'
      this.text(
        w / 2,
        y + 77,
        `${m.game.cities[b.targetCityId]?.name ?? ''}之战`,
        compact ? 25 : 34,
        RED
      ).setOrigin(0.5)
      this.text(w / 2, y + 128, `${attacker}  对阵  ${defender}`, compact ? 18 : 24).setOrigin(0.5)
      if (!compact)
        this.text(
          w / 2,
          y + 185,
          b.mode === 'attack'
            ? '进驻城池或击溃敌军主将，以定胜局。'
            : '守住城池，护卫主将，以待战机。',
          17
        ).setOrigin(0.5)
      this.button(w / 2 - 100, y + ph - 64, 200, '展开战阵', 'enter')
    } else if (m.modal === 'retreat' || m.modal === 'end-day') {
      this.text(
        x + 24,
        y + 85,
        m.modal === 'retreat'
          ? '撤退将判定此战失败，是否收兵？'
          : '尚有武将可以行动，是否结束当日？',
        compact ? 15 : 18
      )
      this.button(
        x + pw / 2 - 110,
        y + ph - 75,
        220,
        m.modal === 'retreat' ? '确认撤退' : '确认结束当日',
        m.modal === 'retreat' ? 'confirmRetreat' : 'confirmEndDay'
      )
    } else if (m.modal === 'settings') {
      const controls = [
        [`战斗动画：${m.settings.animations ? '开启' : '关闭'}`, 'animations'],
        [`移动速度：${m.settings.fast ? '快速' : '正常'}`, 'fast'],
        [`观看敌军：${m.settings.watchEnemy ? '开启' : '略过'}`, 'watchEnemy'],
      ]
      controls.forEach(([label, cmd], i) =>
        this.button(x + 24, y + 65 + i * 45, pw - 48, label!, cmd!)
      )
      this.button(x + 24, y + ph - 62, (pw - 56) / 2, '结束当日', 'endDay')
      this.button(x + 32 + (pw - 56) / 2, y + ph - 62, (pw - 56) / 2, '全军撤退', 'retreat')
    } else if (m.modal === 'detail' && m.selected !== null) {
      const u = b.units[m.selected]!,
        o = m.game.officers[m.selected]!,
        eff = m.sdk.query.effectiveOfficer(o.id)
      const map = m.game.battleMaps[b.mapId]!
      if (!compact && this.scene.textures.exists(`portrait-${o.id}`))
        this.root.add(
          this.scene.add.image(x + pw - 115, y + 170, `portrait-${o.id}`).setDisplaySize(170, 170)
        )
      this.text(
        x + 24,
        y + 70,
        `${o.name}  ·  ${TROOP_LABEL[m.sdk.query.effectiveTroopType(o.id)]}  ·  ${u.side === 'player' ? '我军' : '敌军'}`,
        22
      )
      this.text(
        x + 24,
        y + 115,
        `等级 ${u.level}     兵力 ${u.troops}     MP ${u.mp}/${u.maxMp}\n武力 ${eff.force}     智力 ${eff.intelligence}     移动 ${m.sdk.query.officerMovement(o.id)}\n状态 ${BATTLE_STATUS_LABEL[u.status]}     ${u.acted ? '本日已行动' : '尚未行动'}\n所在地形：${TERRAIN_LABEL[map.tiles[u.pos.y * map.width + u.pos.x]!]}`,
        compact ? 14 : 18
      )
    } else if (m.modal === 'overview') {
      const enemyFood = b.intelRevealDay === b.day ? b.opponentProvisions : '未知'
      this.text(
        x + 24,
        y + 65,
        `我军粮草 ${b.playerProvisions}    敌军粮草 ${enemyFood}`,
        compact ? 14 : 18
      )
      const columns = ['player', 'opponent'] as const
      columns.forEach((side, col) => {
        const cx = x + 24 + col * (pw / 2)
        this.text(
          cx,
          y + 106,
          side === 'player' ? '我军' : '敌军',
          17,
          side === 'player' ? BLUE : RED
        )
        const units = Object.values(b.units).filter((u) => u.side === side)
        const rowHeight = Math.min(27, (ph - 160) / Math.max(1, units.length))
        units.forEach((u, i) =>
          this.text(
            cx,
            y + 140 + i * rowHeight,
            `${m.game.officers[u.officerId]?.name}  ${u.troops}  ${u.status === 'dead' ? '溃败' : u.acted ? '已动' : '待命'}`,
            compact ? 12 : 15
          )
        )
      })
    } else {
      this.text(
        x + 24,
        y + 85,
        m.tile
          ? `${TERRAIN_LABEL[m.game.battleMaps[b.mapId]!.tiles[m.tile.y * m.game.battleMaps[b.mapId]!.width + m.tile.x]!]}  ·  (${m.tile.x + 1}, ${m.tile.y + 1})`
          : '点选部队查看军情',
        18
      )
    }
  }
  destroy() {
    this.root.destroy(true)
  }
}

/** 技能的视觉族只影响特效，不涉及命中与效果计算。 */
export function skillVisual(id: number): 'fire' | 'water' | 'heal' | 'seal' | 'wind' {
  const d = SKILL_DEFS[id]!
  if (d.target === 'ally') return 'heal'
  if (d.name.includes('火')) return 'fire'
  if (d.name.includes('水') || d.name.includes('雨')) return 'water'
  if (d.status) return 'seal'
  return 'wind'
}
