import { officerPortrait } from '../assets/registry'
import Phaser from 'phaser'
import { canvasSize, canvasPoint, gameSafeArea } from '../phaser-viewport'
import {
  SKILL_DEFS,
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
import { skillChoices, type BattleModal } from './battle-presentation'

const INK = '#382d20',
  RED = '#953d2b',
  GREEN = '#354f43',
  GOLD = 0xad905b,
  PALE_GOLD = '#f3e5bf',
  BLUE = 0x355e75,
  CINNABAR = 0xa34d37

const ROSTER_ROW_HEIGHT = 40
const DISPLAY_FONT =
  '"Noto Serif SC", "Songti SC", "STSong", "SimSun", "Source Han Serif SC", serif'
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
  get footer() {
    return this.compact ? 52 : 60
  }
  get mapBottom() {
    return canvasSize(this.scene).height - gameSafeArea().bottom - this.footer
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
  private panel(x: number, y: number, width: number, height: number, alpha = 0.98) {
    const texture = this.scene.textures.get('battle-scroll')
    const source = texture.getSourceImage()
    const sx = [0, 45, source.width - 45, source.width]
    const sy = [0, 55, source.height - 55, source.height]
    const dx = [x, x + 12, x + width - 12, x + width]
    const dy = [y, y + 20, y + height - 20, y + height]
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const key = `paper-${row}-${col}`
        if (!texture.has(key))
          texture.add(key, 0, sx[col]!, sy[row]!, sx[col + 1]! - sx[col]!, sy[row + 1]! - sy[row]!)
        const image = this.scene.add
          .image(dx[col]!, dy[row]!, 'battle-scroll', key)
          .setOrigin(0)
          .setDisplaySize(dx[col + 1]! - dx[col]!, dy[row + 1]! - dy[row]!)
          .setAlpha(alpha)
        this.root.add(image)
      }
    }
  }
  private noticeSurface(x: number, y: number, width: number, height: number) {
    const surface = this.scene.add.graphics()
    surface.fillStyle(0x273c33, 0.94).fillRect(x, y, width, height)
    surface.lineStyle(1, GOLD, 0.85).strokeRect(x + 2, y + 2, width - 4, height - 4)
    this.root.add(surface)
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
    variant: 'green' | 'red' | 'paper' | 'tab' | 'activeTab' | 'icon' = 'paper',
    fontSize?: number
  ) {
    const activeTab = variant === 'activeTab'
    const tab = activeTab || variant === 'tab'
    const icon = variant === 'icon'
    const dark = activeTab || variant === 'green' || variant === 'red'
    const fill = variant === 'red' ? 0x873c2e : dark ? 0x354f43 : tab ? 0xe9d7af : 0xf8ecc6
    const bg = this.scene.add.rectangle(x, y, width, height, fill).setOrigin(0).setName(command)
    if (icon) bg.setFillStyle(fill, 0)
    else {
      if (variant === 'paper') bg.setFillStyle(fill, 0.2)
      bg.setStrokeStyle(1, GOLD, tab && !activeTab ? 0.55 : 1)
    }
    this.root.add(bg)
    if (!icon && (activeTab || !tab)) {
      const frame = this.scene.add.graphics()
      if (activeTab) frame.fillStyle(0xa45236).fillRect(x, y + height - 3, width, 3)
      else frame.lineStyle(1, GOLD, 0.45).strokeRect(x + 3, y + 3, width - 6, height - 6)
      this.root.add(frame)
    }
    if (label)
      this.text(
        x + width / 2,
        y + height / 2,
        label,
        fontSize ??
          (tab ? Math.min(17, Math.max(10, (width - 12) / label.length)) : height <= 34 ? 13 : 16),
        dark ? PALE_GOLD : INK,
        DISPLAY_FONT
      )
        .setOrigin(0.5)
        .setAlpha(enabled ? 1 : 0.6)
    bg.setInteractive({ useHandCursor: enabled })
    bg.on('pointerover', () => {
      if (enabled)
        bg.setFillStyle(
          variant === 'red' ? 0xa04a37 : dark ? 0x496355 : 0xa14c35,
          icon ? 0.7 : variant === 'paper' ? 0.3 : 1
        )
    })
    bg.on('pointerout', () => bg.setFillStyle(fill, icon ? 0 : variant === 'paper' ? 0.2 : 1))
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
    if (!enabled) bg.setAlpha(0.65)
    return bg
  }
  private homeButton(bottom: number) {
    const x = 12,
      y = bottom - 54
    const button = this.button(x, y, 44, '', 'home', true, undefined, 44, 'green')
    const cx = x + 22,
      cy = y + 22
    const icon = this.scene.add.graphics().lineStyle(1.5, 0xf3e5bf)
    icon.strokeCircle(cx, cy, 8)
    icon.lineBetween(cx - 12, cy, cx - 5, cy).lineBetween(cx + 5, cy, cx + 12, cy)
    icon.lineBetween(cx, cy - 12, cx, cy - 5).lineBetween(cx, cy + 5, cx, cy + 12)
    icon.fillStyle(0xf3e5bf).fillCircle(cx, cy, 2)
    this.root.add(icon)
    const tip = this.text(x + 22, y - 12, '归阵', 13, PALE_GOLD)
      .setBackgroundColor(GREEN)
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
    const bottom = h - this.footer
    const b = m.battle
    const bar = this.scene.add.graphics()
    bar
      .fillStyle(0x354f43)
      .fillGradientStyle(0x354f43, 0x405445, 0x263b32, 0x293c33)
      .fillRect(-safe.left, bottom, w + safe.left + safe.right, this.footer + safe.bottom)
    bar.lineStyle(1, GOLD).lineBetween(-safe.left, bottom, w + safe.right, bottom)
    bar.lineStyle(1, GOLD, 0.35).lineBetween(-safe.left, bottom + 3, w + safe.right, bottom + 3)
    this.root.add(bar)
    const textY = bottom + this.footer / 2
    const textSize = compact ? 15 : 18
    const day = this.text(
      16,
      textY,
      `第 ${b.day} 日 · `,
      textSize,
      PALE_GOLD,
      DISPLAY_FONT
    ).setOrigin(0, 0.5)
    const weather = this.text(
      day.x + day.width,
      textY,
      WEATHER_LABEL[b.weather],
      textSize,
      PALE_GOLD,
      DISPLAY_FONT
    ).setOrigin(0, 0.5)
    weather
      .setInteractive({ useHandCursor: true })
      .on(
        'pointerdown',
        (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation()
          this.callbacks.command('weather')
        }
      )
    const food = this.text(
      weather.x + weather.width,
      textY,
      ` · 我军粮 ${b.playerProvisions}`,
      textSize,
      PALE_GOLD,
      DISPLAY_FONT
    ).setOrigin(0, 0.5)

    const controls = m.busy
      ? ([['跳过', 'skip', 76, 'paper']] as const)
      : ([
          ['战况', 'overview', 64, 'green'],
          ['军令', 'settings', 64, 'green'],
          ['结束当日', 'endDay', 98, 'red'],
        ] as const)
    let right = w - 12
    for (const [label, cmd, width, color] of [...controls].reverse()) {
      right -= width
      this.button(
        right,
        bottom + (this.footer - 44) / 2,
        width,
        label,
        cmd,
        !b.outcome || m.busy,
        undefined,
        44,
        color
      )
      right -= 8
    }

    if (m.tile && !m.busy && !b.outcome) {
      const map = m.game.battleMaps[b.mapId]!
      const label =
        m.infoOfficerId !== null
          ? m.game.officers[m.infoOfficerId]?.name
          : TERRAIN_LABEL[map.tiles[m.tile.y * map.width + m.tile.x]!]
      const x = Math.ceil(food.x + food.width + 12)
      const width = Math.min(180, right - x)
      if (label && width >= 44)
        this.button(
          x,
          bottom + (this.footer - 40) / 2,
          width,
          label,
          'detail',
          true,
          m.infoOfficerId ?? undefined,
          40,
          'green'
        )
    }

    if (!b.outcome) this.homeButton(bottom)
    if (!m.busy && !b.outcome) {
      if (m.draft.kind !== 'idle')
        this.button(64, bottom - 54, 62, '返回', 'back', true, undefined, 44)
    }
    const status = m.notice || m.hint
    if (status && !m.modal && (!b.outcome || m.busy)) {
      this.text(this.centeredStart(0, 'x'), 24, status, compact ? 13 : 15, m.notice ? RED : INK)
        .setPadding(10, 4)
        .setBackgroundColor('#f3e5bf')
        .setWordWrapWidth(
          Math.max(
            1,
            2 * Math.min(this.centeredStart(0, 'x'), w - this.centeredStart(0, 'x')) - 24
          ),
          true
        )
        .setOrigin(0.5, 0)
    }

    if (m.menu && m.draft.kind !== 'idle' && !m.busy) this.actionMenu(m, bottom)
    if (m.modal) this.modal(m, compact)
    if (b.outcome && !m.busy) {
      this.scrim()
      const pw = Math.min(410, w - 36),
        ph = Math.min(212, h - 30)
      const x = this.centeredStart(pw, 'x'),
        y = this.centeredStart(ph, 'y'),
        center = x + pw / 2
      this.noticeSurface(x, y, pw, ph)
      this.text(
        center,
        y + 42,
        `${m.game.cities[b.targetCityId]?.name ?? ''}之战`,
        19,
        PALE_GOLD
      ).setOrigin(0.5)
      this.text(
        center,
        y + 76,
        b.outcome === 'playerWin' ? '我军获胜' : '此战失利',
        32,
        PALE_GOLD
      ).setOrigin(0.5)
      const opposingCommander = b.mode === 'attack' ? b.defenderCommanderId : b.attackerCommanderId
      const opposingLord = m.game.officers[opposingCommander]?.lordId
      const winner =
        b.outcome === 'playerWin'
          ? '我方'
          : opposingLord == null
            ? '敌方'
            : (m.game.officers[opposingLord]?.name ?? '敌方')
      this.text(center, y + 108, `${winner} 战斗胜利`, 16, PALE_GOLD).setOrigin(0.5)
      if (m.endReason) this.text(center, y + 134, m.endReason, 14, PALE_GOLD).setOrigin(0.5)
      this.button(center - 76, y + ph - 62, 152, '继续', 'resume', true, undefined, 44, 'red')
    }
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
    const rowHeight = Math.min(42, Math.floor((bottom - 56) / 4))
    const mainHeight = rowHeight * 4 + 40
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
    const mainY = Math.max(7, Math.min(bottom - mainHeight - 7, m.anchor.y - 55))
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
          mainX + 16,
          mainY + 20 + i * rowHeight,
          mainWidth - 32,
          label!,
          command!,
          true,
          undefined,
          rowHeight - 2,
          cascading && command === 'cast' ? 'red' : 'green',
          this.size.height < 550 ? 14 : undefined
        )
      )
    }
    if (draft.kind === 'cast-pick-skill') {
      const choices = skillChoices(m.sdk, m.battle, draft)
      const rows = Math.max(1, Math.min(6, choices.length || 1, Math.floor((bottom - 56) / 42)))
      const offset = Math.min(m.skillPage, Math.max(0, choices.length - rows))
      this.skillOffset = offset
      this.skillMaxOffset = Math.max(0, choices.length - rows)
      const ph = rows * 42 + 40,
        pw = submenuWidth
      const x = opensRight ? mainX + mainWidth + 4 : mainX - submenuWidth - 4,
        y = Math.max(8, Math.min(bottom - ph - 8, m.anchor.y - 35))
      this.panel(x, y, pw, ph)
      this.menuSurface(x, y, pw, ph)
      this.skillBounds = new Phaser.Geom.Rectangle(x, y, pw, ph)
      choices.slice(offset, offset + rows).forEach((c, i) => {
        const suffix = c.enabled
          ? `计谋值 ${c.def.mp}`
          : c.reason
            ? reasonText(c.reason)
            : '无合适目标'
        this.button(
          x + 16,
          y + 20 + i * 42,
          pw - 32,
          `${c.def.name}  ·  ${suffix}`,
          'skill',
          c.enabled,
          c.def.id,
          40,
          'green',
          this.size.height < 550 ? 14 : undefined
        )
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
      .rectangle(-safe.left, -safe.top, size.width, size.height, 0, 0)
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
    const outerWidth = Math.min(660, w - 32),
      outerHeight = Math.min(490, h - 24),
      outerX = this.centeredStart(outerWidth, 'x'),
      outerY = this.centeredStart(outerHeight, 'y')
    const retreatPrompt = m.modal === 'retreat'
    if (retreatPrompt) this.noticeSurface(outerX, outerY, outerWidth, outerHeight)
    else this.panel(outerX, outerY, outerWidth, outerHeight)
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
    }[m.modal!]
    const heading = this.scene.add.graphics()
    heading.lineStyle(1, GOLD, 0.65)
    heading.lineBetween(x + 16, y + 53, x + pw - 16, y + 53)
    heading.lineBetween(x + 16, y + 55, x + pw - 16, y + 55)
    const backX = x + 14,
      backY = y + 8
    const back = this.button(backX, backY, 44, '', 'close', true, undefined, 44, 'icon')
    heading.lineStyle(2, retreatPrompt ? 0xf3e5bf : 0x354f43)
    heading.lineBetween(backX + 25, backY + 15, backX + 18, backY + 22)
    heading.lineBetween(backX + 18, backY + 22, backX + 25, backY + 29)
    this.root.add(heading)
    this.text(x + 64, y + 30, title, 21, retreatPrompt ? PALE_GOLD : GREEN, DISPLAY_FONT)
      .setFontStyle('bold')
      .setLetterSpacing(1)
      .setOrigin(0, 0.5)
    const tip = this.text(backX + 22, backY + 43, '返回', 13, PALE_GOLD)
      .setBackgroundColor(GREEN)
      .setPadding(6, 2)
      .setOrigin(0.5, 0)
      .setVisible(false)
    back.on('pointerover', (p: Phaser.Input.Pointer) => tip.setVisible(!p.wasTouch))
    back.on('pointerout', () => tip.setVisible(false))
    const b = m.battle
    if (m.modal === 'retreat') {
      this.text(x + 24, y + 85, '撤退将判定此战失败，是否收兵？', compact ? 15 : 18, PALE_GOLD)
      this.button(
        x + pw / 2 - 110,
        y + ph - 75,
        220,
        '确认撤退',
        'confirmRetreat',
        true,
        undefined,
        44,
        'red'
      )
    } else if (m.modal === 'settings') {
      const controls = [
        [`移动速度：${m.settings.fast ? '快速' : '正常'}`, 'fast'],
        [`敌军移动：${m.settings.watchEnemyMovement ? '观看' : '略过'}`, 'watchEnemyMovement'],
      ]
      controls.forEach(([label, cmd], i) =>
        this.button(x + 24, y + 62 + i * 42, pw - 48, label!, cmd!, true, undefined, 38)
      )
      this.button(x + 24, y + ph - 44, 132, '全军撤退', 'retreat', true, undefined, 40)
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
      this.text(x + 24, y + 160, `效果减弱：${names(reduced)}`, compact ? 13 : 15).setWordWrapWidth(
        pw - 48,
        true
      )
      this.text(
        x + 24,
        y + 215,
        '天气每天开始时变化，也可通过天变改变。',
        compact ? 12 : 14
      ).setWordWrapWidth(pw - 48, true)
    } else if (m.modal === 'detail' && m.detailId !== null) {
      const u = b.units[m.detailId]!,
        o = m.game.officers[m.detailId]!,
        eff = m.sdk.query.effectiveOfficer(o.id)
      const map = m.game.battleMaps[b.mapId]!
      const portrait = officerPortrait(o.id)
      if (portrait && this.scene.textures.exists(portrait.key))
        this.root.add(
          this.scene.add
            .image(x + pw - (compact ? 70 : 114), y + 136, portrait.key, portrait.frame)
            .setDisplaySize(compact ? 90 : 150, compact ? 90 : 150)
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
        `等级 ${u.level}     兵力 ${u.troops}     MP ${u.mp}/${u.maxMp}\n武力 ${eff.force}     智力 ${eff.intelligence}     移动 ${m.sdk.query.officerMovement(o.id)}\n状态 ${BATTLE_STATUS_LABEL[u.status]}${u.status === 'dead' ? '' : u.acted ? ' · 本日已行动' : ' · 尚未行动'}\n所在地形：${TERRAIN_LABEL[map.tiles[u.pos.y * map.width + u.pos.x]!]}`,
        compact ? 14 : 18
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
    const map = m.game.battleMaps[b.mapId]!
    const bodyX = x + 16
    const size = Math.min(214, height - 165, Math.floor(width * 0.32))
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
      const values = [name, String(u.troops), `${u.mp}/${u.maxMp}`]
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
  if (d.target === 'ally') return 'heal'
  if (d.name.includes('火')) return 'fire'
  if (d.name.includes('水') || d.name.includes('雨')) return 'water'
  if (d.status) return 'seal'
  return 'wind'
}
