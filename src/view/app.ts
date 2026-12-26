import { Assets, Container, type Renderer } from 'pixi.js'
import { SHANHE_ART } from './assets/registry'
import type { Action, Game } from '../core'
import { createOpening } from './opening'
import { createSaveDialog } from './save-dialog'
import { createWorld } from './world'
import { dispatchWithReports } from './feedback/dispatch'
import type { FeedbackMessage } from './feedback/messages'
import { clear } from './widgets/container'
import { label } from './widgets/text'
import { dialog } from './widgets/dialog'
import { paper, shade } from './widgets/paper'
import { option, confirmButton } from './widgets/button'
import { createBattle } from './battle'
import { preloadBattleArt } from './battle/terrain'
import { drawMessage } from './feedback/message'
import { battleGate } from './feedback/campaign'
import { createPause } from './pauses'

interface Screen {
  root: Container
  feedbackDone?(): void
  resize(w: number, h: number): void
  destroy(): void
}
export function createClient(stage: Container, renderer: Renderer) {
  let width = 0,
    height = 0
  let game: Game | null = null
  let screen: Screen,
    modal: Screen | null = null,
    battle: Screen | null = null
  const messages: FeedbackMessage[] = []
  const notices = new Container()
  const gate = new Container()
  let failed = false
  function drawGate() {
    clear(gate)
    const s = game?.getSnapshot(),
      b = s?.activeBattle
    if (!b || !s) return
    const id = b.mode === 'attack' ? b.attackerCommanderId : b.defenderCommanderId
    battleGate(
      gate,
      width,
      height,
      s.cities[b.targetCityId]!.name,
      s.officers[id]!.name,
      b.mode === 'attack' ? undefined : id,
      failed ? enterBattle : undefined
    )
  }
  function enterBattle() {
    if (!game) return
    failed = false
    battle?.destroy()
    const next = createBattle(renderer, game, () => {
      if (disposed || battle !== next) return
      const result = dispatch({ type: 'resumeMonth' })
      if (!result.ok) return
      next.destroy()
      battle = null
      screen.root.visible = true
      sync()
    })
    battle = next
    screen.root.interactiveChildren = false
    next.root.visible = false
    stage.addChild(next.root, gate)
    next.resize(width, height)
    drawGate()
    gate.alpha = 0
    const started = performance.now()
    let ready = false
    let exitStarted: number | undefined
    const animateGate = (now: number) => {
      if (disposed || battle !== next || failed) return
      const elapsed = now - started
      if (ready && elapsed >= 1000) {
        exitStarted ??= now
        screen.root.visible = false
        next.root.visible = true
        gate.alpha = Math.max(0, 1 - (now - exitStarted) / 350)
        if (gate.alpha === 0) {
          clear(gate)
          gate.alpha = 1
          return
        }
      } else {
        gate.alpha = Math.min(1, elapsed / 220)
      }
      requestAnimationFrame(animateGate)
    }
    requestAnimationFrame(animateGate)
    void next.ready.then(
      () => {
        if (disposed || battle !== next) return
        ready = true
      },
      (error) => {
        if (!disposed && battle === next) {
          console.error(error)
          failed = true
          gate.alpha = 1
          drawGate()
        }
      }
    )
  }
  let timer: number | undefined
  let unsubscribe: (() => void) | undefined
  let disposed = false
  function setModal(next: Screen | null) {
    if (!messages.length) clear(notices)
    modal?.destroy()
    modal = next
    if (next) {
      stage.addChild(next.root)
      next.resize(width, height)
    }
    screen.root.interactiveChildren = !modal && !battle && !messages.length
  }
  // Keep the opening or save screen intact until both world textures are available.
  async function start(next: Game) {
    const layer = modal?.root ?? screen.root
    layer.interactiveChildren = false
    const prompt = new Container()
    stage.addChild(prompt)
    shade(prompt, width, height, undefined, 0.22)
    label(prompt, '正在展开山河…', width / 2, height / 2, 22)
    try {
      await Promise.all([SHANHE_ART.landscape, SHANHE_ART.cityAtlas].map((url) => Assets.load(url)))
    } catch {
      if (disposed || layer.destroyed) return
      clear(prompt)
      const card = dialog(prompt, width, height, 390, 155)
      label(card, '地图素材加载失败，请重试。', 195, 44)
      function close() {
        prompt.destroy({ children: true })
        layer.interactiveChildren = true
      }
      option(card, '返回', 45, 88, 138, 44, close)
      confirmButton(card, '重试', 207, 88, 138, 44, () => {
        close()
        void start(next)
      })
      return
    }
    if (disposed || layer.destroyed) return
    prompt.destroy({ children: true })
    replace(next)
  }
  function save() {
    setModal(createSaveDialog(game, game ? 'save' : 'load', start, () => setModal(null)))
  }
  function replace(next: Game | null) {
    unsubscribe?.()
    window.clearTimeout(timer)
    messages.length = 0
    clear(notices)
    clear(gate)
    modal?.destroy()
    modal = null
    battle?.destroy()
    battle = null
    screen?.destroy()
    game = next
    screen = next
      ? createWorld(next, dispatch, save, () => replace(null))
      : createOpening(renderer, start, save)
    stage.addChild(screen.root)
    if (width) screen.resize(width, height)
    if (next) {
      preloadBattleArt()
      unsubscribe = next.subscribe(() =>
        queueMicrotask(() => {
          if (!disposed && game === next) sync()
        })
      )
      sync()
    }
  }
  function dispatch(action: Action) {
    if (!messages.length) clear(notices)
    const { result, messages: batch } = dispatchWithReports(game!, action)
    if (!result.ok && batch.length) {
      window.clearTimeout(timer)
      stage.addChild(notices)
      const tip = paper(notices, (width - 360) / 2, height - 65, 360, 44)
      tip.eventMode = 'none'
      label(tip, batch[0]!.text, 180, 22, 16, 0xffb69d, 330)
      timer = window.setTimeout(() => clear(notices), batch[0]!.duration)
      return result
    }
    messages.push(...batch)
    if (batch.length) showMessage()
    return result
  }
  function showMessage() {
    window.clearTimeout(timer)
    clear(notices)
    const message = messages[0]
    if (!message) {
      sync()
      return
    }
    stage.addChild(notices)
    screen.root.interactiveChildren = false
    if (modal) modal.root.interactiveChildren = false
    const advance = () => {
      if (message === messages[0]) {
        messages.shift()
        showMessage()
      }
    }
    timer = window.setTimeout(advance, message.duration)
    drawMessage(notices, width, height, message, advance)
  }
  function sync() {
    if (!game || messages.length || battle) return
    screen.feedbackDone?.()
    if (modal) {
      modal.root.interactiveChildren = true
      return
    }
    if (game.getSnapshot().activeBattle) {
      enterBattle()
      return
    }
    setModal(
      createPause(
        game,
        (action) => {
          setModal(null)
          dispatch(action)
          if (!messages.length) sync()
        },
        () => replace(null)
      )
    )
  }
  function key(e: KeyboardEvent) {
    if (messages.length && !e.repeat && ['Enter', ' '].includes(e.key)) {
      messages.shift()
      showMessage()
    }
  }
  window.addEventListener('keydown', key)
  replace(null)
  return {
    resize(w: number, h: number) {
      width = w
      height = h
      screen.resize(w, h)
      modal?.resize(w, h)
      battle?.resize(w, h)
      if (battle && !battle.root.visible) drawGate()
      if (messages.length) showMessage()
    },
    destroy() {
      disposed = true
      unsubscribe?.()
      window.clearTimeout(timer)
      window.removeEventListener('keydown', key)
      screen.destroy()
      modal?.destroy()
      battle?.destroy()
      notices.destroy({ children: true })
      gate.destroy({ children: true })
    },
  }
}
