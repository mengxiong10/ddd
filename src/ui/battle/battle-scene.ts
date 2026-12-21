import Phaser from 'phaser'
import {
  SKILL_DEFS,
  type BattleAction,
  type Game,
  type Action,
  type DispatchResult,
  type BattleDayEvent,
  type BattleState,
  type BattleStepEvent,
  type GameState,
  type OfficerId,
  type Position,
} from '../../core'
import { BATTLE_ART, SHANHE_ART, PORTRAIT_TILE, officerPortrait } from '../assets/registry'
import { BATTLE_STATUS_LABEL, WEATHER_LABEL } from '../labels'
import { reasonText } from '../feedback/messages'
import { canvasScale, canvasSize, canvasPoint, syncCanvasSize } from '../phaser-viewport'
import { clampMapZoom, mapCoverScale, wheelZoomFactor } from '../map-zoom'
import {
  actToBattleAction,
  restAction,
  toAttack,
  toCast,
  toPickSkill,
  type ActDraft,
} from './act-draft'
import { backDraft, selectableReason, type BattleModal } from './battle-presentation'
import { BattleHud, skillVisual, type BattleSettings } from './battle-hud'
import { createTerrainTexture, TILE } from './battle-terrain'

const INK = 0x5b5541,
  BLUE = 0x668391,
  RED = 0xa15f48
const SPRITE = { infantry: 0, cavalry: 1, archer: 2, navy: 3, mystic: 4, elite: 5 }
const same = (a: Position, b: Position) => a.x === b.x && a.y === b.y
const center = (p: Position) => ({ x: (p.x + 0.5) * TILE, y: (p.y + 0.5) * TILE })
const SETTINGS_KEY = 'shanhe-battle-presentation'
const FLOAT_DURATION = 1100
const SELECTION_PULSE_DURATION = 1000
function readSettings(): BattleSettings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')
    return {
      fast: s.fast === true,
      watchEnemyMovement: (s.watchEnemyMovement ?? s.watchEnemy) !== false,
    }
  } catch {
    return { fast: false, watchEnemyMovement: true }
  }
}

