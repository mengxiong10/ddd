import Phaser from 'phaser'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store'
import {
  attackableTiles,
  effectiveTroopType,
  movementPath,
  reachableTiles,
  skillTargetTiles,
  SKILL_DEFS,
  unitAt,
  type BattleAction,
  type BattleDayEvent,
  type BattleState,
  type BattleStepEvent,
  type GameState,
  type OfficerId,
  type Position,
} from '../../store/selectors'
import { BATTLE_ART, officerPortrait } from '../assets/registry'
import { BATTLE_STATUS_LABEL, WEATHER_LABEL } from '../labels'
import { reasonText } from '../feedback/messages'
import {
  actToBattleAction,
  restAction,
  toAttack,
  toCast,
  toPickSkill,
  type ActDraft,
} from './act-draft'
import { backDraft, selectableReason, validTargets, type BattleModal } from './battle-presentation'
import { BattleHud, skillVisual, type BattleSettings } from './battle-hud'
import { createTerrainTexture, TILE } from './battle-terrain'

const INK = 0x5b5541,
  BLUE = 0x668391,
  RED = 0xa15f48
const SPRITE = { infantry: 0, cavalry: 1, archer: 2, navy: 3, mystic: 4, elite: 5 }
const same = (a: Position, b: Position) => a.x === b.x && a.y === b.y
const center = (p: Position) => ({ x: (p.x + 0.5) * TILE, y: (p.y + 0.5) * TILE })
const SETTINGS_KEY = 'shanhe-battle-presentation'
function readSettings(): BattleSettings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')
    return {
      animations: s.animations !== false,
      fast: s.fast === true,
      watchEnemy: s.watchEnemy !== false,
    }
  } catch {
    return { animations: true, fast: false, watchEnemy: true }
  }
}

