import { Container, FillGradient, Graphics, Rectangle } from 'pixi.js'
import { paper, shade } from './paper'
import { label } from './text'
import { buttonFeedback, confirmButton, option } from './button'

export function dialog(
  parent: Container,
  width: number,
  height: number,
  w: number,
  h: number,
  close?: () => void,
  alpha = 0.36
) {
  shade(parent, width, height, close, alpha)
  return paper(parent, (width - w) / 2, (height - h) / 2, w, h)
}

export function dialogHeader(
  box: Container,
  w: number,
  close: () => void,
  title: string,
  compact = false
) {
  const back = box.addChild(new Container())
  back.position.set(16, 8)
  back.eventMode = 'static'
  back.cursor = 'pointer'
  back.hitArea = new Rectangle(0, 0, 44, 44)
  const arrow = label(back, '‹', 22, 22, 30, 0xffe29c)
  buttonFeedback(back, arrow)
  back.on('pointertap', close)
  dialogTitle(box, title, 68, 30, w - 44, compact ? 19 : 30)
}

const headingGradient = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 1, y: 0 },
  colorStops: [
    { offset: 0, color: 0xdfc689 },
    { offset: 1, color: 'rgba(223, 198, 137, 0)' },
  ],
})

export function dialogTitle(
  box: Container,
  title: string,
  x: number,
  y: number,
  right: number,
  size: number
) {
  const heading = label(box, title, x, y, size, 0xffe29c)
  heading.style.fontFamily = ['Calligraphy', 'Shanhe', 'serif']
  heading.style.letterSpacing = (heading.style.fontSize as number) * 0.06
  heading.anchor.set(0, 0.5)
  const line = headingGradient
  box.addChild(
    new Graphics()
      .moveTo(heading.x + heading.width + 14, y - 1)
      .lineTo(right, y - 1)
      .stroke({ width: 1, fill: line })
  )
}

export function closeButton(
  parent: Container,
  x: number,
  y: number,
  close: () => void,
  color: number
) {
  const node = parent.addChild(new Container())
  node.position.set(x, y)
  node.eventMode = 'static'
  node.cursor = 'pointer'
  node.hitArea = new Rectangle(-22, -22, 44, 44)
  const cross = node.addChild(
    new Graphics()
      .moveTo(-4, -4)
      .lineTo(4, 4)
      .moveTo(4, -4)
      .lineTo(-4, 4)
      .stroke({ color, width: 1.2 })
  )
  buttonFeedback(node, cross)
  node.on('pointertap', close)
}

export function decision(
  parent: Container,
  width: number,
  height: number,
  title: string,
  detail: string,
  action: string,
  cancel: () => void,
  accept: () => void,
  danger = true
) {
  const w = Math.min(width - 24, 440)
  const box = dialog(parent, width, height, w, 208, cancel)
  label(box, title, w / 2, 38, 24, danger ? 0xffb69d : 0xffe29c)
  label(box, detail, w / 2, 92, 17, 0xf8f4dd, w - 36)
  option(box, '取消', w / 2 - 166, 138, 152, 44, cancel)
  confirmButton(box, action, w / 2 + 14, 138, 152, 44, accept, true, danger ? 'danger' : 'primary')
}
