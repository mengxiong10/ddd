import { officerPortrait } from '../assets/registry'
import Phaser from 'phaser'
import { canvasSize, canvasPoint, gameSafeArea } from '../phaser-viewport'
import {
  SKILL_DEFS,
  MAX_DAYS,
  type BattleState,
  type Terrain,
  type TroopType,
  type GameState,
  type Game,
  type OfficerId,
  type Position,
} from '../../core'
import { BATTLE_STATUS_LABEL, TERRAIN_LABEL, TROOP_LABEL, WEATHER_LABEL } from '../labels'
import { reasonText } from '../feedback/messages'
import { type ActDraft } from './act-draft'
import { battleLines, skillEffect, skillChoices, type BattleModal } from './battle-presentation'

const INK = '#382d20',
  RED = '#953d2b',
  GREEN = '#354f43',
  GOLD = 0xad905b,
  PALE_GOLD = '#f3e5bf',
  BLUE = 0x355e75,
  CINNABAR = 0xa34d37

const EDGE = 0x856a47
const PAPER = 0xf1e4c5

const ROSTER_ROW_HEIGHT = 40
const DISPLAY_FONT =
  '"Shanhe UI Serif", "Noto Serif SC", "Songti SC", "STSong", "SimSun", "Source Han Serif SC", serif'
const BODY_FONT = 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'

const MAP_COLORS: Record<Terrain, number> = {
  plain: 0xe3d9aa,
  grass: 0xb7bb86,
  forest: 0x829871,
  mountain: 0xaaa387,
  river: 0x85a9ad,
  village: 0xd0bb94,
  camp: 0xb89d74,
  city: 0x665f48,
}
export interface BattleSettings {
  fast: boolean
  watchEnemyMovement: boolean
}
interface HudModel {
  sdk: Game
  game: GameState
  battle: BattleState
  draft: ActDraft
  tile: Position | null
  infoOfficerId: OfficerId | null
  menu: boolean
  modal: BattleModal
  reportPage: number
  ready: number
  skillPage: number
  rosterSide: 'player' | 'opponent'
  detailId: OfficerId | null
  busy: boolean
  hint: string
  notice: string
  endReason: string
  anchor: { x: number; y: number }
  settings: BattleSettings
}
interface HudCallbacks {
  command(command: string, value?: number): void
}