/** 场景只持交互和演出快照。每次规则变化唯一走正式 store.dispatch。 */
export function createBattleScene(
  host: HTMLElement,
  store: StoreApi<GameStore>,
  onError: () => void
) {
  const mount = document.createElement('div')
  Object.assign(mount.style, { position: 'absolute', inset: '0' })
  host.append(mount)
  let shutdown = () => {}
  let disposed = false
  let handling = false

  class BattleScene extends Phaser.Scene {
    private state: GameState = store.getState().game!
    private battle: BattleState = this.state.activeBattle!
    private world!: Phaser.GameObjects.Container
    private highlights!: Phaser.GameObjects.Graphics
    private units!: Phaser.GameObjects.Container
    private effects!: Phaser.GameObjects.Container
    private figures = new Map<OfficerId, Phaser.GameObjects.Container>()
    private facings = new Map<OfficerId, boolean>()
    private hud!: BattleHud
    private draft: ActDraft = { kind: 'idle' }
    private selected: OfficerId | null = null
    private tile: Position | null = null
    private menu = false
    private modal: BattleModal = 'intro'
    private skillPage = 0
    private busy = false
    private skip = false
    private preview: Position | null = null
    private notice = ''
    private noticeTimer?: Phaser.Time.TimerEvent
    private settings = readSettings()
    private down: { x: number; y: number; wx: number; wy: number } | null = null
    private dragged = false
    private pinchDistance = 0
    private pending = new Set<() => void>()
    private maskShape!: Phaser.GameObjects.Graphics
    private baseScale = 0.5
    private loaded = false
    private unsubscribe?: () => void

    preload() {
      this.load.image('battle-terrain', BATTLE_ART.terrain)
      this.load.spritesheet('battle-units', BATTLE_ART.units, { frameWidth: 256, frameHeight: 256 })
      for (const u of Object.values(this.battle.units)) {
        const path = officerPortrait(u.officerId)
        if (path) this.load.image(`portrait-${u.officerId}`, path)
      }
      this.load.on('loaderror', () => {
        if (!disposed) onError()
      })
    }
    create() {
      if (disposed) return
      shutdown = () => this.events.emit('shutdown')
      this.world = this.add.container(0, 0)
      const map = this.state.battleMaps[this.battle.mapId]!
      this.world.add(this.add.image(0, 0, createTerrainTexture(this, map)).setOrigin(0))
      this.highlights = this.add.graphics()
      this.units = this.add.container(0, 0)
      this.effects = this.add.container(0, 0)
      this.world.add([this.highlights, this.units, this.effects])
      this.maskShape = this.add.graphics()
      this.world.setMask(this.maskShape.createGeometryMask())
      this.hud = new BattleHud(this, { command: (c, v) => this.command(c, v) })
      this.loaded = true
      this.layout(true)
      this.input.addPointer(1)
      this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.pointerDown(p))
      this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.pointerMove(p))
      this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.pointerUp(p))
      this.input.on(
        'wheel',
        (
          p: Phaser.Input.Pointer,
          _objects: unknown,
          _dx: number,
          dy: number,
          _dz: number,
          e: WheelEvent
        ) => {
          e.preventDefault()
          if (!this.modal) this.zoom(dy > 0 ? 0.9 : 1.1, p.x, p.y)
        }
      )
      this.input.keyboard?.on('keydown-ESC', () => this.command('back'))
      this.scale.on('resize', () => this.layout(false))
      this.unsubscribe = store.subscribe((next, previous) => {
        if (!handling && next.game !== previous.game && next.game?.activeBattle && !this.busy) {
          this.state = next.game
          this.battle = next.game.activeBattle
          this.render()
        }
      })
      this.events.once('shutdown', () => {
        this.unsubscribe?.()
        for (const resolve of this.pending) resolve()
        this.pending.clear()
      })
      this.render()
    }
    private layout(reset: boolean) {
      if (!this.loaded) return
      const { width: w, height: h } = this.scale
      const footer = w < 1000 || h < 550 ? 76 : 94
      this.maskShape
        .clear()
        .fillStyle(0xffffff)
        .fillRect(0, 64, w, h - 64 - footer)
        .setVisible(false)
      this.hud.footer = footer
      const relativeZoom = reset ? 1 : this.world.scaleX / this.baseScale
      this.baseScale = Math.max(0.5, Math.min(w / (18 * TILE), (h - 64 - footer) / (10 * TILE)))
      this.world.setScale(Phaser.Math.Clamp(this.baseScale * relativeZoom, 0.25, 1.8))
      const selected = this.selected === null ? undefined : this.battle.units[this.selected]
      if (selected) this.focus(this.preview ?? selected.pos)
      else this.home()
      this.clampView()
      this.renderHud()
    }
    private clampView() {
      const map = this.state.battleMaps[this.battle.mapId]!
      const w = this.scale.width,
        top = 64,
        bottom = this.scale.height - this.hud.footer
      const mapW = map.width * TILE * this.world.scaleX,
        mapH = map.height * TILE * this.world.scaleY
      this.world.x = mapW < w ? (w - mapW) / 2 : Phaser.Math.Clamp(this.world.x, w - mapW, 0)
      this.world.y =
        mapH < bottom - top
          ? top + (bottom - top - mapH) / 2
          : Phaser.Math.Clamp(this.world.y, bottom - mapH, top)
    }
    private home() {
      const id =
        this.battle.mode === 'attack'
          ? this.battle.attackerCommanderId
          : this.battle.defenderCommanderId
      const u =
        this.battle.units[id] ?? Object.values(this.battle.units).find((u) => u.side === 'player')!
      this.focus(u.pos)
    }
    private focus(p: Position) {
      const c = center(p)
      this.world.x = this.scale.width / 2 - c.x * this.world.scaleX
      this.world.y = (64 + this.scale.height - this.hud.footer) / 2 - c.y * this.world.scaleY
      this.clampView()
    }
    private zoom(factor: number, x = this.scale.width / 2, y = this.scale.height / 2) {
      const scale = Phaser.Math.Clamp(this.world.scaleX * factor, 0.25, 1.8)
      const ratio = scale / this.world.scaleX
      this.world.x = x - (x - this.world.x) * ratio
      this.world.y = y - (y - this.world.y) * ratio
      this.world.setScale(scale)
      this.clampView()
      this.renderHud()
    }
    private pointerDown(p: Phaser.Input.Pointer) {
      if (
        this.modal ||
        this.battle.outcome ||
        p.y < 64 ||
        p.y > this.scale.height - this.hud.footer
      )
        return
      this.down = { x: p.x, y: p.y, wx: this.world.x, wy: this.world.y }
      this.dragged = false
      const pointers = this.input.manager.pointers.filter((p) => p.isDown)
      if (pointers.length >= 2) {
        this.pinchDistance = Phaser.Math.Distance.Between(
          pointers[0]!.x,
          pointers[0]!.y,
          pointers[1]!.x,
          pointers[1]!.y
        )
        this.dragged = true
      }
    }
    private pointerMove(p: Phaser.Input.Pointer) {
      const pointers = this.input.manager.pointers.filter((p) => p.isDown)
      if (pointers.length >= 2 && this.down) {
        const a = pointers[0]!,
          b = pointers[1]!,
          distance = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
        if (this.pinchDistance > 0)
          this.zoom(distance / this.pinchDistance, (a.x + b.x) / 2, (a.y + b.y) / 2)
        this.pinchDistance = distance
        this.dragged = true
        return
      }
      if (!this.down || !p.isDown || this.pinchDistance) return
      const dx = p.x - this.down.x,
        dy = p.y - this.down.y
      if (Math.hypot(dx, dy) > 7) this.dragged = true
      if (this.dragged) {
        this.world.x = this.down.wx + dx
        this.world.y = this.down.wy + dy
        this.clampView()
        this.renderHud()
      }
    }
    private pointerUp(p: Phaser.Input.Pointer) {
      const down = this.down
      this.down = null
      const wasPinch = this.pinchDistance > 0
      if (!this.input.manager.pointers.some((p) => p.isDown)) this.pinchDistance = 0
      if (!down || this.dragged || wasPinch || this.busy || this.modal || this.battle.outcome)
        return
      if (p.y < 64 || p.y > this.scale.height - this.hud.footer) return
      const pos = {
        x: Math.floor((p.x - this.world.x) / this.world.scaleX / TILE),
        y: Math.floor((p.y - this.world.y) / this.world.scaleY / TILE),
      }
      const map = this.state.battleMaps[this.battle.mapId]!
      if (pos.x < 0 || pos.y < 0 || pos.x >= map.width || pos.y >= map.height) return
      this.pick(pos)
    }
    private pick(p: Position) {
      this.tile = p
      if (this.draft.kind === 'attack' || this.draft.kind === 'cast') {
        const action = actToBattleAction(this.draft, p)
        if (action) void this.execute(action)
        return
      }
      const u = unitAt(this.battle, p)
      if (this.draft.kind === 'unit' && !this.menu) {
        const reach = reachableTiles(this.state, this.battle, this.draft.officerId)
        if (reach.some((q) => same(q, p))) {
          void this.previewMove(p)
          return
        }
      }
      if (u) {
        this.selected = u.officerId
        const check = selectableReason(this.state, this.battle, u.officerId)
        if (check.ok) {
          this.preview = null
          this.draft = { kind: 'unit', officerId: u.officerId }
          this.menu = false
        } else {
          if (this.draft.kind !== 'idle') this.cancel()
          if (u.side === 'player' && check.reason) this.tell(reasonText(check.reason))
        }
      } else if (this.draft.kind === 'unit') {
        this.tell('无法到达该处，请选择高亮方格')
      }
      if (!u && this.draft.kind === 'idle') this.selected = null
      this.render()
    }
    private async previewMove(to: Position) {
      if (this.draft.kind === 'idle') return
      const id = this.draft.officerId
      const path = movementPath(this.state, this.battle, id, to)
      this.busy = true
      this.skip = false
      this.renderHud()
      await this.walk(id, path, this.settings.animations)
      if (disposed) return
      this.preview = to
      this.draft = { kind: 'unit', officerId: id, moveTo: to }
      this.menu = true
      this.busy = false
      this.render()
    }
    private cancel() {
      this.draft = { kind: 'idle' }
      this.preview = null
      this.menu = false
      this.skillPage = 0
    }
    private command(c: string, value?: number) {
      if (c === 'skip') {
        this.skip = true
        this.tweens.getTweens().forEach((t) => t.complete())
        for (const resolve of [...this.pending]) resolve()
        return
      }
      if (c === 'zoomIn' || c === 'zoomOut') {
        this.zoom(c === 'zoomIn' ? 1.2 : 1 / 1.2)
        return
      }
      if (c === 'home') {
        this.home()
        this.renderHud()
        return
      }
      if (this.busy) return
      if (this.battle.outcome) {
        if (c === 'resume') store.getState().dispatch({ type: 'resumeMonth' })
        return
      }
      switch (c) {
        case 'back':
          if (this.modal) this.modal = null
          else {
            this.draft = backDraft(this.draft)
            this.menu = this.draft.kind !== 'idle'
            if (this.draft.kind === 'idle') this.preview = null
          }
          break
        case 'close':
        case 'enter':
          this.modal = null
          break
        case 'cancel':
          this.cancel()
          break
        case 'attack':
          this.draft = toAttack(this.draft)
          this.menu = false
          break
        case 'cast':
          this.draft = toPickSkill(this.draft)
          this.skillPage = 0
          this.menu = true
          break
        case 'skill': {
          if (value === undefined || this.draft.kind === 'idle') break
          this.draft = toCast(this.draft, value)
          if (SKILL_DEFS[value]!.target === 'self') {
            const a = actToBattleAction(this.draft)
            if (a) void this.execute(a)
          } else this.menu = false
          break
        }
        case 'skillPrev':
          this.skillPage = Math.max(0, this.skillPage - 1)
          break
        case 'skillNext':
          this.skillPage++
          break
        case 'rest': {
          const a = restAction(this.draft)
          if (a) void this.execute(a)
          break
        }
        case 'overview':
        case 'detail':
        case 'settings':
        case 'retreat':
          this.modal = c
          break
        case 'endDay': {
          const remaining = Object.values(this.battle.units).some(
            (u) => u.side === 'player' && selectableReason(this.state, this.battle, u.officerId).ok
          )
          if (remaining) this.modal = 'end-day'
          else void this.execute({ type: 'endDay' })
          break
        }
        case 'confirmEndDay':
          void this.execute({ type: 'endDay' })
          break
        case 'confirmRetreat':
          void this.execute({ type: 'retreat' })
          break
        case 'animations':
        case 'fast':
        case 'watchEnemy':
          this.settings = { ...this.settings, [c]: !this.settings[c] }
          try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings))
          } catch {
            /* optional preference */
          }
          break
      }
      if (!this.busy) this.render()
    }
    private async execute(action: BattleAction) {
      const check = store.getState().canDispatch({ type: 'battle', action })
      if (!check.ok) {
        this.tell(reasonText(check.reason!))
        return
      }
      const previewed = this.preview !== null && action.type === 'act'
      this.busy = true
      this.skip = false
      this.modal = null
      this.menu = false
      this.notice = ''
      handling = true
      const oldIds = new Set(store.getState().feedback.map((f) => f.id))
      const result = store.getState().dispatch({ type: 'battle', action })
      for (const f of store.getState().feedback)
        if (!oldIds.has(f.id)) store.getState().dismiss(f.id)
      handling = false
      if (!result.ok) {
        this.busy = false
        this.tell(reasonText(result.reason!))
        return
      }
      this.state = result.state
      const records = result.events.filter(
        (e): e is BattleStepEvent | BattleDayEvent =>
          e.kind === 'battle-step' || e.kind === 'battle-day'
      )
      this.draft = { kind: 'idle' }
      this.preview = null
      this.renderHud()
      for (const record of records) {
        if (disposed) return
        if (record.kind === 'battle-step')
          await this.playStep(
            record,
            previewed && record.action.officerId === (action.type === 'act' ? action.officerId : -1)
          )
        else await this.playDay(record)
      }
      if (disposed) return
      this.battle = result.state.activeBattle!
      this.busy = false
      this.skip = false
      if (action.type === 'endDay') this.home()
      this.effects.removeAll(true)
      this.render()
    }
    private async playStep(step: BattleStepEvent, previewed: boolean) {
      const { action } = step
      const actor = step.before.units[action.officerId]!
      const animate =
        this.settings.animations &&
        (actor.side === 'player' || this.settings.watchEnemy) &&
        !this.skip
      this.battle = step.before
      this.render()
      if (animate) this.focus(action.moveTo ?? actor.pos)
      if (previewed)
        this.figures.get(actor.officerId)?.setPosition(...this.point(action.moveTo ?? actor.pos))
      else await this.walk(actor.officerId, step.path, animate)
      if (disposed) return
      const term = action.terminal
      const from = action.moveTo ?? actor.pos
      const target = term.kind === 'rest' ? from : (term.target ?? from)
      const actorName = this.state.officers[actor.officerId]?.name ?? ''
      if (term.kind === 'rest') {
        if (animate && !this.skip) {
          this.float(from, '休息', '#526e79')
          await this.pause(280)
        }
      } else if (animate && !this.skip) {
        const label = term.kind === 'cast' ? SKILL_DEFS[term.skillId]!.name : '攻击'
        this.notice = `${actorName} · ${label}${term.kind === 'cast' ? (step.castSuccess ? ' · 计成' : ' · 未能奏效') : ''}`
        this.renderHud()
        if (term.kind === 'cast') await this.spell(from, target, term.skillId)
        else
          await this.strike(
            from,
            target,
            effectiveTroopType(this.state, actor.officerId) === 'archer'
          )
      }
      if (disposed) return
      this.battle = step.after
      this.render()
      if (animate && !this.skip) {
        for (const after of Object.values(step.after.units)) {
          const before = step.before.units[after.officerId]!
          const delta = after.troops - before.troops
          if (delta !== 0)
            this.float(
              after.pos,
              `${delta > 0 ? '+' : ''}${delta}`,
              delta > 0 ? '#496c57' : '#9e4938'
            )
          if (after.status !== before.status)
            this.float(after.pos, BATTLE_STATUS_LABEL[after.status], '#9e4938', 26)
          if (after.mp !== before.mp && after.officerId === actor.officerId)
            this.float(
              after.pos,
              `MP ${after.mp - before.mp > 0 ? '+' : ''}${after.mp - before.mp}`,
              '#526e79',
              43
            )
          if (after.level > before.level)
            this.float(after.pos, `升至 ${after.level} 级`, '#9b742d', 62)
          else if (after.experience > before.experience)
            this.float(after.pos, `经验 +${after.experience - before.experience}`, '#9b742d', 62)
        }
        if (term.kind === 'cast' && !step.castSuccess) this.float(target, '未能奏效', '#9e4938')
        if (step.after.weather !== step.before.weather)
          this.notice = `天气转为${WEATHER_LABEL[step.after.weather]}`
        if (step.after.intelRevealDay !== step.before.intelRevealDay)
          this.notice = `谍报：敌军粮草 ${step.after.opponentProvisions}`
        const foodDelta = step.after.opponentProvisions - step.before.opponentProvisions
        if (foodDelta) this.float(target, `敌军粮草 ${foodDelta}`, '#9e4938', 82)
        this.renderHud()
        await this.pause(600)
      }
      this.notice = ''
    }
    private async playDay(step: BattleDayEvent) {
      this.battle = step.after
      this.render()
      if (!this.settings.animations || this.skip) return
      this.notice = `第 ${step.after.day} 日 · ${WEATHER_LABEL[step.after.weather]}  我军耗粮 ${step.before.playerProvisions - step.after.playerProvisions}`
      this.renderHud()
      for (const u of Object.values(step.after.units)) {
        const before = step.before.units[u.officerId]!
        if (u.status !== before.status) this.float(u.pos, BATTLE_STATUS_LABEL[u.status], '#9e4938')
        if (u.troops < before.troops)
          this.float(u.pos, `${u.troops - before.troops}`, '#9e4938', 27)
      }
      await this.pause(700)
      this.notice = ''
    }
    private point(p: Position): [number, number] {
      const c = center(p)
      return [c.x, c.y]
    }
    private async walk(id: number, path: readonly Position[], animate: boolean) {
      const figure = this.figures.get(id)
      if (!figure || !path.length) return
      if (!animate || this.skip) {
        figure.setPosition(...this.point(path[path.length - 1]!))
        return
      }
      const image = figure.getAt(1) as Phaser.GameObjects.Image
      const baseY = image.y
      const bob = this.tweens.add({
        targets: image,
        y: baseY - 3,
        duration: this.settings.fast ? 60 : 95,
        yoyo: true,
        repeat: -1,
      })
      try {
        for (let i = 1; i < path.length; i++) {
          if (disposed) return
          const p = center(path[i]!)
          if (this.skip) {
            figure.setPosition(...this.point(path[path.length - 1]!))
            return
          }
          if (p.x !== figure.x) this.facings.set(id, p.x < figure.x)
          image.setFlipX(this.facings.get(id) ?? image.flipX)
          await this.motion(figure, { x: p.x, y: p.y }, this.settings.fast ? 55 : 110)
        }
      } finally {
        bob.stop()
        if (image.scene) image.setY(baseY)
      }
    }
    private async strike(from: Position, to: Position, ranged: boolean) {
      const a = center(from),
        b = center(to)
      if (ranged) {
        const arrow = this.add
          .rectangle(a.x, a.y, 23, 3, INK)
          .setRotation(Math.atan2(b.y - a.y, b.x - a.x))
        this.effects.add(arrow)
        await this.motion(arrow, { x: b.x, y: b.y }, 220)
        arrow.destroy()
      } else {
        const actor = [...this.figures.values()].find(
          (f) => Math.abs(f.x - a.x) < 1 && Math.abs(f.y - a.y) < 1
        )
        if (actor) {
          const dx = b.x - a.x,
            dy = b.y - a.y,
            length = Math.max(1, Math.hypot(dx, dy))
          await this.motion(actor, { x: a.x + (dx / length) * 14, y: a.y + (dy / length) * 14 }, 95)
          await this.motion(actor, { x: a.x, y: a.y }, 95)
        }
        const slash = this.add
          .text(b.x, b.y - 12, '╱', { fontSize: 62, color: '#9e4938', fontFamily: 'serif' })
          .setOrigin(0.5)
        this.effects.add(slash)
        await this.motion(slash, { alpha: 0, scaleX: 1.4, scaleY: 1.4 }, 260)
        slash.destroy()
      }
      const ring = this.add.circle(b.x, b.y, 10).setStrokeStyle(3, RED, 0.8)
      this.effects.add(ring)
      await this.motion(ring, { scaleX: 2.8, scaleY: 2.8, alpha: 0 }, 180)
      ring.destroy()
    }
    private async spell(from: Position, to: Position, id: number) {
      const family = skillVisual(id)
      const colors = {
        fire: 0xba7147,
        water: 0x6c98ad,
        heal: 0x6b916b,
        seal: 0xa27063,
        wind: 0x9aab9f,
      }
      const color = colors[family],
        a = center(from),
        b = center(to)
      this.float(from, SKILL_DEFS[id]!.name, '#6e4e30', 36)
      if (!same(from, to)) {
        const orb = this.add.circle(a.x, a.y, 8, color, 0.8)
        this.effects.add(orb)
        await this.motion(orb, { x: b.x, y: b.y }, 210)
        orb.destroy()
      }
      const ring = this.add.circle(b.x, b.y, 9, color, 0.25).setStrokeStyle(2, color)
      this.effects.add(ring)
      if (family === 'seal') this.float(to, '封', '#9e4938', 12)
      await this.motion(
        ring,
        { scaleX: family === 'wind' ? 5 : 3.5, scaleY: family === 'water' ? 2 : 3.5, alpha: 0 },
        420
      )
      ring.destroy()
    }
    private float(p: Position, message: string, color: string, offset = 0) {
      const c = center(p)
      const text = this.add
        .text(c.x, c.y - 25 - offset, message, {
          fontFamily: 'serif',
          fontSize: 20,
          color,
          stroke: '#f7efd9',
          strokeThickness: 3,
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
      this.effects.add(text)
      this.tweens.add({
        targets: text,
        y: text.y - 32,
        alpha: 0,
        duration: 1100,
        onComplete: () => text.destroy(),
      })
    }
    private pause(ms: number) {
      if (this.skip || disposed) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const done = () => {
          timer.remove()
          this.pending.delete(done)
          resolve()
        }
        const timer = this.time.delayedCall(this.settings.fast ? ms * 0.65 : ms, done)
        this.pending.add(done)
      })
    }
    private motion(target: object, props: Record<string, number>, ms: number) {
      if (disposed) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const done = () => {
          this.pending.delete(done)
          resolve()
        }
        this.pending.add(done)
        this.tweens.add({
          targets: target,
          ...props,
          duration: this.skip ? 0 : ms,
          ease: 'Sine.easeInOut',
          onComplete: done,
        })
      })
    }
    private tell(message: string) {
      this.noticeTimer?.remove()
      this.notice = message
      this.renderHud()
      this.noticeTimer = this.time.delayedCall(2400, () => {
        this.notice = ''
        this.renderHud()
      })
    }
    private render() {
      if (!this.loaded || disposed) return
      this.drawHighlights()
      this.drawUnits()
      this.renderHud()
    }
    private drawHighlights() {
      const g = this.highlights.clear(),
        d = this.draft
      if (d.kind === 'idle') return
      const map = this.state.battleMaps[this.battle.mapId]!
      const from = d.moveTo ?? this.battle.units[d.officerId]!.pos
      let tiles: Position[] = [],
        color = BLUE
      if (d.kind === 'unit' && !this.menu)
        tiles = reachableTiles(this.state, this.battle, d.officerId)
      if (d.kind === 'attack') {
        tiles = attackableTiles(map, from, effectiveTroopType(this.state, d.officerId))
        color = RED
      }
      if (d.kind === 'cast') {
        tiles = skillTargetTiles(map, from, d.skillId)
        color = 0x9b8750
      }
      for (const p of tiles) {
        g.fillStyle(color, 0.24).fillRect(p.x * TILE + 1, p.y * TILE + 1, TILE - 2, TILE - 2)
        g.lineStyle(1.4, color, 0.7).strokeRect(p.x * TILE + 1, p.y * TILE + 1, TILE - 2, TILE - 2)
      }
      if (d.kind === 'attack' || d.kind === 'cast') {
        for (const p of validTargets(this.state, this.battle, d))
          g.lineStyle(3, RED, 0.9).strokeCircle((p.x + 0.5) * TILE, (p.y + 0.5) * TILE, 27)
      }
      if (d.moveTo) {
        const path = movementPath(this.state, this.battle, d.officerId, d.moveTo)
        g.lineStyle(2.5, 0xf9f1d8, 0.95)
        if (path.length) {
          g.beginPath()
          const a = center(path[0]!)
          g.moveTo(a.x, a.y)
          for (const p of path.slice(1)) {
            const c = center(p)
            g.lineTo(c.x, c.y)
          }
          g.strokePath()
        }
      }
    }
    private drawUnits() {
      this.units.removeAll(true)
      this.figures.clear()
      for (const u of Object.values(this.battle.units)) {
        if (u.status === 'dead') continue
        const pos =
          this.preview && this.draft.kind !== 'idle' && this.draft.officerId === u.officerId
            ? this.preview
            : u.pos
        const c = center(pos),
          color = u.side === 'player' ? BLUE : RED
        const figure = this.add.container(c.x, c.y)
        figure.add(this.add.ellipse(0, 18, 40, 15, color, 0.26))
        const sprite = this.add
          .image(0, -5, 'battle-units', SPRITE[effectiveTroopType(this.state, u.officerId)])
          .setDisplaySize(77, 77)
          .setFlipX(this.facings.get(u.officerId) ?? u.side === 'opponent')
        figure.add(sprite)
        const flag = this.add.graphics().lineStyle(1.5, INK).lineBetween(-22, -36, -22, 5)
        flag.fillStyle(color).fillTriangle(-22, -36, -1, -31, -22, -22)
        figure.add(flag)
        if (u.acted) sprite.setAlpha(0.48)
        const name = this.state.officers[u.officerId]?.name ?? String(u.officerId)
        const commander =
          u.officerId === this.battle.attackerCommanderId ||
          u.officerId === this.battle.defenderCommanderId
        const label = this.add
          .text(0, 33, `${commander ? '◆' : ''}${name} ${u.troops}`, {
            fontFamily: 'serif',
            fontSize: 13,
            color: '#35352c',
            backgroundColor: '#eee5cbd9',
            padding: { x: 3, y: 2 },
          })
          .setOrigin(0.5)
        figure.add(label)
        if (u.status !== 'normal')
          figure.add(
            this.add
              .text(23, -24, BATTLE_STATUS_LABEL[u.status], {
                fontSize: 12,
                color: '#9e4938',
                backgroundColor: '#f5ecd4',
              })
              .setOrigin(0.5)
          )
        if (this.selected === u.officerId)
          figure.add(this.add.rectangle(0, 0, TILE - 6, TILE - 6).setStrokeStyle(2.5, 0xc09b4e))
        this.figures.set(u.officerId, figure)
        this.units.add(figure)
      }
    }
    private renderHud() {
      if (!this.loaded || disposed) return
      const d = this.draft
      const p = d.kind !== 'idle' ? (d.moveTo ?? this.battle.units[d.officerId]!.pos) : this.tile
      const c = p ? center(p) : { x: 0, y: 0 }
      const hint = this.busy
        ? '军阵演进中…'
        : d.kind === 'unit'
          ? this.menu
            ? '请选择行动；取消可退回原位'
            : '点选高亮格移动，点原地展开军令'
          : d.kind === 'attack'
            ? '选择范围内敌军 · 返回可更换行动'
            : d.kind === 'cast'
              ? `选择「${SKILL_DEFS[d.skillId]!.name}」目标`
              : ''
      this.hud.render({
        game: this.state,
        battle: this.battle,
        draft: d,
        selected: this.selected,
        tile: this.tile,
        menu: this.menu,
        modal: this.modal,
        skillPage: this.skillPage,
        busy: this.busy,
        hint,
        notice: this.notice,
        anchor: {
          x: this.world.x + c.x * this.world.scaleX,
          y: this.world.y + c.y * this.world.scaleY,
        },
        settings: this.settings,
      })
    }
  }
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: mount,
    backgroundColor: '#eee5ce',
    scale: { mode: Phaser.Scale.RESIZE, width: host.clientWidth, height: host.clientHeight },
    scene: BattleScene,
    render: { antialias: true, roundPixels: false },
    input: { activePointers: 3, mouse: { preventDefaultWheel: true }, touch: { capture: true } },
  })
  return {
    destroy() {
      disposed = true
      shutdown()
      game.destroy(true)
      mount.remove()
    },
  }
}