/** 场景只持交互和演出快照。每次规则变化只经 SDK dispatch，非战斗结果交客户端消息流程。 */
export function createBattleScene(
  host: HTMLElement,
  sdk: Game,
  dispatch: (action: Action) => DispatchResult,
  onError: () => void,
  onReady: () => void = () => {}
) {
  const mount = document.createElement('div')
  Object.assign(mount.style, { position: 'absolute', inset: '0' })
  host.append(mount)
  let shutdown = () => {}
  let disposed = false
  let handling = false
  let loadFailed = false

  class BattleScene extends Phaser.Scene {
    private state: GameState = sdk.getSnapshot()
    private battle: BattleState = this.state.activeBattle!
    private world!: Phaser.GameObjects.Container
    private route!: Phaser.GameObjects.Graphics
    private markers!: Phaser.GameObjects.Container
    private mapMarks: Phaser.GameObjects.Graphics[] = []
    private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    private units!: Phaser.GameObjects.Container
    private effects!: Phaser.GameObjects.Container
    private figures = new Map<OfficerId, Phaser.GameObjects.Container>()
    private facings = new Map<OfficerId, boolean>()
    private hud!: BattleHud
    private draft: ActDraft = { kind: 'idle' }
    private selected: OfficerId | null = null
    private selectionPulse: Phaser.Tweens.Tween | null = null
    private tile: Position | null = null
    private menu = false
    private modal: BattleModal = null
    private modalBack: BattleModal = null
    private rosterSide: 'player' | 'opponent' = 'player'
    private detailId: OfficerId | null = null
    private reportPage = 0
    private resuming = false
    private skillPage = 0
    private busy = false
    private skip = false
    private preview: Position | null = null
    private notice = ''
    private endReason = this.battle.outcome
      ? this.battle.playerProvisions <= 0
        ? '我军的粮食消耗完了。'
        : this.battle.opponentProvisions <= 0
          ? '敌军的粮食消耗完了。'
          : ''
      : ''
    private noticeTimer?: Phaser.Time.TimerEvent
    private settings = readSettings()
    private down: Position | null = null
    private dragged = false
    private pinchDistance: number | null = null
    private pending = new Set<() => void>()
    private maskShape!: Phaser.GameObjects.Graphics
    private baseScale = 0.5
    private loaded = false
    private unsubscribe?: () => void

    preload() {
      this.load.font('Shanhe UI Serif', SHANHE_ART.uiSerif, 'woff2', { weight: '400 700' })
      this.load.svg('ui-panel-frame', SHANHE_ART.panelFrame)
      this.load.svg('ui-command-frame', SHANHE_ART.commandFrame, { width: 68, height: 68 })
      this.load.svg('ui-menu-cloud', SHANHE_ART.menuCloud)
      for (const [terrain, path] of Object.entries(BATTLE_ART.terrain)) {
        this.load.image(`battle-${terrain}`, path)
      }
      this.load.json('battle-river-index', BATTLE_ART.riverIndex)
      this.load.json('battle-mountain-index', BATTLE_ART.mountainIndex)
      this.load.spritesheet('battle-units', BATTLE_ART.units, { frameWidth: 256, frameHeight: 256 })
      const loadedPortraits = new Set<string>()
      for (const u of Object.values(this.battle.units)) {
        const portrait = officerPortrait(u.officerId)
        if (!portrait || loadedPortraits.has(portrait.key)) continue
        loadedPortraits.add(portrait.key)
        this.load.spritesheet(portrait.key, portrait.image, {
          frameWidth: PORTRAIT_TILE,
          frameHeight: PORTRAIT_TILE,
        })
      }
      this.load.on('loaderror', () => {
        if (disposed || loadFailed) return
        loadFailed = true
        onError()
      })
    }
    create() {
      if (disposed || loadFailed) return
      shutdown = () => this.events.emit('shutdown')
      this.world = this.add.container(0, 0)
      const map = this.state.battleMaps[this.battle.mapId]!
      this.world.add(this.add.image(0, 0, createTerrainTexture(this, map)).setOrigin(0))
      this.route = this.add.graphics()
      this.units = this.add.container(0, 0)
      this.effects = this.add.container(0, 0)
      this.markers = this.add.container(0, 0)
      this.world.add([this.route, this.units, this.markers, this.effects])
      this.maskShape = this.add.graphics()
      this.world.setMask(this.maskShape.createGeometryMask())
      this.hud = new BattleHud(this, { command: (c, v) => this.command(c, v) })
      this.loaded = true
      const commander = this.commander('player')
      if (commander && !this.battle.outcome) {
        this.selected = commander.officerId
        this.tile = commander.pos
      }
      this.layout(true)
      this.input.addPointer(1)
      this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.pointerDown(p))
      this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.pointerMove(p))
      this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.pointerUp(p))
      this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.pointerUp(p, true))
      this.input.on(
        'wheel',
        (p: Phaser.Input.Pointer, _objects: unknown[], _dx: number, dy: number) => {
          if (this.modal === 'overview') this.hud.scrollRoster(p, dy)
          else if (this.hud.scrollSkills(p, dy)) return
          else if (!this.modal && !this.battle.outcome && this.isOnMap(canvasPoint(this, p).y))
            this.zoom(wheelZoomFactor(dy))
        }
      )
      this.input.keyboard?.on('keydown-ESC', () => this.command('back'))
      this.scale.on('resize', () => this.layout(false))
      this.unsubscribe = sdk.subscribe(() => {
        const next = sdk.getSnapshot()
        if (!handling && next.activeBattle && !this.busy) {
          this.state = next
          this.battle = next.activeBattle
          this.render()
        }
      })
      this.events.once('shutdown', () => {
        this.unsubscribe?.()
        for (const resolve of this.pending) resolve()
        this.pending.clear()
      })
      this.render()
      // 画布完成首帧后才允许经营地图切换到战场。
      this.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
        if (!disposed) onReady()
      })
    }
    private layout(reset: boolean) {
      if (!this.loaded) return
      this.cameras.main.setOrigin(0, 0).setZoom(1 / this.scale.zoom)
      const { width } = canvasSize(this)
      const top = this.hud.mapTop
      const height = this.hud.mapBottom - top
      this.maskShape
        .clear()
        .fillStyle(0xffffff)
        .fillRect(0, 0, width, this.hud.mapBottom)
        .setVisible(false)
      const relativeZoom = reset ? 1 : this.world.scaleX / this.baseScale
      const cover = this.coverScale()
      const initialScale = Math.max(0.5, Math.min(width / (12 * TILE), height / (7 * TILE)))
      this.baseScale = clampMapZoom(initialScale, cover)
      this.world.setScale(clampMapZoom(this.baseScale * relativeZoom, cover))
      const selected = this.selected === null ? undefined : this.battle.units[this.selected]
      if (selected) this.focus(this.preview ?? selected.pos)
      else this.home()
      this.clampView()
      this.renderHud()
    }
    private coverScale() {
      const map = this.state.battleMaps[this.battle.mapId]!
      return mapCoverScale(
        canvasSize(this).width,
        this.hud.mapBottom - this.hud.mapTop,
        map.width * TILE,
        map.height * TILE
      )
    }
    private clampView() {
      const map = this.state.battleMaps[this.battle.mapId]!
      const w = canvasSize(this).width,
        top = this.hud.mapTop,
        bottom = this.hud.mapBottom
      const mapW = map.width * TILE * this.world.scaleX,
        mapH = map.height * TILE * this.world.scaleY
      this.world.x = mapW < w ? (w - mapW) / 2 : Phaser.Math.Clamp(this.world.x, w - mapW, 0)
      this.world.y =
        mapH < bottom - top
          ? (top + bottom - mapH) / 2
          : Phaser.Math.Clamp(this.world.y, bottom - mapH, top)
    }
    private commander(side: 'player' | 'opponent') {
      const playerAttacks = this.battle.mode === 'attack'
      const id =
        (side === 'player') === playerAttacks
          ? this.battle.attackerCommanderId
          : this.battle.defenderCommanderId
      const commander = this.battle.units[id]
      if (commander && commander.status !== 'dead') return commander
      return Object.values(this.battle.units).find((u) => u.side === side && u.status !== 'dead')
    }
    private home() {
      const unit = this.commander('player')
      if (unit) this.focus(unit.pos)
    }
    private focus(p: Position) {
      const c = center(p)
      this.world.x = canvasSize(this).width / 2 - c.x * this.world.scaleX
      this.world.y = (this.hud.mapTop + this.hud.mapBottom) / 2 - c.y * this.world.scaleY
      this.clampView()
    }
    private zoom(factor: number) {
      const scale = clampMapZoom(this.world.scaleX * factor, this.coverScale())
      if (scale === this.world.scaleX) return
      const ratio = scale / this.world.scaleX
      const x = canvasSize(this).width / 2,
        y = (this.hud.mapTop + this.hud.mapBottom) / 2
      this.world.x = x - (x - this.world.x) * ratio
      this.world.y = y - (y - this.world.y) * ratio
      this.world.setScale(scale)
      this.clampView()
      this.renderHud()
    }
    private isOnMap(y: number) {
      return y >= this.hud.controlsBottom && y < this.hud.mapBottom
    }
    private pointerDown(p: Phaser.Input.Pointer) {
      const point = canvasPoint(this, p)
      if (this.modal || this.battle.outcome || !this.isOnMap(point.y)) return
      this.down = { x: point.x, y: point.y }
      this.dragged = false
      this.pinchDistance = this.input.pointer1.isDown && this.input.pointer2.isDown ? 0 : null
    }
    private pointerMove(p: Phaser.Input.Pointer) {
      const point = canvasPoint(this, p)
      this.hud.moveSkillPointer(p)
      if (this.modal === 'overview') this.hud.moveRosterPointer(p)
      if (!this.down || !p.isDown || this.modal || this.battle.outcome) return
      const a = this.input.pointer1,
        b = this.input.pointer2
      if (a.isDown && b.isDown) {
        const distance = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
        if (this.pinchDistance && distance > 0) this.zoom(distance / this.pinchDistance)
        this.pinchDistance = distance
        return
      }
      if (this.pinchDistance !== null) return
      if (Math.hypot(point.x - this.down.x, point.y - this.down.y) > 8) this.dragged = true
      if (this.dragged) {
        this.world.x += point.x - canvasPoint(this, p.prevPosition).x
        this.world.y += point.y - canvasPoint(this, p.prevPosition).y
        this.clampView()
        this.renderHud()
      }
    }
    private pointerUp(p: Phaser.Input.Pointer, outside = false) {
      const point = canvasPoint(this, p)
      this.hud.releaseSkillPointer()
      if (this.modal === 'overview') this.hud.releaseRosterPointer(p, outside)
      const down = this.down
      const wasPinch = this.pinchDistance !== null
      this.pinchDistance = null
      const remaining = [this.input.pointer1, this.input.pointer2].find((pointer) => pointer.isDown)
      if (wasPinch && remaining) {
        this.down = canvasPoint(this, remaining)
        this.dragged = true
        return
      }
      this.down = null
      if (
        outside ||
        !down ||
        this.dragged ||
        wasPinch ||
        this.busy ||
        this.modal ||
        this.battle.outcome
      )
        return
      if (!this.isOnMap(point.y)) return
      if (this.menu) {
        this.cancel()
        this.render()
        return
      }
      const pos = {
        x: Math.floor((point.x - this.world.x) / this.world.scaleX / TILE),
        y: Math.floor((point.y - this.world.y) / this.world.scaleY / TILE),
      }
      const map = this.state.battleMaps[this.battle.mapId]!
      if (pos.x < 0 || pos.y < 0 || pos.x >= map.width || pos.y >= map.height) return
      this.pick(pos)
    }
    private pick(p: Position) {
      if (this.menu) return
      if (this.draft.kind === 'attack' || this.draft.kind === 'cast') {
        const origin = this.draft.moveTo ?? this.battle.units[this.draft.officerId]!.pos
        if (same(p, origin)) {
          this.draft =
            this.draft.moveTo === undefined
              ? { kind: 'unit', officerId: this.draft.officerId }
              : { kind: 'unit', officerId: this.draft.officerId, moveTo: this.draft.moveTo }
          this.menu = true
          this.render()
          return
        }
        const action = actToBattleAction(this.draft, p)
        if (action) void this.execute(action)
        return
      }
      const u = sdk.query.unitAt(this.battle, p)
      this.tile = p
      if (this.draft.kind === 'unit') {
        const reach = sdk.query.reachableTiles(this.battle, this.draft.officerId)
        if (reach.some((q) => same(q, p))) {
          void this.previewMove(p)
          return
        }
      }
      if (u) {
        this.selected = u.officerId
        const check = selectableReason(sdk, this.battle, u.officerId)
        if (check.ok) {
          this.preview = null
          this.draft = { kind: 'unit', officerId: u.officerId }
          this.menu = false
        } else {
          if (this.draft.kind !== 'idle') this.cancel()
          if (u.side === 'player' && check.reason) this.tell(reasonText(check.reason))
        }
      } else if (this.draft.kind === 'unit') {
        this.tell('无法到达该处，请选择箭头所标落点')
      }
      if (!u && this.draft.kind === 'idle') this.selected = null
      this.render()
    }
    private async previewMove(to: Position) {
      if (this.draft.kind === 'idle') return
      const id = this.draft.officerId
      const path = sdk.query.movementPath(this.battle, id, to)
      this.busy = true
      this.skip = false
      this.markers.removeAll(true)
      this.mapMarks = []
      this.route.clear()
      this.renderHud()
      await this.walk(id, path, !this.reducedMotion.matches)
      if (disposed) return
      this.preview = to
      this.draft = { kind: 'unit', officerId: id, moveTo: to }
      this.menu = true
      this.finishPlayback()
    }
    private cancel() {
      this.draft = { kind: 'idle' }
      this.preview = null
      this.menu = false
      this.skillPage = 0
    }
    private command(c: string, value?: number) {
      if (c === 'skip') {
        if (!this.busy) return
        this.skip = true
        this.tweens.killAll()
        this.effects.removeAll(true)
        for (const resolve of [...this.pending]) resolve()
        return
      }
      if (c === 'home' && !this.modal && !this.battle.outcome) {
        this.home()
        this.renderHud()
        return
      }
      if (this.busy) return
      if (this.battle.outcome) {
        if (c === 'reportPage' && value !== undefined) {
          this.reportPage = value
          this.renderHud()
          return
        }
        if (c === 'resume' && !this.resuming) {
          this.resuming = true
          const result = dispatch({ type: 'resumeMonth' })
          if (!result.ok) {
            this.resuming = false
            this.tell(reasonText(result.reason!))
          }
        }
        return
      }
      switch (c) {
        case 'back':
          if (this.modal) this.closeModal()
          else {
            this.draft = backDraft(this.draft)
            this.menu = this.draft.kind !== 'idle'
            if (this.draft.kind === 'idle') this.preview = null
          }
          break
        case 'close':
          this.closeModal()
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
        case 'skillScroll':
          this.skillPage = value ?? this.skillPage
          break
        case 'rest': {
          const a = restAction(this.draft)
          if (a) void this.execute(a)
          break
        }
        case 'overview':
          this.rosterSide = 'player'
          this.hud.resetRosterScroll()
          this.modal = c
          break
        case 'rosterPlayer':
        case 'rosterEnemy':
          this.rosterSide = c === 'rosterPlayer' ? 'player' : 'opponent'
          break
        case 'rosterDetail':
        case 'detail':
          this.detailId = value ?? null
          this.modalBack = this.modal
          this.modal = 'detail'
          break
        case 'settings':
        case 'retreat':
        case 'weather':
          this.modalBack = this.modal
          this.modal = c
          break
        case 'endDay':
          if (this.readyCount()) {
            this.modal = 'endDay'
            break
          }
          void this.execute({ type: 'endDay' })
          break
        case 'confirmEndDay': {
          void this.execute({ type: 'endDay' })
          break
        }
        case 'confirmRetreat':
          void this.execute({ type: 'retreat' })
          break
        case 'fast':
        case 'watchEnemyMovement':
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
    private readyCount() {
      return sdk.query
        .aliveUnits(this.battle)
        .filter((u) => selectableReason(sdk, this.battle, u.officerId).ok).length
    }
    private closeModal() {
      this.modal = this.modalBack
      this.modalBack = null
    }
    private async execute(action: BattleAction) {
      handling = true
      const result = dispatch({ type: 'battle', action })
      handling = false
      if (!result.ok) {
        this.tell(reasonText(result.reason!))
        return
      }
      const previewed = this.preview !== null && action.type === 'act'
      this.noticeTimer?.remove()
      this.busy = true
      this.skip = false
      this.modal = null
      this.modalBack = null
      this.menu = false
      this.notice = ''
      this.state = sdk.getSnapshot()
      const ending = result.events.find((e) => e.kind === 'battle-ended')
      this.endReason =
        ending?.kind === 'battle-ended'
          ? (
              {
                'player-food': '我军的粮食消耗完了。',
                'opponent-food': '敌军的粮食消耗完了。',
                timeout: '进攻方超过战斗期限。',
                retreat: '我军已撤退。',
                field: '',
              } as const
            )[ending.reason]
          : ''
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
      if (disposed) return
      this.battle = this.state.activeBattle!
      this.finishPlayback()
    }
    private finishPlayback() {
      this.busy = false
      this.skip = false
      this.notice = ''
      this.effects.removeAll(true)
      this.render()
    }
    private async playStep(step: BattleStepEvent, previewed: boolean) {
      const { action, before, after } = step
      const actor = before.units[action.officerId]!
      this.battle = before
      if (this.skip) {
        this.battle = after
        this.render()
        const from = action.moveTo ?? actor.pos
        const target = action.terminal.kind === 'rest' ? from : (action.terminal.target ?? from)
        await this.playChanges(before, after, actor.officerId, target, false)
        return
      }

      const from = action.moveTo ?? actor.pos
      const term = action.terminal
      const target = term.kind === 'rest' ? from : (term.target ?? from)
      const name = this.state.officers[actor.officerId]?.name ?? ''
      this.notice = ''
      this.render()
      if (previewed) await this.walk(actor.officerId, [from], false)
      else
        await this.walk(
          actor.officerId,
          step.path,
          actor.side === 'player' || this.settings.watchEnemyMovement
        )
      if (disposed) return
      if (step.siegeHits?.length && !this.skip) {
        await this.playChanges(before, step.siegeHits[0]!.before, actor.officerId, target)
        for (const hit of step.siegeHits) {
          if (disposed || this.skip) break
          this.battle = hit.before
          this.render()
          const attacker = hit.before.units[hit.attackerId]!
          await this.strike(
            attacker.pos,
            target,
            sdk.query.effectiveTroopType(hit.attackerId) === 'archer'
          )
          await this.playChanges(hit.before, hit.after, hit.attackerId, target)
        }
        this.battle = after
        this.render()
        return
      }
      if (!this.skip) {
        if (term.kind === 'cast') {
          const skill = SKILL_DEFS[term.skillId]!
          this.notice = `${name} · ${skill.name}${step.castSuccess ? '' : '未能奏效'}`
          this.renderHud()
          if (step.castSuccess) await this.spell(from, target, term.skillId)
        } else if (term.kind === 'attack') {
          await this.strike(
            from,
            target,
            sdk.query.effectiveTroopType(actor.officerId) === 'archer'
          )
        }
      }
      if (disposed) return
      await this.playChanges(before, after, actor.officerId, target)
      if (disposed) return
      this.battle = after
      this.render()
    }
    private async playChanges(
      before: BattleState,
      after: BattleState,
      actorId?: OfficerId,
      target?: Position,
      animate = true
    ) {
      if (this.skip) return
      const units = Object.values(after.units)
      let showNumbers = false
      for (const u of units) {
        const prior = before.units[u.officerId]!
        const delta = u.troops - prior.troops
        if (delta) {
          this.float(u.pos, `${delta > 0 ? '+' : ''}${delta}`, delta > 0 ? '#496c57' : '#9e4938', 0)
          showNumbers = true
        }
        const mp = u.mp - prior.mp
        if (u.officerId === actorId && mp) {
          this.float(u.pos, `计谋值 ${mp > 0 ? '+' : ''}${mp}`, '#526e79', delta ? 30 : 0)
          showNumbers = true
        }
      }
      if (target) {
        const food = [
          ['我军', before.playerProvisions - after.playerProvisions],
          ['敌军', before.opponentProvisions - after.opponentProvisions],
        ] as const
        for (const [i, [side, lost]] of food.entries()) {
          if (lost <= 0) continue
          this.float(target, `${side}粮 -${lost}`, '#9e4938', 40 + i * 30)
          showNumbers = true
        }
      }
      if (showNumbers) await this.pause(FLOAT_DURATION)
      if (disposed || this.skip) return

      const animations: Promise<void>[] = []
      for (const u of units) {
        const prior = before.units[u.officerId]!
        if (u.status !== prior.status) {
          const status = u.status === 'normal' ? '恢复正常' : BATTLE_STATUS_LABEL[u.status]
          this.float(u.pos, status, u.status === 'normal' ? '#526e79' : '#9e4938', 8)
          const figure = this.figures.get(u.officerId)
          if (animate && u.status === 'dead' && figure) {
            const flag = figure.getByName('unit-flag')
            if (flag && !this.reducedMotion.matches)
              animations.push(this.motion(flag, { angle: 80, y: 20 }, 300))
            animations.push(this.motion(figure, { alpha: 0, y: figure.y + 10 }, 420))
          } else if (animate && u.status === 'normal') animations.push(this.unitPulse(u.pos))
        }
        if (u.level > prior.level) {
          this.float(u.pos, `升至 ${u.level} 级`, '#8b662b', 30)
          if (animate) animations.push(this.unitPulse(u.pos))
        } else if (u.experience > prior.experience)
          this.float(u.pos, `经验 +${u.experience - prior.experience}`, '#8b662b', 30)
      }
      const weather = before.weather !== after.weather && actorId !== undefined
      const revealed =
        before.intelRevealDay !== after.intelRevealDay &&
        after.intelRevealDay === after.day &&
        actorId !== undefined
      if (weather) this.notice = `天气转为${WEATHER_LABEL[after.weather]}`
      if (revealed) this.notice = `谍报 · 敌军粮草 ${after.opponentProvisions}`
      if (weather || revealed) this.renderHud()
      const changed = units.some((u) => {
        const prior = before.units[u.officerId]!
        return u.status !== prior.status || u.level > prior.level || u.experience > prior.experience
      })
      if (changed || weather || revealed || (!showNumbers && actorId !== undefined))
        animations.push(this.pause(changed ? FLOAT_DURATION : 390))
      await Promise.all(animations)
      if (disposed || this.skip) return
    }
    private async unitPulse(pos: Position) {
      const point = center(pos)
      const ring = this.add.circle(point.x, point.y, 14).setStrokeStyle(2, 0xb18b43, 0.85)
      this.effects.add(ring)
      await this.motion(ring, { scaleX: 2.4, scaleY: 2.4, alpha: 0 }, 420)
      if (ring.scene) ring.destroy()
    }
    private async playDay(step: BattleDayEvent) {
      const { before, after } = step
      if (this.skip) return
      this.battle = before
      this.notice = `我军耗粮 ${before.playerProvisions - after.playerProvisions}`
      this.render()
      await this.pause(370)
      if (disposed || this.skip) return
      this.notice = `第 ${after.day} 日 · ${WEATHER_LABEL[after.weather]}`
      this.renderHud()
      await this.pause(450)
      if (disposed || this.skip) return
      await this.playChanges(before, after)
    }
    private point(p: Position): [number, number] {
      const c = center(p)
      return [c.x, c.y]
    }
    private async walk(id: number, path: readonly Position[], animate: boolean) {
      const figure = this.figures.get(id)
      if (!figure || !path.length) return
      const raft = figure.getByName('raft') as Phaser.GameObjects.Graphics
      const shadow = figure.getByName('shadow') as Phaser.GameObjects.Ellipse
      const updateRaft = (pos: Position) => {
        const water =
          sdk.query.terrainAt(this.state.battleMaps[this.battle.mapId]!, pos) === 'river'
        raft.setVisible(water)
        shadow.setVisible(!water)
      }
      const finish = () => {
        const end = path[path.length - 1]!
        figure.setPosition(...this.point(end))
        updateRaft(end)
      }
      if (!animate || this.skip) {
        finish()
        return
      }
      const image = figure.getByName('unit-sprite') as Phaser.GameObjects.Image
      const flag = figure.getByName('unit-flag') as Phaser.GameObjects.Graphics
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
            finish()
            return
          }
          if (p.x !== figure.x) this.facings.set(id, p.x < figure.x)
          image.setFlipX(this.facings.get(id) ?? image.flipX)
          this.positionFlag(flag, image.flipX)
          await this.motion(figure, { x: p.x, y: p.y }, this.settings.fast ? 55 : 110)
          if (!disposed) updateRaft(path[i]!)
        }
        if (this.skip && !disposed) finish()
      } finally {
        if (!bob.isDestroyed()) bob.stop()
        if (image.scene) image.setY(baseY)
      }
    }
    private async strike(from: Position, to: Position, ranged: boolean) {
      const a = center(from),
        b = center(to),
        effectScale = Math.max(1, 1 / this.world.scaleX)
      if (ranged) {
        const arrow = this.add
          .rectangle(a.x, a.y, 23, 3, INK)
          .setRotation(Math.atan2(b.y - a.y, b.x - a.x))
          .setScale(effectScale)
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
        if (disposed || this.skip) return
        const slash = this.add
          .text(b.x, b.y - 12, '╱', { fontSize: 62, color: '#9e4938', fontFamily: 'serif' })
          .setOrigin(0.5)
          .setScale(effectScale)
        this.effects.add(slash)
        await this.motion(
          slash,
          { alpha: 0, scaleX: 1.4 * effectScale, scaleY: 1.4 * effectScale },
          260
        )
        slash.destroy()
      }
      if (disposed || this.skip) return
      const defender = [...this.figures.values()].find(
        (f) => Math.abs(f.x - b.x) < 1 && Math.abs(f.y - b.y) < 1
      )
      if (defender && !this.reducedMotion.matches) {
        const angle = Math.atan2(b.y - a.y, b.x - a.x)
        await this.motion(
          defender,
          { x: b.x + Math.cos(angle) * 9, y: b.y + Math.sin(angle) * 9 },
          70
        )
        await this.motion(defender, { x: b.x, y: b.y }, 100)
        if (disposed || this.skip) return
      }
      const ring = this.add.circle(b.x, b.y, 10).setStrokeStyle(3, RED, 0.8).setScale(effectScale)
      this.effects.add(ring)
      await this.motion(
        ring,
        { scaleX: 2.8 * effectScale, scaleY: 2.8 * effectScale, alpha: 0 },
        180
      )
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
        b = center(to),
        effectScale = Math.max(1, 1 / this.world.scaleX)
      if (!same(from, to)) {
        const orb = this.add.circle(a.x, a.y, 8, color, 0.8).setScale(effectScale)
        this.effects.add(orb)
        await this.motion(orb, { x: b.x, y: b.y }, 210)
        orb.destroy()
      }
      if (disposed || this.skip) return
      if (!this.reducedMotion.matches) {
        for (let i = 0; i < 6; i++) {
          const angle = (i * Math.PI) / 3
          const rise = family === 'fire' || family === 'heal'
          const spark = this.add.ellipse(
            b.x + (rise ? i * 7 - 18 : 0),
            b.y + 10,
            family === 'water' ? 13 : 5,
            family === 'fire' ? 15 : 6,
            color,
            0.95
          )
          this.effects.add(spark)
          this.tweens.add({
            targets: spark,
            x: spark.x + (rise ? 0 : Math.cos(angle) * 36),
            y:
              spark.y +
              (rise ? -30 - (i % 3) * 12 : Math.sin(angle) * (family === 'water' ? 14 : 36)),
            alpha: 0,
            duration: 380,
            ease: 'Sine.easeOut',
            onComplete: () => spark.destroy(),
          })
        }
      }
      const ring = this.add
        .circle(b.x, b.y, 9, color, 0.25)
        .setStrokeStyle(2, color)
        .setScale(effectScale)
      this.effects.add(ring)
      await this.motion(
        ring,
        {
          scaleX: (family === 'wind' ? 5 : 3.5) * effectScale,
          scaleY: (family === 'water' ? 2 : 3.5) * effectScale,
          alpha: 0,
        },
        420
      )
      ring.destroy()
    }
    private float(p: Position, message: string, color: string, offset = 0) {
      const c = center(p)
      const scale = this.world.scaleX
      const speed = this.settings.fast ? 0.65 : 1
      const text = this.add
        .text(c.x, c.y - (25 + offset) / scale, message, {
          fontFamily: 'serif',
          fontSize: 22,
          color,
          stroke: '#f7efd9',
          strokeThickness: 3,
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setScale(1 / scale)
      this.effects.add(text)
      this.tweens.add({
        targets: text,
        y: text.y - 24 / scale,
        alpha: 0,
        delay: 600 * speed,
        duration: (FLOAT_DURATION - 600) * speed,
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
      if (disposed || this.skip) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const done = () => {
          this.pending.delete(done)
          resolve()
        }
        this.pending.add(done)
        this.tweens.add({
          targets: target,
          ...props,
          duration: ms,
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
      this.drawMapMarks()
      this.drawUnits()
      this.renderHud()
    }
    private drawMapMarks() {
      this.markers.removeAll(true)
      this.mapMarks = []
      const route = this.route.clear()
      const draft = this.draft
      if (draft.kind === 'idle') {
        const enemy = this.selected === null ? null : this.battle.units[this.selected]
        if (enemy?.side === 'opponent' && !this.busy && !this.battle.outcome) {
          const map = this.state.battleMaps[this.battle.mapId]!
          for (const p of sdk.query.attackableTiles(
            map,
            enemy.pos,
            sdk.query.effectiveTroopType(enemy.officerId)
          )) {
            const q = center(p)
            route.fillStyle(0xaf3d2e, 0.23).fillCircle(q.x, q.y, 26)
            route.lineStyle(2, 0x8b301f, 0.86).strokeCircle(q.x, q.y, 26)
          }
        }
        return
      }

      if (draft.kind === 'unit' && !this.menu) {
        for (const { position, previous } of sdk.query.movementDestinations(
          this.battle,
          draft.officerId
        )) {
          if (!previous) continue
          const angle = Math.atan2(position.y - previous.y, position.x - previous.x)
          const graphic = this.add.graphics()
          graphic.beginPath()
          graphic.moveTo(-15, -3)
          graphic.lineTo(1, -3)
          graphic.lineTo(1, -10)
          graphic.lineTo(15, 0)
          graphic.lineTo(1, 10)
          graphic.lineTo(1, 3)
          graphic.lineTo(-15, 3)
          graphic.closePath()
          graphic.fillStyle(0x44675e).fillPath().lineStyle(1.3, 0xf6edcf).strokePath()
          this.addMapMark(graphic, position, 'move', angle)
        }
      }
      if (draft.kind === 'attack' || draft.kind === 'cast') {
        const map = this.state.battleMaps[this.battle.mapId]!
        const from = draft.moveTo ?? this.battle.units[draft.officerId]!.pos
        const attack = draft.kind === 'attack'
        const tiles = attack
          ? sdk.query.attackableTiles(map, from, sdk.query.effectiveTroopType(draft.officerId))
          : sdk.query.skillTargetTiles(map, from, draft.skillId)
        const actor = this.battle.units[draft.officerId]!
        const valid = sdk.query.battleOptions(
          this.battle,
          draft,
          attack ? 'attack' : draft.skillId
        ).targets
        for (const tile of tiles) {
          const target = sdk.query.unitAt(this.battle, tile)
          if (!target || !valid.some((q) => same(q, tile))) {
            this.drawTargetMark(tile, draft.kind)
            continue
          }
          const point = center(tile)
          const ink = attack ? 0x952f21 : 0x285c5f
          route.lineStyle(4, ink).strokeEllipse(point.x, point.y + 15, 62, 32)
          const label = attack
            ? `−${sdk.query.computeDamage(this.state, map, actor, target, from)}`
            : '施计'
          this.markers.add(
            this.add
              .text(point.x, point.y - 25, label, {
                fontSize: '18px',
                fontStyle: 'bold',
                color: '#fff5d4',
                backgroundColor: attack ? '#952f21' : '#285c5f',
                padding: { x: 5, y: 1 },
                resolution: 2,
              })
              .setOrigin(0.5)
          )
        }
      }
      if (draft.moveTo) {
        const path = sdk.query.movementPath(this.battle, draft.officerId, draft.moveTo)
        if (path.length < 2) return
        route.lineStyle(2 / this.world.scaleX, 0x44675e, 0.75).beginPath()
        const start = center(path[0]!)
        route.moveTo(start.x, start.y)
        for (const tile of path.slice(1)) {
          const { x, y } = center(tile)
          route.lineTo(x, y)
        }
        route.strokePath()
      }
    }
    private addMapMark(
      graphic: Phaser.GameObjects.Graphics,
      tile: Position,
      kind: 'move' | 'attack' | 'cast',
      angle = 0
    ) {
      const { x, y } = center(tile)
      this.markers.add(graphic)
      graphic.setPosition(x, y).setRotation(angle)
      if (kind !== 'move') this.mapMarks.push(graphic)
    }
    private drawTargetMark(tile: Position, kind: 'attack' | 'cast') {
      const g = this.add.graphics()
      if (kind === 'cast') {
        g.lineStyle(1.5, 0xf6edcf).strokeCircle(0, 0, 9)
        g.lineStyle(2, 0x285c5f).strokeCircle(0, 0, 7)
        g.fillStyle(0x285c5f).fillCircle(0, 0, 2)
        this.addMapMark(g, tile, kind)
        return
      }
      for (const angle of [-Math.PI / 4, Math.PI / 4]) {
        g.save().rotateCanvas(angle)
        g.beginPath()
        g.moveTo(0, -14)
        g.lineTo(5, -4)
        g.lineTo(1.5, -6)
        g.lineTo(1.5, 9)
        g.lineTo(-1.5, 9)
        g.lineTo(-1.5, -6)
        g.lineTo(-5, -4)
        g.closePath()
        g.fillStyle(0xa64b38).fillPath().lineStyle(1.1, 0xf6edcf).strokePath()
        g.lineStyle(0.8, 0xedc991).lineBetween(0, -10, 0, -4)
        g.restore()
      }
      this.addMapMark(g, tile, kind)
    }
    update(time: number) {
      if (!this.loaded) return
      const still = this.reducedMotion.matches
      const wave = still ? 1 : (1 - Math.cos((time * Math.PI) / SELECTION_PULSE_DURATION)) / 2
      const size = Math.min(2.4, Math.max(1.4, 1 / this.world.scaleX))
      for (const graphic of this.mapMarks) {
        graphic.setScale(size).setAlpha(0.6 + wave * 0.4)
      }
    }
    private positionFlag(flag: Phaser.GameObjects.Graphics, flipped: boolean) {
      flag.setPosition(0, 0).setScale(flipped ? 1 : -1, 1)
    }
    private drawUnits() {
      this.selectionPulse?.remove()
      this.selectionPulse = null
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
        const selected = this.selected === u.officerId
        const halo = this.add.ellipse(
          0,
          18,
          selected ? 44 : 40,
          selected ? 19 : 15,
          selected ? 0xf2ad35 : color,
          selected ? 0.42 : 0.26
        )
        const water =
          sdk.query.terrainAt(this.state.battleMaps[this.battle.mapId]!, pos) === 'river'
        const raft = this.add
          .graphics()
          .setName('raft')
          .setVisible(water)
          .lineStyle(2, 0xf5edd1, 0.8)
          .strokeEllipse(0, 19, 64, 16)
        raft.fillStyle(0x604631).fillTriangle(-32, 12, 32, 12, 17, 23).fillRect(-18, 15, 36, 8)
        raft.lineStyle(3, 0xceaa6b).lineBetween(-28, 13, 28, 13)
        figure.add(raft)
        figure.add(
          this.add.ellipse(0, 17, 52, 12, 0x2c261a, 0.28).setName('shadow').setVisible(!water)
        )
        figure.add(halo)
        if (selected) {
          halo.setStrokeStyle(2, 0xb43f25, 0.95)
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            halo.setAlpha(0.45).setScale(0.82)
            this.selectionPulse = this.tweens.add({
              targets: halo,
              alpha: 1,
              scaleX: 1.18,
              scaleY: 1.18,
              duration: SELECTION_PULSE_DURATION,
              ease: 'Sine.easeInOut',
              yoyo: true,
              repeat: -1,
            })
          }
        }
        const flipped = this.facings.get(u.officerId) ?? u.side === 'opponent'
        const flag = this.add
          .graphics()
          .setName('unit-flag')
          .lineStyle(1.5, INK)
          .lineBetween(0, -45, 0, -23)
        flag.fillStyle(color).fillTriangle(0, -45, 20, -40, 0, -32)
        this.positionFlag(flag, flipped)
        figure.add(flag)
        const sprite = this.add
          .image(0, -5, 'battle-units', SPRITE[sdk.query.effectiveTroopType(u.officerId)])
          .setName('unit-sprite')
          .setDisplaySize(77, 77)
          .setFlipX(flipped)
        figure.add(sprite)
        if (u.acted) {
          sprite.setAlpha(0.84).setTint(0xbcbdb6)
          flag.setAlpha(0.65)
        }
        const name = this.state.officers[u.officerId]?.name ?? String(u.officerId)
        const commander =
          u.officerId === this.battle.attackerCommanderId ||
          u.officerId === this.battle.defenderCommanderId
        const label = this.add
          .text(0, 33, `${commander ? '◆' : ''}${name}`, {
            fontFamily: 'serif',
            fontSize: 15,
            fontStyle: 'bold',
            resolution: 2,
            color: u.side === 'player' ? '#183e50' : '#782718',
            stroke: '#f5ecd4',
            strokeThickness: 3,
            padding: { x: 3, y: 2 },
          })
          .setOrigin(0.5)
        figure.add(label)
        if (u.acted)
          figure.add(this.add.graphics().lineStyle(2, 0x554837, 0.85).lineBetween(-13, 22, 13, 22))
        if (u.status !== 'normal')
          figure.add(
            this.add
              .text(23, -24, BATTLE_STATUS_LABEL[u.status], {
                fontSize: 12,
                resolution: 2,
                color: '#9e4938',
                backgroundColor: '#f5ecd4',
              })
              .setOrigin(0.5)
          )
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
        ? ''
        : d.kind === 'unit'
          ? this.menu
            ? ''
            : '点选箭头移动，点原地展开军令'
          : d.kind === 'attack'
            ? '数字为预计损兵 · 点自身返回'
            : d.kind === 'cast'
              ? `选择「${SKILL_DEFS[d.skillId]!.name}」目标`
              : this.selected !== null && this.battle.units[this.selected]?.side === 'opponent'
                ? '敌将原地普攻范围'
                : ''
      this.hud.render({
        sdk,
        game: this.state,
        battle: this.battle,
        draft: d,
        tile: this.tile,
        infoOfficerId:
          this.busy && this.selected !== null
            ? this.selected
            : this.tile
              ? this.preview && d.kind !== 'idle' && same(this.tile, this.preview)
                ? d.officerId
                : (sdk.query.unitAt(this.battle, this.tile)?.officerId ?? null)
              : null,
        menu: this.menu,
        modal: this.modal,
        ready: this.busy || this.battle.outcome ? 0 : this.readyCount(),
        reportPage: this.reportPage,
        skillPage: this.skillPage,
        rosterSide: this.rosterSide,
        detailId: this.detailId,
        busy: this.busy,
        hint,
        notice: this.notice,
        endReason: this.endReason,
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
    scale: canvasScale(host),
    scene: BattleScene,
    render: { antialias: true, roundPixels: false },
    input: { activePointers: 3, mouse: { preventDefaultWheel: true }, touch: { capture: true } },
  })
  const syncSize = () => {
    if (!game.isBooted || disposed) return
    syncCanvasSize(game, mount)
  }
  const resizeObserver = new ResizeObserver(syncSize)
  resizeObserver.observe(mount)
  const onVisible = () => {
    if (document.visibilityState === 'visible') syncSize()
  }
  document.addEventListener('visibilitychange', onVisible)
  document.addEventListener('fullscreenchange', syncSize)
  window.addEventListener('resize', syncSize)
  return {
    destroy() {
      disposed = true
      resizeObserver.disconnect()
      document.removeEventListener('visibilitychange', onVisible)
      document.removeEventListener('fullscreenchange', syncSize)
      window.removeEventListener('resize', syncSize)
      shutdown()
      game.destroy(true)
      mount.remove()
    },
  }
}