/** 固定屏幕坐标的 Phaser 控件层；不随地图缩放。 */
export class BattleHud {
  private root: Phaser.GameObjects.Container
  private skillBounds: Phaser.Geom.Rectangle | null = null
  private skillOffset = 0
  private skillMaxOffset = 0
  private skillDrag: { y: number; moved: boolean } | null = null
  private rosterOffsets = { player: 0, opponent: 0 }
  private roster: {
    side: HudModel['rosterSide']
    viewport: Phaser.Geom.Rectangle
    rows: { id: OfficerId; fields: (Phaser.GameObjects.Text | Phaser.GameObjects.Image)[] }[]
    rules: Phaser.GameObjects.Graphics
  } | null = null
  private rosterDrag: {
    id: number
    startX: number
    startY: number
    startOffset: number
    moved: boolean
  } | null = null
  private get size() {
    const size = canvasSize(this.scene)
    const safe = gameSafeArea()
    return {
      width: size.width - safe.left - safe.right,
      height: size.height - safe.top - safe.bottom,
    }
  }
  private centeredStart(length: number, axis: 'x' | 'y') {
    const size = canvasSize(this.scene)
    const safe = gameSafeArea()
    const start = axis === 'x' ? safe.left : safe.top
    const available = axis === 'x' ? this.size.width : this.size.height
    const full = axis === 'x' ? size.width : size.height
    return Phaser.Math.Clamp((full - length) / 2 - start, 0, available - length)
  }
  private point(p: Phaser.Input.Pointer) {
    const point = canvasPoint(this.scene, p)
    const safe = gameSafeArea()
    return { x: point.x - safe.left, y: point.y - safe.top }
  }
  private get compact() {
    return this.size.width < 1000 || this.size.height < 550
  }
  private get headerHeight() {
    return 56
  }
  get mapTop() {
    return gameSafeArea().top
  }
  get controlsBottom() {
    return gameSafeArea().top
  }
  get mapBottom() {
    return canvasSize(this.scene).height - gameSafeArea().bottom
  }
  constructor(
    private scene: Phaser.Scene,
    private callbacks: HudCallbacks
  ) {
    this.root = scene.add.container(0, 0).setDepth(100)
  }
  private text(x: number, y: number, value: string, size = 16, color = INK, font = BODY_FONT) {
    const text = this.scene.add.text(x, y, value, {
      fontFamily: font,
      fontSize: size,
      color,
      resolution: 2,
      lineSpacing: 8,
      padding: { top: 3, bottom: 3 },
    })
    this.root.add(text)
    return text
  }
  private panel(x: number, y: number, width: number, height: number, shadow = true) {
    const frame = this.scene.add.graphics()
    if (shadow)
      frame.fillStyle(0x362919, 0.24).fillRoundedRect(x + 3, y + 4, width - 2, height - 2, 4)
    frame.fillStyle(PAPER).fillPoints(
      [
        { x: x + 4, y },
        { x: x + width - 4, y },
        { x: x + width, y: y + 4 },
        { x: x + width, y: y + height - 4 },
        { x: x + width - 4, y: y + height },
        { x: x + 4, y: y + height },
        { x, y: y + height - 4 },
        { x, y: y + 4 },
      ].map((point) => new Phaser.Math.Vector2(point.x, point.y)),
      true
    )
    this.root.add(frame)
    this.root.add(
      this.scene.add
        .nineslice(x, y, 'ui-panel-frame', undefined, width, height, 12, 12, 12, 12)
        .setOrigin(0)
    )
    if (height > 80)
      this.root.add(
        this.scene.add
          .image(x + width - 14, y + 14, 'ui-menu-cloud')
          .setOrigin(1, 0)
          .setAlpha(0.65)
      )
  }
  private button(
    x: number,
    y: number,
    width: number,
    label: string,
    command: string,
    enabled = true,
    value?: number,
    height = 40,
    variant: 'primary' | 'paper' | 'tab' | 'activeTab' | 'icon' | 'row' = 'paper',
    fontSize?: number
  ) {
    const activeTab = variant === 'activeTab'
    const tab = activeTab || variant === 'tab'
    const icon = variant === 'icon'
    const primary = variant === 'primary'
    const fill = 0xf6ebd3
    const bg = this.scene.add.rectangle(x, y, width, height, 0, 0).setOrigin(0).setName(command)
    const frame = this.scene.add.graphics()
    const framed = !icon && !tab
    const paint = (hover: boolean) => {
      frame.clear()
      if (icon) return
      frame
        .fillStyle(hover || activeTab ? 0xead3ae : fill, framed || hover || activeTab ? 1 : 0)
        .fillRect(x, y, width, height)
      if (!framed && !icon)
        frame
          .lineStyle(1, GOLD, 0.35)
          .lineBetween(x + 6, y + height - 1, x + width - 6, y + height - 1)
      if (hover && framed)
        frame.lineStyle(1, CINNABAR, 0.6).strokeRect(x + 1, y + 1, width - 2, height - 2)
      if (activeTab) frame.fillStyle(CINNABAR).fillRect(x, y, 3, height)
    }
    paint(false)
    this.root.add(frame)
    if (framed)
      this.root.add(
        this.scene.add
          .nineslice(x, y, 'ui-command-frame', undefined, width, height, 8, 8, 8, 8)
          .setOrigin(0)
          .setAlpha(enabled ? 1 : 0.5)
      )
    this.root.add(bg)
    const caption = label
      ? this.text(
          x + width / 2,
          y + height / 2,
          label,
          fontSize ??
            (tab
              ? Math.min(17, Math.max(10, (width - 12) / label.length))
              : height <= 34
                ? 13
                : 16),
          primary || activeTab ? RED : INK,
          DISPLAY_FONT
        )
          .setOrigin(0.5)
          .setAlpha(enabled ? 1 : 0.6)
      : null
    bg.setInteractive({ useHandCursor: enabled })
    bg.on('pointerover', () => {
      if (enabled) {
        paint(true)
        caption?.setColor(RED)
      }
    })
    bg.on('pointerout', () => {
      paint(false)
      caption?.setColor(primary || activeTab ? RED : INK)
    })
    if (command === 'skill') {
      bg.on(
        'pointerdown',
        (p: Phaser.Input.Pointer, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation()
          this.skillDrag = { y: this.point(p).y, moved: false }
        }
      )
      bg.on(
        'pointerup',
        (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation()
          if (enabled && this.skillDrag && !this.skillDrag.moved)
            this.callbacks.command(command, value)
          this.skillDrag = null
        }
      )
    } else
      bg.on(
        'pointerdown',
        (_p: unknown, _x: unknown, _y: unknown, event: Phaser.Types.Input.EventData) => {
          event.stopPropagation()
          if (enabled) this.callbacks.command(command, value)
        }
      )
    if (!enabled) frame.setAlpha(0.65)
    return bg
  }
  private homeButton() {
    const x = this.size.width - 56,
      y = 10
    const button = this.button(x, y, 44, '', 'home', true, undefined, 44, 'icon')
    const icon = this.scene.add.graphics().lineStyle(2, 0xffffff)
    icon.strokeCircle(x + 22, y + 22, 8)
    icon.lineBetween(x + 22, y + 9, x + 22, y + 16)
    icon.lineBetween(x + 22, y + 28, x + 22, y + 35)
    icon.lineBetween(x + 9, y + 22, x + 16, y + 22)
    icon.lineBetween(x + 28, y + 22, x + 35, y + 22)
    this.root.add(icon)
    const tip = this.text(x + 22, y + 56, '归阵', 13, PALE_GOLD)
      .setBackgroundColor('#65472e')
      .setPadding(6, 2)
      .setOrigin(0.5)
      .setVisible(false)
    button.on('pointerover', (p: Phaser.Input.Pointer) => tip.setVisible(!p.wasTouch))
    button.on('pointerout', () => tip.setVisible(false))
  }
  render(m: HudModel) {
    const safe = gameSafeArea()
    this.root.setPosition(safe.left, safe.top)
    m = { ...m, anchor: { x: m.anchor.x - safe.left, y: m.anchor.y - safe.top } }
    this.skillBounds = null
    this.roster = null
    this.rosterDrag = null
    this.root.removeAll(true)
    const { width: w, height: h } = this.size
    const { compact } = this
    const b = m.battle
    this.header(m)

    if (!b.outcome) this.homeButton()
    const status = m.notice || m.hint
    const menuBottom = h - 90
    if (status && !m.modal && (!b.outcome || m.busy)) {
      const center = w / 2
      const maxWidth = Math.max(100, w - (b.outcome ? 24 : 120))
      const text = this.text(center, 0, status, compact ? 14 : 16, m.notice ? RED : INK)
        .setWordWrapWidth(maxWidth - 24, true)
        .setOrigin(0.5)
      const width = text.width + 24
      const height = Math.max(34, text.height + 8)
      const top = 10
      this.panel(center - width / 2, top, width, height)
      text.setY(top + height / 2)
      this.root.bringToTop(text)
      this.menuSurface(center - width / 2, top, width, height)
      // 留出顶部提示区域供菜单避让。
    }

    if (m.menu && m.draft.kind !== 'idle' && !m.busy && !m.modal) this.actionMenu(m, menuBottom)
    if (m.modal) this.modal(m, compact)
    if (b.outcome && !m.busy) {
      this.scrim()
      const lines = battleLines(m.sdk)
      if (!lines) return
      const pw = Math.min(548, w - 26),
        ph = Math.min(276, h - 22)
      const x = this.centeredStart(pw, 'x'),
        y = this.centeredStart(ph, 'y'),
        center = x + pw / 2
      this.panel(x, y, pw, ph)
      this.text(
        center,
        y + 34,
        lines.title,
        23,
        b.outcome === 'playerWin' ? GREEN : RED,
        DISPLAY_FONT
      ).setOrigin(0.5)
      this.text(
        center,
        y + 65,
        [m.endReason, lines.aftermath].filter(Boolean).join('  '),
        14
      ).setOrigin(0.5)
      this.text(center, y + 93, lines.summary, 15, GREEN).setOrigin(0.5)
      const page = m.reportPage
      const pages = Math.ceil(lines.details.length / 6)
      lines.details.slice(page * 6, page * 6 + 6).forEach((detail, i) => {
        this.text(
          x + pw * (i % 2 ? 0.73 : 0.27),
          y + 126 + Math.floor(i / 2) * 28,
          detail,
          14
        ).setOrigin(0.5)
      })
      if (pages > 1) {
        this.button(x + 22, y + ph - 62, 110, '上一页', 'reportPage', page > 0, page - 1, 44)
        this.button(
          x + pw - 132,
          y + ph - 62,
          110,
          '下一页',
          'reportPage',
          page + 1 < pages,
          page + 1,
          44
        )
      }
      this.button(center - 76, y + ph - 62, 152, '继续', 'resume', true, undefined, 44, 'primary')
    }
  }
  private header(m: HudModel) {
    const { width, height } = this.size
    const { compact } = this
    const buttonWidth = m.busy ? 68 : compact ? 110 : 124
    const buttonY = height - 54
    this.button(
      width - 12 - buttonWidth,
      m.busy ? buttonY - 56 : buttonY,
      buttonWidth,
      m.busy ? '跳过' : m.ready ? `结束 · ${m.ready}将待命` : '结束当日',
      m.busy ? 'skip' : 'endDay',
      !m.battle.outcome || m.busy,
      undefined,
      44,
      m.busy ? 'paper' : 'primary',
      compact ? 14 : 17
    )

    const b = m.battle
    const items: { label: string; command: string; value?: number }[] = [
      { label: '军令 ›', command: 'settings' },
      { label: `战况 第${b.day}日 · 粮${b.playerProvisions} ›`, command: 'overview' },
      { label: `${WEATHER_LABEL[b.weather]} ›`, command: 'weather' },
    ]
    if (m.tile && !b.outcome) {
      if (m.infoOfficerId !== null) {
        const officer = m.game.officers[m.infoOfficerId]
        const unit = b.units[m.infoOfficerId]
        if (officer && unit)
          items.push({
            label: `${officer.name} · ${unit.troops} ›`,
            command: 'detail',
            value: m.infoOfficerId,
          })
      } else {
        const map = m.game.battleMaps[b.mapId]!
        items.push({
          label: TERRAIN_LABEL[map.tiles[m.tile.y * map.width + m.tile.x]!]! + ' ›',
          command: 'detail',
        })
      }
    }

    const frame = this.scene.add.graphics()
    this.root.add(frame)
    const frameIndex = this.root.getIndex(frame)
    const separators = this.scene.add.graphics()
    this.root.add(separators)
    const textSize = width < 400 ? 12 : compact ? 14 : 18
    const gap = width < 400 ? 7 : compact ? 16 : 22
    const rowHeight = 32
    const maxRight = width - buttonWidth - 24
    let x = 18
    let row = 0
    const labels: { text: Phaser.GameObjects.Text; row: number }[] = []
    for (const item of items) {
      const text = this.text(0, 0, item.label, textSize, INK, DISPLAY_FONT).setOrigin(0, 0.5)
      if (item.command === 'settings') text.setFontStyle('bold')
      if (x > 18 && x + gap + text.width > maxRight) {
        row++
        x = 18
      }
      if (x > 18) {
        separators.lineStyle(1, EDGE, 0.45).lineBetween(x + gap / 2, -10, x + gap / 2, 10)
        x += gap
      }
      text.setX(x)
      labels.push({ text, row })
      x += text.width
      if (!m.busy && !b.outcome) {
        const hit = this.scene.add
          .rectangle(text.x - gap / 2, 0, text.width + gap, rowHeight + 8, 0, 0)
          .setOrigin(0, 0.5)
          .setInteractive({ useHandCursor: true })
        this.root.add(hit)
        hit.on('pointerover', () => text.setColor(RED))
        hit.on('pointerout', () => text.setColor(INK))
        hit.on(
          'pointerdown',
          (_p: unknown, _x: unknown, _y: unknown, event: Phaser.Types.Input.EventData) => {
            event.stopPropagation()
            this.callbacks.command(item.command, item.value)
          }
        )
        hit.setData('hudRow', row)
      }
    }
    const panelHeight = (row + 1) * rowHeight + 8
    const top = height - 8 - panelHeight
    let right = 0
    for (const entry of labels) {
      const y = top + 4 + rowHeight / 2 + entry.row * rowHeight
      entry.text.setY(y)
      right = Math.max(right, entry.text.x + entry.text.width)
    }
    for (const child of this.root.list) {
      if (child instanceof Phaser.GameObjects.Rectangle && child.getData('hudRow') !== undefined)
        child.setY(top + 4 + rowHeight / 2 + child.getData('hudRow') * rowHeight)
    }
    // 分隔线按各行的位置绘制。
    separators.clear()
    labels.forEach((entry, i) => {
      if (i && labels[i - 1]!.row === entry.row) {
        const sx = entry.text.x - gap / 2
        separators
          .lineStyle(1, EDGE, 0.45)
          .lineBetween(sx, entry.text.y - 10, sx, entry.text.y + 10)
      }
    })
    const shield = this.scene.add
      .rectangle(8, top, right, panelHeight, 0, 0)
      .setOrigin(0)
      .setInteractive()
    shield.on(
      'pointerdown',
      (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) =>
        e.stopPropagation()
    )
    this.root.addAt(shield, frameIndex)
    frame.fillStyle(PAPER).fillRect(8, top, right, panelHeight)
    this.root.addAt(
      this.scene.add
        .nineslice(8, top, 'ui-panel-frame', undefined, right, panelHeight, 12, 12, 12, 12)
        .setOrigin(0),
      frameIndex + 2
    )
  }

