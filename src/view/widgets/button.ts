import { drawText, fitWidth, label } from './text'
import {
  Assets,
  Container,
  FillGradient,
  Graphics,
  NineSliceSprite,
  Rectangle,
  GraphicsContext,
  GraphicsPath,
  Texture,
} from 'pixi.js'
import { SHANHE_ART } from '../assets/registry'

const frameGradients = [
  [0xa45336, 0x8b3828, 0x59271f],
  [0x496355, 0x314c40, 0x20382f],
].map(
  (colors) =>
    new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: colors.map((color, i) => ({ offset: i / 2, color })),
    })
)

/** The original SVG has 24px corner slices, rendered at 16 logical pixels. */
export function buttonFrame(width: number, height: number, green = false) {
  const view = new Container()
  const gradient = frameGradients[green ? 1 : 0]!
  view.addChild(
    new Graphics()
      .poly([
        3,
        12,
        12,
        3,
        width - 12,
        3,
        width - 3,
        12,
        width - 3,
        height - 12,
        width - 12,
        height - 3,
        12,
        height - 3,
        3,
        height - 12,
      ])
      .fill(gradient)
  )
  void Assets.load<Texture>(SHANHE_ART.buttonFrame)
    .then((texture) => {
      if (view.destroyed) return
      const frame = new NineSliceSprite({
        texture,
        leftWidth: 24,
        rightWidth: 24,
        topHeight: 24,
        bottomHeight: 24,
        width: width * 1.5,
        height: height * 1.5,
      })
      frame.scale.set(2 / 3)
      frame.eventMode = 'none'
      view.addChild(frame)
    })
    .catch(() => undefined)
  return view
}
export function gameButton(
  label: string,
  width: number,
  height: number,
  onPress: () => void,
  cover: 'start' | 'restore'
) {
  const root = new Container()
  const face = root.addChild(buttonFrame(width, height, cover === 'restore'))
  const title = drawText(face, label, width / 2, height / 2, {
    fontFamily: 'Calligraphy, Shanhe, serif',
    fontSize: Math.min(30, height * 0.49),
    fontWeight: '600',
    letterSpacing: 1.5,
    fill: 0xf7e8c2,
    dropShadow: { color: 0x18271e, alpha: 0.9, blur: 2, distance: 1, angle: Math.PI / 2 },
  })
  title.anchor.set(0.5)
  title.eventMode = 'none'
  fitWidth(title, width - 18)
  bindButton(root, width, height, onPress)
  buttonFeedback(root, face)
  return root
}
function bindButton(node: Container, width: number, height: number, press: () => void) {
  node.hitArea = new Rectangle(0, 0, width, height)
  node.eventMode = 'static'
  node.cursor = 'pointer'
  node.on('pointertap', press)
}

export function buttonFeedback(node: Container, face: Container = node) {
  const y = face.y
  const release = () => {
    face.y = y
  }
  node
    .on('pointerover', () => {
      face.alpha = 0.86
    })
    .on('pointerout', () => {
      face.alpha = 1
      release()
    })
    .on('pointerdown', () => {
      face.y = y + 1
    })
    .on('pointerup', release)
    .on('pointerupoutside', release)
    .on('pointercancel', release)
}

export function setEnabled(node: Container, enabled: boolean, disabledAlpha = 0.55) {
  node.alpha = enabled ? 1 : disabledAlpha
  node.eventMode = enabled ? 'static' : 'none'
}
export function optionBackground(parent: Container, w: number, h: number, active = false) {
  const bg = parent.addChild(
    new Graphics()
      .rect(0, 0, w, h)
      .fill(active ? 0xddcc86 : 0xacf4db)
      .stroke({ color: 0xbbdfd1, width: 1 })
  )
  bg.alpha = active ? 0.22 : 0.055
  return bg
}
export function optionHover(node: Container, bg: Graphics, active = false) {
  const reset = () => {
    bg.alpha = active ? 0.22 : 0.055
  }
  node
    .on('pointerover', () => (bg.alpha = active ? 0.3 : 0.15))
    .on('pointerout', reset)
    .on('pointerdown', () => {
      bg.alpha = 0.38
    })
    .on('pointerup', reset)
    .on('pointercancel', reset)
    .on('pointerupoutside', reset)
}
export function option(
  parent: Container,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  press: () => void,
  active = false
) {
  const node = parent.addChild(new Container())
  node.position.set(x, y)
  const bg = optionBackground(node, w, h, active)
  label(node, text, w / 2, h / 2, Math.min(18, h * 0.51), active ? 0xffe29c : 0xf8f4dd, w - 10)
  if (active) node.addChild(new Graphics().rect(0, 6, 3, h - 12).fill(0xffe29c))
  optionHover(node, bg, active)
  bindButton(node, w, h, press)
  return node
}
const optionGradient = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 1, y: 0 },
  colorStops: [
    { offset: 0, color: 0xc6a364 },
    { offset: 0.5, color: 0xffe9ac },
    { offset: 1, color: 0xd4b471 },
  ],
})

