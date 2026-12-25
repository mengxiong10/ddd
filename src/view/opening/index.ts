import { label, hit, createPicture } from './art'
import { clear } from '../widgets/container'
import { drawScenarios } from './scenario'
import { drawLords } from './lords'
import { Assets, Container, Graphics, FillGradient, type Renderer } from 'pixi.js'
import { drawCover } from './cover'
import { OPENING_ART, SHANHE_ART, officerPortrait } from '../../ui/assets/registry'
import { drawPreview } from './preview-map'
import { createGame, type Game } from '../../core'
import { SCENARIOS, lordsForScenario, createScenarioState } from '../../data/scenarios'

export function createOpening(
  renderer: Renderer,
  onStart: (game: Game) => void,
  onLoad: () => void
) {
  const root = new Container()
  let width = 844,
    height = 390
  let step: 'cover' | 'scenario' | 'lord' = 'cover'
  let scenario = SCENARIOS[0]!
  let lord = lordsForScenario(scenario.id)[0]
  let scroll = 0
  let disposed = false
  let frame = 0
  let mist: Container | undefined, flock: Container | undefined
  let cityEffects: Graphics[] = []
  let animatedCard: Container | undefined
  const fade = new FillGradient({
    type: 'linear',
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: [0, 0.1, 0.82, 1].map((offset, i) => ({
      offset,
      color: i === 0 || i === 3 ? 'rgba(255,255,255,0)' : 'white',
    })),
  })
  const mask = new Graphics().rect(0, 0, 2, 256).fill(fade)
  const fadeTexture = renderer.generateTexture({ target: mask, resolution: 1 })
  mask.destroy()
  fade.destroy()
  const picture = createPicture(fadeTexture)
  const rowGradients = [
    ['#e4d3ab', '#f1e5c5', '#e4d3ab'],
    ['#793723', '#a15135', '#6f3224'],
  ].map(
    (colors) =>
      new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 1, y: 0 },
        colorStops: colors.map((color, i) => ({ offset: i / 2, color })),
      })
  )
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  void Assets.backgroundLoad([SHANHE_ART.landscape, SHANHE_ART.cityAtlas, SHANHE_ART.buttonFrame])
  const portraitUrls = [
    ...new Set(
      SCENARIOS.flatMap((s) =>
        lordsForScenario(s.id)
          .map((l) => officerPortrait(l.id)?.image)
          .filter((v): v is string => !!v)
      )
    ),
  ]
  const urls = [
    OPENING_ART.cover,
    OPENING_ART.background,
    OPENING_ART.scroll,
    OPENING_ART.lordMap,
    ...Object.values(OPENING_ART.periods),
    ...Object.values(OPENING_ART.territories),
    ...portraitUrls,
  ]
  // Each asset completes independently, so one missing portrait cannot suppress the rest.
  let redraw = 0
  for (const url of urls)
    void Assets.load(url)
      .then(() => {
        if (disposed || redraw) return
        redraw = requestAnimationFrame(() => {
          redraw = 0
          if (!disposed) draw()
        })
      })
      .catch(() => undefined)
  function selectScenario(next: (typeof SCENARIOS)[number]) {
    if (next.id === scenario.id) step = 'lord'
    else {
      scenario = next
      lord = lordsForScenario(next.id)[0]
    }
    scroll = 0
    draw()
  }
  function selectLord(next: ReturnType<typeof lordsForScenario>[number]) {
    if (lord?.id === next.id) {
      onStart(
        createGame(
          createScenarioState({
            scenarioId: scenario.id,
            playerLordId: next.id,
            seed: Date.now() >>> 0,
          })
        )
      )
      return
    }
    lord = next
    draw()
  }
  function draw() {
    mist = undefined
    flock = undefined
    cityEffects = []
    animatedCard = undefined
    clear(root)
    root.addChild(new Graphics().rect(0, 0, width, height).fill(0xe8dbc0))
    picture(
      root,
      step === 'cover' ? OPENING_ART.cover : OPENING_ART.background,
      0,
      0,
      width,
      height,
      'cover'
    )
    const compact = height <= 440
    const inset = height <= 540 ? 7 : 12
    const corner = height <= 540 ? 20 : 34
    const frame = new Graphics()
      .rect(inset - 4, inset - 4, width - 2 * inset + 8, height - 2 * inset + 8)
      .stroke({ color: 0xf6e9ca, width: 4, alpha: 0.33 })
      .rect(inset, inset, width - 2 * inset, height - 2 * inset)
      .stroke({ color: 0x876b3d, width: 1, alpha: 0.44 })
      .rect(inset + 2, inset + 2, width - 2 * inset - 4, height - 2 * inset - 4)
      .stroke({ color: 0xf6e9ca, width: 3, alpha: 0.4 })
    for (const offset of [0, 2]) {
      const start = inset + 4 + offset + 1
      const endX = width - inset - 5 - offset
      const endY = height - inset - 5 - offset
      const length = corner - offset
      for (const [x, y, w, h] of [
        [start, start, length, 1],
        [start, start, 1, length],
        [endX - length + 1, endY, length, 1],
        [endX, endY - length + 1, 1, length],
      ]) {
        root.addChild(new Graphics().rect(x!, y!, w!, h!).fill({ color: 0xa2844e, alpha: 0.8 }))
      }
    }
    root.addChild(frame)
    if (step === 'cover') {
      const animated = drawCover(
        root,
        width,
        height,
        reduceMotion,
        () => {
          step = 'scenario'
          draw()
        },
        onLoad
      )
      mist = animated.mist
      flock = animated.flock
      return
    }
    const pad = compact ? 20 : Math.max(24, width * 0.03)
    const header = compact ? 36 : Math.max(72, height * 0.15)
    const backY = compact ? 26 : 38
    root.addChild(
      new Graphics()
        .moveTo(pad + 20, backY)
        .lineTo(pad + 8, backY)
        .moveTo(pad + 8, backY)
        .lineTo(pad + 13, backY - 5)
        .moveTo(pad + 8, backY)
        .lineTo(pad + 13, backY + 5)
        .stroke({ color: 0x705c40, width: 1.5 })
    )
    label(
      root,
      step === 'lord' ? '返回时期' : '返回首页',
      pad + 28,
      compact ? 17 : 29,
      height <= 540 ? 12 : 15,
      0x705c40,
      false,
      false
    )
    hit(root, pad, 8, 125, 44, () => {
      step = step === 'lord' ? 'scenario' : 'cover'
      draw()
    })
    if (!compact) {
      const wordmark = label(
        root,
        '三国·山河',
        width / 2 - 14,
        18,
        Math.min(50, height * 0.047),
        0x33251c,
        true
      )
      const sealX = wordmark.x + wordmark.width / 2 + 16
      root.addChild(
        new Graphics()
          .rect(sealX, 18, 18, 34)
          .stroke({ color: 0x963b28, width: 1 })
          .rect(sealX + 2, 20, 14, 30)
          .stroke({ color: 0x963b28, width: 1 })
      )
      label(root, '山\n河', sealX + 4, 20, 9, 0x963b28)
    }
    const heading = label(
      root,
      step === 'scenario' ? '选择历史时期' : '选择君主',
      width / 2,
      compact ? 15 : 18 + Math.min(50, height * 0.047),
      compact ? 20 : Math.max(17, Math.min(26, height * 0.027)),
      0x33251c,
      true
    )
    heading.style.letterSpacing = (compact ? 20 : Math.max(17, Math.min(26, height * 0.027))) * 0.22
    if (!compact) {
      const y = heading.y + heading.height / 2
      root.addChild(
        new Graphics()
          .moveTo(heading.x - heading.width / 2 - 73, y)
          .lineTo(heading.x - heading.width / 2 - 18, y)
          .moveTo(heading.x + heading.width / 2 + 18, y)
          .lineTo(heading.x + heading.width / 2 + 73, y)
          .stroke({ color: 0xa2844e, width: 1, alpha: 0.6 })
      )
    }
    const layout = { root, width, height, pad, header, compact }
    if (step === 'scenario') {
      animatedCard = drawScenarios(layout, picture, scenario.id, selectScenario)
    } else {
      const listW = drawLords(
        layout,
        scenario,
        lord,
        scroll,
        (offset) => {
          scroll = offset
        },
        rowGradients,
        fadeTexture,
        selectLord
      )
      cityEffects = drawPreview(layout, listW, scenario, lord, picture, reduceMotion)
    }
  }
  function tick(time: number) {
    if (disposed) return
    const pulse = reduceMotion.matches ? 0 : (1 + Math.sin(time / 250)) / 2
    for (const shine of cityEffects) {
      shine.alpha = reduceMotion.matches ? 0 : pulse * 0.65
    }
    if (mist) {
      mist.x = Math.sin(time / 5000) * width * 0.025
      mist.alpha = 0.7 + 0.3 * Math.sin(time / 7000)
    }
    if (flock) {
      flock.x = ((time / 26000) % 1) * width * 1.3 - width * 0.2
      flock.y = height * 0.09 + Math.sin(time / 1900) * 3
      flock.scale.y = Math.max(0.3, Math.abs(Math.sin(time / 600))) * Math.max(0.55, width / 1200)
    }
    if (animatedCard && !animatedCard.destroyed && step === 'scenario' && !reduceMotion.matches)
      animatedCard.y = -2.5 - 2.5 * Math.sin((time * Math.PI * 2) / 1500)
    frame = requestAnimationFrame(tick)
  }
  root.eventMode = 'static'
  draw()
  frame = requestAnimationFrame(tick)
  return {
    root,
    resize(w: number, h: number) {
      width = w
      height = h
      draw()
    },
    destroy() {
      disposed = true
      cancelAnimationFrame(frame)
      cancelAnimationFrame(redraw)
      root.destroy({ children: true })
      fadeTexture.destroy(true)
      rowGradients.forEach((gradient) => gradient.destroy())
    },
  }
}
