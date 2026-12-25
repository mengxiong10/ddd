import { Container, FillGradient, Graphics, Rectangle } from 'pixi.js'
import { paper, shade } from './paper'
import { label } from './text'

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
  style: 'world' | 'battle',
  title = '',
  compact = false
) {
  const battle = style === 'battle'
  const back = box.addChild(new Container())
  back.position.set(battle ? 26 : 16, battle ? 28 : 8)
  back.eventMode = 'static'
  back.cursor = 'pointer'
  back.hitArea = new Rectangle(0, 0, 44, 44)
  label(back, '‹', 22, 22, battle ? 32 : 25, battle ? 0xffe29c : 0xf8f4dd)
  back.on('pointertap', close)
  if (battle) {
    box.addChild(
      new Graphics()
        .moveTo(28, 73)
        .lineTo(w - 28, 73)
        .stroke({ color: 0xdfc689, width: 1, alpha: 0.65 })
    )
    return
  }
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
  node.addChild(
    new Graphics()
      .moveTo(-4, -4)
      .lineTo(4, 4)
      .moveTo(4, -4)
      .lineTo(-4, 4)
      .stroke({ color, width: 1.2 })
  )
  node.on('pointertap', close)
}