  private menuX(anchor: number, width: number) {
    const right = anchor + 24,
      left = anchor - width - 24
    const boundary = this.size.width - 8
    return Phaser.Math.Clamp(right + width <= boundary ? right : left, 8, boundary - width)
  }
  private actionMenu(m: HudModel, bottom: number) {
    const { width: w } = this.size
    const draft = m.draft
    if (draft.kind === 'idle') return
    const top = this.headerHeight + (m.notice || m.hint ? 34 : 0)
    const available = bottom - top - 16
    const rowHeight = Math.min(44, Math.floor((available - 14) / 4))
    const mainHeight = rowHeight * 4 + 14
    const mainWidth = 152
    const submenuWidth = Math.min(310, Math.max(180, w - mainWidth - 40))
    const cascading = draft.kind === 'cast-pick-skill'
    const initialX = this.menuX(m.anchor.x, mainWidth)
    const opensRight =
      initialX + mainWidth + 4 + submenuWidth <= w - 8 || initialX < submenuWidth + 12
    const mainX = cascading
      ? Phaser.Math.Clamp(
          initialX,
          opensRight ? 8 : submenuWidth + 12,
          opensRight ? w - mainWidth - submenuWidth - 12 : w - mainWidth - 8
        )
      : initialX
    const mainY = Math.max(top + 8, Math.min(bottom - mainHeight - 8, m.anchor.y - 55))
    if (draft.kind === 'unit' || cascading) {
      this.panel(mainX, mainY, mainWidth, mainHeight)
      this.menuSurface(mainX, mainY, mainWidth, mainHeight)
      const rows = [
        ['攻击', 'attack'],
        ['计谋', 'cast'],
        ['休息', 'rest'],
        ['取消', 'cancel'],
      ]
      rows.forEach(([label, command], i) =>
        this.button(
          mainX + 7,
          mainY + 7 + i * rowHeight,
          mainWidth - 14,
          command === 'cast' ? `${label}  ›` : label!,
          command!,
          true,
          undefined,
          rowHeight,
          'row',
          this.size.height < 550 ? 14 : undefined
        )
      )
    }
    if (draft.kind === 'cast-pick-skill') {
      const choices = skillChoices(m.sdk, m.battle, draft)
      const skillHeight = 68
      const rows = Math.max(
        1,
        Math.min(6, choices.length || 1, Math.floor((available - 14) / skillHeight))
      )
      const offset = Math.min(m.skillPage, Math.max(0, choices.length - rows))
      this.skillOffset = offset
      this.skillMaxOffset = Math.max(0, choices.length - rows)
      const ph = rows * skillHeight + 14,
        pw = submenuWidth
      const x = opensRight ? mainX + mainWidth + 4 : mainX - submenuWidth - 4,
        y = Math.max(top + 8, Math.min(bottom - ph - 8, m.anchor.y - 35))
      this.panel(x, y, pw, ph)
      this.menuSurface(x, y, pw, ph)
      this.skillBounds = new Phaser.Geom.Rectangle(x, y, pw, ph)
      choices.slice(offset, offset + rows).forEach((c, i) => {
        const { def, restrictions } = c
        const reason = !c.enabled
          ? c.reason
            ? reasonText(c.reason)
            : '无合适目标'
          : restrictions.blockedWeather
            ? `${WEATHER_LABEL[restrictions.blockedWeather]}天不可施放`
            : restrictions.blockedTerrain
              ? `身处${TERRAIN_LABEL[restrictions.blockedTerrain]}，须先移动`
              : ''
        const terrain = restrictions.terrains
        const conditions =
          def.target === 'self'
            ? '无需指定目标'
            : [
                terrain.length === Object.keys(TERRAIN_LABEL).length
                  ? '不限目标地形'
                  : '目标在' + terrain.map((t) => TERRAIN_LABEL[t]).join('、'),
                ...restrictions.excluded.map((t) => '排除' + TROOP_LABEL[t]),
              ].join(' · ')
        const cy = y + 7 + i * skillHeight
        this.button(x + 7, cy, pw - 14, '', 'skill', c.enabled, def.id, skillHeight, 'paper')
        this.text(
          x + pw / 2,
          cy + 14,
          def.name + ' · 计谋值 ' + def.mp + (reason ? ' · ' + reason : ''),
          14,
          reason ? RED : GREEN,
          DISPLAY_FONT
        )
          .setOrigin(0.5)
          .setScale(reason.length > 9 ? 0.84 : 1)
        this.text(x + pw / 2, cy + 35, skillEffect(def), 13).setOrigin(0.5)
        this.text(x + pw / 2, cy + 55, conditions, 12, '#705b3c').setOrigin(0.5)
      })
      if (!choices.length) this.text(x + 18, y + 25, '尚无可用计谋', 14)
      return
    }
  }
  scrollSkills(p: Phaser.Input.Pointer, delta: number) {
    if (!this.skillBounds?.contains(this.point(p).x, this.point(p).y)) return false
    this.callbacks.command(
      'skillScroll',
      Phaser.Math.Clamp(this.skillOffset + Math.sign(delta), 0, this.skillMaxOffset)
    )
    return true
  }
  moveSkillPointer(p: Phaser.Input.Pointer) {
    if (!this.skillDrag || !p.isDown) return
    const delta = this.skillDrag.y - this.point(p).y
    if (Math.abs(delta) < 20) return
    this.skillDrag.y = this.point(p).y
    this.skillDrag.moved = true
    this.callbacks.command(
      'skillScroll',
      Phaser.Math.Clamp(this.skillOffset + Math.sign(delta), 0, this.skillMaxOffset)
    )
  }
  releaseSkillPointer() {
    this.skillDrag = null
  }
  private menuSurface(x: number, y: number, width: number, height: number) {
    const surface = this.scene.add
      .rectangle(x, y, width, height, 0, 0)
      .setOrigin(0)
      .setInteractive()
    surface.on(
      'pointerdown',
      (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) =>
        e.stopPropagation()
    )
    this.root.add(surface)
  }
  private scrim(close = false) {
    const safe = gameSafeArea()
    const size = canvasSize(this.scene)
    const bg = this.scene.add
      .rectangle(-safe.left, -safe.top, size.width, size.height, 0x32281a, 0.2)
      .setOrigin(0)
    bg.setInteractive()
    bg.on(
      'pointerdown',
      (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation()
        if (close) this.callbacks.command('close')
      }
    )
    this.root.add(bg)
  }
  private modal(m: HudModel, compact: boolean) {
    this.scrim(true)
    const { width: w, height: h } = this.size
    const [preferredWidth, preferredHeight] = (
      {
        overview: [660, 490],
        detail: [576, 320],
        weather: [520, 268],
        settings: [466, 268],
        retreat: [416, 228],
        endDay: [416, 228],
      } as const
    )[m.modal!]
    const outerWidth = Math.min(preferredWidth, w - 32),
      outerHeight = Math.min(preferredHeight, h - 24),
      outerX = this.centeredStart(outerWidth, 'x'),
      outerY = this.centeredStart(outerHeight, 'y')
    const retreatPrompt = m.modal === 'retreat'
    this.panel(outerX, outerY, outerWidth, outerHeight)
    const surface = this.scene.add
      .rectangle(outerX, outerY, outerWidth, outerHeight, 0, 0)
      .setOrigin(0)
      .setInteractive()
    surface.on(
      'pointerdown',
      (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) =>
        e.stopPropagation()
    )
    this.root.add(surface)
    const x = outerX + 12,
      y = outerY + 20,
      pw = outerWidth - 24,
      ph = outerHeight - 40
    const title = {
      overview: '两军战况',
      detail: '军情卷宗',
      weather: '天气详情',
      settings: '军令与演出',
      retreat: '全军撤退',
      endDay: '结束当日',
    }[m.modal!]
    const heading = this.scene.add.graphics()
    heading.lineStyle(1, GOLD, 0.65)
    heading.lineBetween(x + 16, y + 53, x + pw - 16, y + 53)
    heading.lineBetween(x + 16, y + 55, x + pw - 16, y + 55)
    const backX = x + 14,
      backY = y + 8
    const back = this.button(backX, backY, 44, '', 'close', true, undefined, 44, 'icon')
    heading.lineStyle(2, EDGE)
    heading.lineBetween(backX + 25, backY + 15, backX + 18, backY + 22)
    heading.lineBetween(backX + 18, backY + 22, backX + 25, backY + 29)
    this.root.add(heading)
    this.text(x + 64, y + 30, title, 21, retreatPrompt ? RED : GREEN, DISPLAY_FONT)
      .setFontStyle('bold')
      .setLetterSpacing(1)
      .setOrigin(0, 0.5)
    const tip = this.text(backX + 22, backY + 43, '返回', 13, PALE_GOLD)
      .setBackgroundColor('#65472e')
      .setPadding(6, 2)
      .setOrigin(0.5, 0)
      .setVisible(false)
    back.on('pointerover', (p: Phaser.Input.Pointer) => tip.setVisible(!p.wasTouch))
    back.on('pointerout', () => tip.setVisible(false))
    const b = m.battle
    if (m.modal === 'endDay') {
      this.text(
        x + 24,
        y + 85,
        `尚有 ${m.ready} 名武将可以行动，结束当日？`,
        compact ? 15 : 18,
        INK
      )
      this.button(x + 18, y + ph - 61, 154, '继续行动', 'close', true, undefined, 44)
      this.button(
        x + pw - 172,
        y + ph - 61,
        154,
        '结束当日',
        'confirmEndDay',
        true,
        undefined,
        44,
        'primary'
      )
    } else if (m.modal === 'retreat') {
      this.text(x + 24, y + 85, '撤退将判定此战失败，是否收兵？', compact ? 15 : 18, INK)
      this.button(
        x + pw / 2 - 110,
        y + ph - 61,
        220,
        '确认撤退',
        'confirmRetreat',
        true,
        undefined,
        44,
        'primary'
      )
    } else if (m.modal === 'settings') {
      const controls = [
        [`移动速度：${m.settings.fast ? '快速' : '正常'}`, 'fast'],
        [`敌军移动：${m.settings.watchEnemyMovement ? '观看' : '略过'}`, 'watchEnemyMovement'],
      ]
      controls.forEach(([label, cmd], i) =>
        this.button(x + 24, y + 62 + i * 50, pw - 48, label!, cmd!, true, undefined, 44)
      )
      this.button(x + 24, y + ph - 44, 132, '全军撤退', 'retreat', true, undefined, 44)
    } else if (m.modal === 'weather') {
      const skills = Object.values(SKILL_DEFS)
      const unavailable = skills.filter(
        (skill) => m.sdk.query.weatherSkillMultiplier(skill, b.weather) === 0
      )
      const reduced = skills.filter((skill) => {
        const multiplier = m.sdk.query.weatherSkillMultiplier(skill, b.weather)
        return multiplier > 0 && multiplier < 100
      })
      const names = (list: typeof skills) =>
        list.length
          ? `${list
              .slice(0, 6)
              .map((skill) => skill.name)
              .join('、')}${list.length > 6 ? `等 ${list.length} 种` : ''}`
          : '无'
      this.text(x + 24, y + 70, `当前天气：${WEATHER_LABEL[b.weather]}`, 20, GREEN)
      this.text(
        x + 24,
        y + 105,
        `无法施展：${names(unavailable)}`,
        compact ? 13 : 15
      ).setWordWrapWidth(pw - 48, true)
      this.text(x + 24, y + 145, `效果减弱：${names(reduced)}`, compact ? 13 : 15).setWordWrapWidth(
        pw - 48,
        true
      )
      this.text(
        x + 24,
        y + 187,
        '天气每天开始时变化，也可通过天变改变。',
        compact ? 12 : 14
      ).setWordWrapWidth(pw - 48, true)
    } else if (m.modal === 'detail' && m.detailId !== null) {
      const u = b.units[m.detailId]!,
        o = m.game.officers[m.detailId]!,
        eff = m.sdk.query.effectiveOfficer(o.id)
      const map = m.game.battleMaps[b.mapId]!
      const portrait = officerPortrait(o.id)
      const side = compact ? 108 : 124
      const contentX = x + side + 28
      if (portrait && this.scene.textures.exists(portrait.key)) {
        this.root.add(
          this.scene.add
            .image(x + 16 + side / 2, y + 82 + side / 2, portrait.key, portrait.frame)
            .setDisplaySize(side, side)
        )
      } else this.text(x + 48, y + 104, o.name[0]!, 38, GREEN, DISPLAY_FONT)
      this.text(contentX, y + 66, o.name, 25, GREEN, DISPLAY_FONT)
      this.text(
        contentX,
        y + 104,
        `${TROOP_LABEL[m.sdk.query.effectiveTroopType(o.id)]} · ${u.side === 'player' ? '我军' : '敌军'}`,
        14,
        '#705b3c'
      )
      const stats = [
        ['兵力', String(u.troops)],
        ['计谋', `${u.mp}/${u.maxMp}`],
        ['武力', String(eff.force)],
        ['智力', String(eff.intelligence)],
        ['等级', String(u.level)],
        ['移动', String(m.sdk.query.officerMovement(o.id))],
      ]
      const column = (pw - side - 52) / 2
      stats.forEach(([label, value], index) => {
        const sx = contentX + (index % 2) * column
        const sy = y + 136 + Math.floor(index / 2) * 29
        this.text(sx, sy, label!, 13, '#705b3c')
        this.text(sx + 42, sy, value!, compact ? 15 : 17, INK, DISPLAY_FONT)
      })
      this.text(
        x + 20,
        y + 234,
        `${BATTLE_STATUS_LABEL[u.status]}${u.status === 'dead' ? '' : u.acted ? ' · 本日已行动' : ' · 尚未行动'}  /  ${TERRAIN_LABEL[map.tiles[u.pos.y * map.width + u.pos.x]!]}`,
        13,
        '#705b3c'
      )
    } else if (m.modal === 'overview') {
      this.overview(m, x, y, pw, ph)
    } else if (m.modal === 'detail' && m.tile) {
      const map = m.game.battleMaps[b.mapId]!
      const terrain = map.tiles[m.tile.y * map.width + m.tile.x]!
      const troops: TroopType[] = ['infantry', 'archer', 'cavalry', 'navy', 'elite', 'mystic']
      const defense = m.sdk.query.terrainEffects(terrain, 'infantry').defensePercent
      this.text(
        x + 24,
        y + 70,
        `${TERRAIN_LABEL[terrain]}  ·  (${m.tile.x + 1}, ${m.tile.y + 1})`,
        20,
        GREEN
      )
      this.text(x + 24, y + 105, `地形防御系数 ${defense}%（在兵种折减后计算）`, compact ? 13 : 16)
      this.text(x + 24, y + 134, '兵种移动消耗与攻防折减', compact ? 13 : 15)
      troops.forEach((troop, i) => {
        const effect = m.sdk.query.terrainEffects(terrain, troop)
        this.text(
          x + 24 + ((i % 2) * (pw - 48)) / 2,
          y + 158 + Math.floor(i / 2) * (compact ? 22 : 28),
          `${TROOP_LABEL[troop]}：移动 ${effect.moveCost} · 攻防 ${effect.reductionDivisor === 1 ? '不折减' : `1/${effect.reductionDivisor}`}`,
          compact ? 13 : 15
        )
      })
      if (terrain === 'city')
        this.text(
          x + 24,
          y + 158 + 3 * (compact ? 22 : 28),
          '攻方进入城池即获胜。',
          compact ? 13 : 15
        )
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
    this.root.bringToTop(tip)
  }
  private overview(m: HudModel, x: number, y: number, width: number, height: number) {
    const b = m.battle
    const attack = b.mode === 'attack'
    const objective = attack ? '入城或击溃敌主将' : '守城或击溃敌主将'
    this.text(
      x + 168,
      y + 30,
      `${objective} · ${MAX_DAYS}日限 · 断粮败`,
      this.compact ? 13 : 15,
      GREEN
    ).setOrigin(0, 0.5)
    const map = m.game.battleMaps[b.mapId]!
    const bodyX = x + 16
    const size = Math.max(120, Math.min(214, height - 165, Math.floor(width * 0.32)))
    const mapX = bodyX,
      mapY = y + 62
    const listX = mapX + size + 16
    const listWidth = x + width - 16 - listX
    const tabWidth = (listWidth - 5) / 2
    const tabY = y + 62
    const enemyFood = b.intelRevealDay === b.day ? b.opponentProvisions : '？？？'
    const tabs = [
      ['player', `我军 · 粮草 ${b.playerProvisions}`, 'rosterPlayer'],
      ['opponent', `敌军 · 粮草 ${enemyFood}`, 'rosterEnemy'],
    ] as const
    tabs.forEach(([side, label, command], i) =>
      this.button(
        listX + i * (tabWidth + 5),
        tabY,
        tabWidth,
        label,
        command,
        true,
        undefined,
        40,
        m.rosterSide === side ? 'activeTab' : 'tab'
      )
    )
    const tabsLine = this.scene.add
      .graphics()
      .lineStyle(1, GOLD)
      .lineBetween(listX, tabY + 40, listX + listWidth, tabY + 40)
    this.root.add(tabsLine)
    const mapArt = this.scene.add.graphics()
    const cellW = size / map.width,
      cellH = size / map.height
    for (let row = 0; row < map.height; row++) {
      for (let col = 0; col < map.width; col++) {
        const tile = map.tiles[row * map.width + col]!
        const tx = mapX + col * cellW,
          ty = mapY + row * cellH
        mapArt.fillStyle(MAP_COLORS[tile]).fillRect(tx, ty, cellW + 0.15, cellH + 0.15)
        if (tile === 'city')
          mapArt.lineStyle(1, 0xf7e4a5).strokeRect(tx + 0.5, ty + 0.5, cellW - 1, cellH - 1)
      }
    }
    mapArt.lineStyle(1, GOLD).strokeRect(mapX, mapY, size, size)
    this.root.add(mapArt)
    for (const u of Object.values(b.units)) {
      if (u.status === 'dead') continue
      const px = mapX + (u.pos.x + 0.5) * cellW
      const py = mapY + (u.pos.y + 0.5) * cellH
      const commander =
        u.officerId === b.attackerCommanderId || u.officerId === b.defenderCommanderId
      const radius = commander ? 3.8 : 2.65
      const marker = this.scene.add
        .circle(px, py, radius, u.side === 'player' ? BLUE : CINNABAR)
        .setStrokeStyle(1.1, 0xf9efd5)
      this.root.add(marker)
      const blink = this.scene.tweens.add({
        targets: marker,
        alpha: 0.25,
        duration: 500,
        delay: (u.officerId % 4) * 100,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
      marker.once('destroy', () => blink.remove())
    }
    const legendY = mapY + size + 15
    this.text(mapX + size / 6, legendY, '● 我军', 12, '#355e75').setOrigin(0.5)
    this.text(mapX + size / 2, legendY, '● 敌军', 12, RED).setOrigin(0.5)
    this.text(mapX + (size * 5) / 6, legendY, '■ 城池', 12, INK).setOrigin(0.5)
    const tableWidth = listWidth - 9
    const headerY = y + 112
    const viewport = new Phaser.Geom.Rectangle(
      listX,
      headerY + 29,
      listWidth,
      y + height - 16 - (headerY + 29)
    )
    const columns = [listX + 40, listX + tableWidth * 0.61, listX + tableWidth * 0.85]
    const rules = this.scene.add.graphics()
    this.root.add(rules)
    const headings = ['武将', '兵力', '计谋值']
    const columnHeader = this.scene.add.graphics()
    columnHeader.fillStyle(0xaa8b57, 0.16).fillRect(listX, headerY, tableWidth, 29)
    columnHeader
      .lineStyle(1, GOLD, 0.65)
      .lineBetween(listX, viewport.y, listX + tableWidth, viewport.y)
    this.root.add(columnHeader)
    headings.forEach((label, i) =>
      this.text(columns[i]!, headerY + 14, label, 14, '#705b3c').setOrigin(i === 0 ? 0 : 0.5, 0.5)
    )

    const units = Object.values(b.units).filter((u) => u.side === m.rosterSide)
    const rows = units.map((u) => {
      const name = m.game.officers[u.officerId]?.name ?? String(u.officerId)
      const role =
        u.officerId === b.attackerCommanderId || u.officerId === b.defenderCommanderId ? '◆' : ''
      const values = [role + name, String(u.troops), `${u.mp}/${u.maxMp}`]
      const fields: (Phaser.GameObjects.Text | Phaser.GameObjects.Image)[] = values.map(
        (value, i) => this.text(columns[i]!, 0, value, 15, INK).setOrigin(i === 0 ? 0 : 0.5, 0.5)
      )
      const portrait = officerPortrait(u.officerId)
      if (portrait && this.scene.textures.exists(portrait.key)) {
        const image = this.scene.add
          .image(listX + 19, 0, portrait.key, portrait.frame)
          .setDisplaySize(28, 28)
        this.root.add(image)
        fields.push(image)
      }
      return { id: u.officerId, fields }
    })
    if (!rows.length) this.text(listX + 6, viewport.y + 8, '没有参战武将', 14)
    this.roster = { side: m.rosterSide, viewport, rows, rules }
    this.scrollRosterTo(this.rosterOffsets[m.rosterSide])

    const hit = this.scene.add
      .rectangle(viewport.x, viewport.y, viewport.width, viewport.height, 0, 0)
      .setOrigin(0)
      .setInteractive({ useHandCursor: rows.length > 0 })
    hit.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation()
        if (this.rosterDrag) return
        this.rosterDrag = {
          id: p.id,
          startX: this.point(p).x,
          startY: this.point(p).y,
          startOffset: this.rosterOffsets[m.rosterSide],
          moved: false,
        }
      }
    )
    this.root.add(hit)
  }
  resetRosterScroll() {
    this.rosterOffsets = { player: 0, opponent: 0 }
  }
  scrollRoster(p: Phaser.Input.Pointer, dy: number) {
    const roster = this.roster
    if (roster?.viewport.contains(this.point(p).x, this.point(p).y))
      this.scrollRosterTo(this.rosterOffsets[roster.side] + dy)
  }
  moveRosterPointer(p: Phaser.Input.Pointer) {
    const drag = this.rosterDrag
    if (!drag || drag.id !== p.id || !p.isDown) return
    const dy = drag.startY - this.point(p).y
    if (Math.hypot(dy, this.point(p).x - drag.startX) > 6) drag.moved = true
    if (drag.moved) this.scrollRosterTo(drag.startOffset + dy)
  }
  releaseRosterPointer(p: Phaser.Input.Pointer, outside: boolean) {
    const drag = this.rosterDrag
    const roster = this.roster
    if (!drag || drag.id !== p.id || !roster) return
    this.rosterDrag = null
    if (
      outside ||
      drag.moved ||
      Math.hypot(this.point(p).x - drag.startX, this.point(p).y - drag.startY) > 6 ||
      !roster.viewport.contains(this.point(p).x, this.point(p).y) ||
      this.point(p).x >= roster.viewport.right - 9
    )
      return
    const index = Math.floor(
      (this.point(p).y - roster.viewport.y + this.rosterOffsets[roster.side]) / ROSTER_ROW_HEIGHT
    )
    const row = roster.rows[index]
    if (row) this.callbacks.command('rosterDetail', row.id)
  }
  private scrollRosterTo(offset: number) {
    const roster = this.roster
    if (!roster) return
    const { rows, viewport, rules, side } = roster
    const contentHeight = rows.length * ROSTER_ROW_HEIGHT
    const maxOffset = Math.max(0, contentHeight - viewport.height)
    const scroll = Math.round(Phaser.Math.Clamp(offset, 0, maxOffset))
    this.rosterOffsets[side] = scroll
    rules.clear()
    const rowRight = viewport.right - 9
    rows.forEach(({ fields }, i) => {
      const top = viewport.y + i * ROSTER_ROW_HEIGHT - scroll
      const bottom = top + ROSTER_ROW_HEIGHT
      if (bottom > viewport.y && bottom <= viewport.bottom)
        rules.lineStyle(1, GOLD, 0.42).lineBetween(viewport.x, bottom, rowRight, bottom)
      for (const field of fields) {
        field.y = top + ROSTER_ROW_HEIGHT / 2
        const fieldTop = field.y - field.displayOriginY * field.scaleY
        const cropTop = Math.max(0, (viewport.y - fieldTop) / field.scaleY)
        const cropBottom = Math.min(field.height, (viewport.bottom - fieldTop) / field.scaleY)
        field.setVisible(cropBottom > cropTop)
        if (cropTop === 0 && cropBottom === field.height) {
          field.setCrop()
        } else if (cropBottom > cropTop) {
          // Crop coordinates address the texture. Text uses a higher-resolution texture.
          const resolution = field.frame.source.resolution
          field.setCrop(
            0,
            cropTop * resolution,
            field.frame.realWidth,
            (cropBottom - cropTop) * resolution
          )
        }
      }
    })
    if (maxOffset) {
      const thumbHeight = Math.max(24, (viewport.height * viewport.height) / contentHeight)
      const thumbY = viewport.y + ((viewport.height - thumbHeight) * scroll) / maxOffset
      rules.fillStyle(GOLD, 0.2).fillRect(rowRight + 4, viewport.y, 4, viewport.height)
      rules.fillStyle(GOLD, 0.9).fillRect(rowRight + 4, thumbY, 4, thumbHeight)
    }
  }
  destroy() {
    this.root.destroy(true)
  }
}

/** 技能的视觉族只影响特效，不涉及命中与效果计算。 */
export function skillVisual(id: number): 'fire' | 'water' | 'heal' | 'seal' | 'wind' {
  const d = SKILL_DEFS[id]!
  if (d.status === 'confused') return 'seal'
  if (d.target === 'ally') return 'heal'
  if (d.name.includes('火')) return 'fire'
  if (d.name.includes('水') || d.name.includes('海')) return 'water'
  if (d.status) return 'seal'
  return 'wind'
}