export function confirmButton(
  parent: Container,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  press: () => void,
  enabled = true,
  style: 'primary' | 'danger' = 'primary'
) {
  const node = parent.addChild(new Container())
  node.position.set(x, y)
  const face = node.addChild(new Container())
  face.addChild(
    new Graphics().rect(0, 0, w, h).fill(style === 'danger' ? frameGradients[0]! : optionGradient)
  )
  const title = label(
    face,
    text,
    w / 2,
    h / 2,
    18,
    style === 'danger' ? 0xfff4d9 : 0x13312c,
    w - 20
  )
  bindButton(node, w, h, press)
  buttonFeedback(node, face)
  setEnabled(node, enabled)
  return {
    update(text: string, enabled = true) {
      title.text = text
      fitWidth(title, w - 20)
      setEnabled(node, enabled)
    },
  }
}
const battleOutline = new GraphicsPath(
  'M1 21L10 10 5 8 54 4 44 1 94 3 89 8 100 9 96 17 98 31 94 46 99 39 95 74 98 70 93 88 96 91 54 95 64 99 6 96 14 91 0 93 6 75 2 79 6 47 0 56 5 20Z'
)
const battleSurfaces = new Map<string, GraphicsContext>()

export function battleSurface(
  parent: Container,
  kind: 'fade' | 'tool' | 'advance',
  x: number,
  y: number,
  w: number,
  h: number
) {
  let context = battleSurfaces.get(kind)
  if (!context) {
    const colors =
      kind === 'fade'
        ? ['#092927f7', '#103733ef', '#10373300']
        : kind === 'tool'
          ? ['#0c2929ed', '#0a2f2d', '#143b33ed']
          : ['#a45336', '#8b3828', '#59271f']
    const gradient = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 1, y: 0 },
      colorStops: colors.map((color, i) => ({
        color,
        offset: kind === 'fade' && i === 1 ? 0.76 : i / 2,
      })),
    })
    context = new GraphicsContext()
    if (kind === 'fade') context.rect(0, 0, 100, 100)
    else context.path(battleOutline)
    context.fill(gradient)
    battleSurfaces.set(kind, context)
  }
  const surface = parent.addChild(new Graphics(context))
  surface.position.set(x, y)
  surface.scale.set(w / 100, h / 100)
}

export function textButton(
  parent: Container,
  text: string,
  x: number,
  y: number,
  width: number,
  action: () => void,
  enabled = true
) {
  const node = parent.addChild(new Container())
  node.position.set(x, y)
  const title = label(node, text, width / 2, 22, 17, 0xffe29c, width - 8)
  bindButton(node, width, 44, action)
  buttonFeedback(node, title)
  setEnabled(node, enabled)
  return node
}

const loadGradient = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 0, y: 1 },
  colorStops: [
    { offset: 0, color: 0x4e6048 },
    { offset: 1, color: 0x303f32 },
  ],
})

export function loadButton(
  parent: Container,
  x: number,
  y: number,
  enabled: boolean,
  press: () => void
) {
  const node = parent.addChild(new Container())
  node.position.set(x, y)
  const gradient = loadGradient
  const face = node.addChild(new Container())
  face.addChild(
    new Graphics()
      .rect(0, 0, 86, 44)
      .fill(gradient)
      .stroke({ color: 0xbdab70, width: 1 })
      .rect(2, 2, 82, 40)
      .stroke({ color: 0xbdab70, width: 1 })
  )
  label(face, '读取', 43, 22, 16, 0xf4e5bf)
  bindButton(node, 86, 44, press)
  buttonFeedback(node, face)
  setEnabled(node, enabled)
}
