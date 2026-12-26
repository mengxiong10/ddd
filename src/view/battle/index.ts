import { drawMenu } from './menu'
import { drawBoard } from './board'
import { createEffects } from './effects'
import { drawBattleDialog, type BattleModal } from './dialog'
import { clear } from '../widgets/container'
import { drawHud } from './hud'
import {
  Assets,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Texture,
  Ticker,
  type FederatedPointerEvent,
  type Renderer,
} from 'pixi.js'
import {
  SKILL_DEFS,
  type BattleAction,
  type BattleState,
  type BattleStepEvent,
  type BattleDayEvent,
  type Game,
  type Position,
} from '../../core'
import { BATTLE_ART, SHANHE_ART } from '../assets/registry'
import { reasonText } from '../feedback/messages'
import type { ActDraft } from './act-draft'
import { resolveTap } from './selection'
import { clampMapZoom, mapCoverScale } from '../map-zoom'
import { createTerrainTexture, TILE } from './terrain'

export function createBattle(renderer: Renderer, game: Game, onResume: () => void) {
  const root = new Container(),
    world = new Container(),
    marks = new Graphics(),
    units = new Container(),
    hud = new Container(),
    overlay = new Container(),
    mask = new Graphics()
  root.eventMode = 'static'
  mask.eventMode = 'none'
  marks.eventMode = 'none'
  world.addChild(units, marks)
  root.addChild(world, mask, hud, overlay)
  world.mask = mask
  const rangeMarks = new Graphics()
  world.addChildAt(rangeMarks, 0)
  const initial = game.getSnapshot().activeBattle!
  const map = game.getSnapshot().battleMaps[initial.mapId]!
  let width = 1,
    height = 1,
    mapHeight = 1,
    zoom = 0.5,
    dead = false,
    sized = false,
    baseZoom = 1
  let draft: ActDraft = { kind: 'idle' },
    selected: number | null =
      initial.mode === 'attack' ? initial.attackerCommanderId : initial.defenderCommanderId
  let menu = false
  let modal: BattleModal | null = null,
    modalBack: BattleModal | null = null,
    notice = '',
    endReason = '',
    busy = false,
    resumed = false,
    skip = false
  let playback: BattleState | null = null,
    fast = false,
    watchEnemyMovement = true,
    skillOffset = 0,
    reportPage = 0
  let rosterSide: 'player' | 'opponent' = 'player'
  const rosterOffsets = { player: 0, opponent: 0 }
  const figures = new Map<number, Container>()
  let selectionHalo: Graphics | null = null
  const effects = createEffects(
    world,
    figures,
    () => width,
    () => zoom,
    () => (skip ? 0 : fast ? 0.55 : 1)
  )
  const { animate, changes, strike } = effects
  const focus = (p: Position) => {
    world.position.set(
      width / 2 - (p.x + 0.5) * TILE * zoom,
      mapHeight / 2 - (p.y + 0.5) * TILE * zoom
    )
    clamp()
  }
  const play = async (record: BattleStepEvent | BattleDayEvent, previewedMove?: Position) => {
    playback = record.before
    paint()
    if (record.kind === 'battle-day') {
      notice = `第${record.after.day}日 · 我军耗粮 ${record.before.playerProvisions - record.after.playerProvisions}`
      paint()
      await changes(record.before, record.after)
      playback = record.after
      paint()
      await animate(450, () => {})
      return
    }
    const actor = record.before.units[record.action.officerId]!
    const alreadyMoved =
      !!previewedMove &&
      record.action.moveTo?.x === previewedMove.x &&
      record.action.moveTo?.y === previewedMove.y
    const figure = figures.get(actor.officerId)
    if (figure && !alreadyMoved && !skip && (actor.side === 'player' || watchEnemyMovement))
      await effects.move(figure, record.path)
    if (dead) return
    const from = record.action.moveTo ?? actor.pos,
      terminal = record.action.terminal
    if (figure) figure.position.set((from.x + 0.5) * TILE, (from.y + 0.5) * TILE)
    if (terminal.kind !== 'rest') {
      const target = terminal.target ?? from
      if (terminal.kind === 'cast') {
        notice = SKILL_DEFS[terminal.skillId]!.name + (record.castSuccess ? '' : '未能奏效')
        if (record.castSuccess) await strike(from, target, terminal.skillId)
      } else
        await strike(
          from,
          target,
          undefined,
          game.query.effectiveTroopType(actor.officerId) === 'archer'
        )
    }
    if (record.siegeHits?.length)
      for (const hit of record.siegeHits) {
        playback = hit.before
        paint()
        const attacker = hit.before.units[hit.attackerId]!
        const terminal = record.action.terminal
        if (terminal.kind !== 'rest')
          await strike(
            attacker.pos,
            terminal.target ?? from,
            undefined,
            game.query.effectiveTroopType(attacker.officerId) === 'archer'
          )
        await changes(hit.before, hit.after)
      }
    else await changes(record.before, record.after)
    playback = record.after
    paint()
  }
  const spriteFrames: Texture[] = []
  let terrain: Texture | null = null
  let menuCloud: Texture | null = null
  try {
    const saved = JSON.parse(localStorage.getItem('shanhe-battle-presentation') ?? '{}')
    fast = saved.fast === true
    watchEnemyMovement = (saved.watchEnemyMovement ?? saved.watchEnemy) !== false
  } catch {
    /* Invalid presentation settings use defaults. */
  }
  const saveSettings = () => {
    try {
      localStorage.setItem(
        'shanhe-battle-presentation',
        JSON.stringify({ fast, watchEnemyMovement })
      )
    } catch {
      /* Settings do not block gameplay. */
    }
  }
  let tappedOfficer: number | null = null
  const pointers = new Map<number, Position>()
  let down: Position | null = null,
    dragged = false,
    pinch = 0
  const clamp = () => {
    world.scale.set(zoom)
    world.x = Math.min(0, Math.max(width - map.width * TILE * zoom, world.x))
    world.y = Math.min(0, Math.max(mapHeight - map.height * TILE * zoom, world.y))
  }
  const execute = (action: BattleAction | null) => {
    if (!action || busy) return
    busy = true
    skip = false
    const previewedMove =
      draft.kind !== 'idle' && action.type === 'act' && draft.officerId === action.officerId
        ? draft.moveTo
        : undefined
    const result = game.dispatch({ type: 'battle', action })
    if (!result.ok) {
      busy = false
      notice = result.reason ? reasonText(result.reason) : '无法执行'
      paint()
      return
    }
    draft = { kind: 'idle' }
    menu = false
    const ending = result.events.find((event) => event.kind === 'battle-ended')
    endReason =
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
    notice = ''
    modal = null
    modalBack = null
    void (async () => {
      try {
        let pendingPreview = previewedMove
        for (const event of result.events) {
          if (dead) return
          if (event.kind === 'battle-step') {
            const matches = action.type === 'act' && event.action.officerId === action.officerId
            await play(event, matches ? pendingPreview : undefined)
            if (matches) pendingPreview = undefined
          } else if (event.kind === 'battle-day') await play(event)
        }
      } finally {
        playback = null
        busy = false
        skip = false
        if (!dead) {
          notice = ''
          paint()
        }
      }
    })()
  }
  const confirm = (kind: BattleModal) => {
    modal = kind
    paint()
  }
  const paint = () => {
    if (dead || !terrain || !spriteFrames.length || !menuCloud) return
    const battle = playback ?? game.getSnapshot().activeBattle
    if (!battle) return
    clear(units)
    figures.clear()
    clear(hud)
    clear(overlay)
    marks.clear()
    rangeMarks.clear()
    if (selected === null)
      selected =
        Object.values(battle.units).find((u) => u.side === 'player' && u.status !== 'dead')
          ?.officerId ?? null
    const unit = selected === null ? null : battle.units[selected]
    selectionHalo = drawBoard({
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
    })
    const readyCount = drawHud({
      hud,
      game,
      battle,
      unit,
      width,
      height,
      busy,
      notice,
      showMoveHint: draft.kind === 'unit' && !menu,
      confirm,
      onHome: () => {
        const commander =
          battle.units[
            battle.mode === 'attack' ? battle.attackerCommanderId : battle.defenderCommanderId
          ]
        if (commander) focus(commander.pos)
        paint()
      },
      onEndDay: () => {
        if (busy) skip = true
        else if (readyCount) confirm('endDay')
        else execute({ type: 'endDay' })
      },
    })
    if ((draft.kind === 'unit' || draft.kind === 'cast-pick-skill') && menu) {
      drawMenu({
        hud,
        game,
        battle,
        draft,
        world,
        zoom,
        width,
        height,
        skillOffset,
        onScroll: (value) => {
          skillOffset = value
        },
        onDraft: (next, open) => {
          draft = next
          menu = open
          paint()
        },
        execute,
      })
    }
    if (battle.outcome && !busy) modal = 'result'
    if (!modal) {
      overlay.eventMode = 'none'
      overlay.hitArea = null
      return
    }
    const dialogs = {
      overlay,
      modal,
      menuCloud,
      game,
      battle,
      map,
      world,
      zoom,
      width,
      height,
      unit,
      ready: readyCount,
      endReason,
      reportPage,
      rosterSide,
      rosterOffset: rosterOffsets[rosterSide],
      fast,
      watchEnemyMovement,
      close: () => {
        modal = modalBack
        modalBack = null
        paint()
      },
      execute,
      onResume: () => {
        if (!resumed) {
          resumed = true
          onResume()
        }
      },
      onPage: (page: number) => {
        reportPage = page
        paint()
      },
      onSide: (side: typeof rosterSide) => {
        rosterSide = side
        paint()
      },
      onScroll: (offset: number) => {
        rosterOffsets[rosterSide] = offset
      },
      onOfficer: (id: number) => {
        selected = id
        modalBack = 'roster'
        confirm('detail')
      },
      onRetreat: () => {
        modalBack = 'settings'
        confirm('retreat')
      },
      onSpeed: () => {
        fast = !fast
        saveSettings()
        paint()
      },
      onMovement: () => {
        watchEnemyMovement = !watchEnemyMovement
        saveSettings()
        paint()
      },
    }
    if (modalBack) {
      const previous = overlay.addChild(new Container())
      drawBattleDialog({ ...dialogs, overlay: previous, modal: modalBack })
      previous.interactiveChildren = false
    }
    drawBattleDialog(dialogs)
  }
  world.eventMode = 'static'
  world.hitArea = new Rectangle(0, 0, map.width * TILE, map.height * TILE)
  world.on('pointerdown', (e: FederatedPointerEvent) => {
    if (modal || busy) return
    tappedOfficer = null
    let hit = e.target as Container | null
    while (hit && hit !== world) {
      if (hit.label?.startsWith('battle-unit-')) tappedOfficer = Number(hit.label.slice(12))
      hit = hit.parent
    }
    down = root.toLocal(e.global)
    pointers.set(e.pointerId, down)
    dragged = pointers.size > 1
    pinch = 0
  })
  root.on('globalpointermove', (e: FederatedPointerEvent) => {
    const old = pointers.get(e.pointerId)
    if (!old) return
    const local = root.toLocal(e.global)
    pointers.set(e.pointerId, local)
    if (pointers.size > 1) {
      const [a, b] = [...pointers.values()]
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y)
      if (pinch)
        zoom = clampMapZoom(
          (zoom * d) / pinch,
          mapCoverScale(width, mapHeight, map.width * TILE, map.height * TILE)
        )
      pinch = d
      dragged = true
      clamp()
      return
    }
    if (down && Math.hypot(local.x - down.x, local.y - down.y) > 8) dragged = true
    if (dragged) {
      world.x += local.x - old.x
      world.y += local.y - old.y
      clamp()
    }
  })
  const up = (e: FederatedPointerEvent) => {
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    if (pointers.size) {
      dragged = true
      pinch = 0
      return
    }
    if (dragged) {
      paint()
      return
    }
    if (modal || busy) return
    const local = root.toLocal(e.global)
    if (local.y >= mapHeight) return
    const p = {
      x: Math.floor((local.x - world.x) / zoom / TILE),
      y: Math.floor((local.y - world.y) / zoom / TILE),
    }
    if (p.x < 0 || p.y < 0 || p.x >= map.width || p.y >= map.height) return
    const battle = game.getSnapshot().activeBattle!
    const result = resolveTap(game, battle, draft, menu, tappedOfficer, p)
    if (result.kind === 'execute') {
      execute(result.action)
      return
    }
    if (result.kind === 'move') {
      const { officerId: id, position } = result
      const path = game.query.movementPath(battle, id, position)
      const figure = figures.get(id)
      busy = true
      skip = false
      void (async () => {
        try {
          if (figure && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            await effects.move(figure, path.slice(1))
          if (dead) return
          draft = { kind: 'unit', officerId: id, moveTo: position }
          menu = true
        } finally {
          busy = false
          if (!dead) paint()
        }
      })()
      return
    }
    if (result.selected !== undefined) selected = result.selected
    draft = result.draft
    menu = result.menu
    paint()
  }
  root
    .on('pointerup', up)
    .on('pointerupoutside', (e: FederatedPointerEvent) => {
      pointers.delete(e.pointerId)
    })
    .on('pointercancel', (e: FederatedPointerEvent) => {
      pointers.delete(e.pointerId)
    })
  root.on('wheel', (e) => {
    if (modal) return
    zoom = clampMapZoom(
      zoom * Math.exp(-e.deltaY * 0.001),
      mapCoverScale(width, mapHeight, map.width * TILE, map.height * TILE)
    )
    clamp()
  })
  const unsubscribe = game.subscribe(() => {
    if (!busy) paint()
  })
  const pulse = (ticker: Ticker) => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const wave = still ? 1 : (1 - Math.cos((ticker.lastTime * Math.PI) / 1000)) / 2
    marks.alpha = 0.6 + wave * 0.4
    if (selectionHalo) {
      selectionHalo.alpha = still ? 1 : 0.45 + wave * 0.55
      selectionHalo.scale.set(still ? 1 : 0.82 + wave * 0.36)
    }
  }
  Ticker.shared.add(pulse)
  const ready = Promise.all([
    Assets.load<Texture>(SHANHE_ART.menuCloud).then((t) => {
      menuCloud = t
    }),
    createTerrainTexture(renderer, map, () => dead).then((t) => {
      if (!t) return
      if (dead) {
        t.destroy(true)
        return
      }
      terrain = t
      world.addChildAt(new Sprite(t), 0)
    }),
    Assets.load<Texture>(BATTLE_ART.units).then((t) => {
      if (!dead)
        for (let frame = 0; frame < 6; frame++)
          spriteFrames.push(
            new Texture({
              source: t.source,
              frame: new Rectangle((frame % 3) * 256, Math.floor(frame / 3) * 256, 256, 256),
            })
          )
    }),
  ]).then(() => {
    if (!dead) paint()
  })
  return {
    root,
    ready,
    resize(w: number, h: number) {
      width = w
      height = h
      root.hitArea = new Rectangle(0, 0, w, h)
      mapHeight = h
      mask.clear().rect(0, 0, w, mapHeight).fill(0xffffff)
      const relative = sized ? zoom / baseZoom : 1
      const cover = mapCoverScale(w, h, map.width * TILE, map.height * TILE)
      baseZoom = clampMapZoom(
        Math.max(0.5, Math.min(w / (12 * TILE), (h - (h < 600 ? 84 : 116)) / (7 * TILE))),
        cover
      )
      zoom = clampMapZoom(baseZoom * relative, cover)
      sized = true
      const current = playback ?? game.getSnapshot().activeBattle
      const commander = current?.units[selected!]
      if (commander) focus(commander.pos)
      clamp()
      paint()
    },
    destroy() {
      dead = true
      unsubscribe()
      Ticker.shared.remove(pulse)
      effects.destroy()
      pointers.clear()
      root.destroy({ children: true })
      terrain?.destroy(true)
      spriteFrames.forEach((t) => t.destroy())
    },
  }
}
