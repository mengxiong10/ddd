import { Container, FillGradient, Graphics, Rectangle } from 'pixi.js'
const paperGradient = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 1, y: 0.28 },
  colorStops: [
    { offset: 0, color: 0x082e2e },
    { offset: 0.65, color: 0x154b47 },
    { offset: 1, color: 0x204844 },
  ],
})

export function paper(parent: Container, x: number, y: number, w: number, h: number) {
  const node = parent.addChild(new Container())
  node.position.set(x, y)
  const gradient = paperGradient
  node.addChild(
    new Graphics()
      .rect(3, 5, w, h)
      .fill({ color: 0x082326, alpha: 0.25 })
      .rect(0, 0, w, h)
      .fill({ fill: gradient, alpha: 0.97 })
      .moveTo(0, 0)
      .lineTo(w, 0)
      .moveTo(0, h)
      .lineTo(w, h)
      .stroke({ width: 1, color: 0xdfc689 })
  )
  node.eventMode = 'static'
  node.hitArea = new Rectangle(0, 0, w, h)
  return node
}
export function shade(parent: Container, w: number, h: number, close?: () => void, alpha = 0.36) {
  const bg = parent.addChild(new Graphics().rect(0, 0, w, h).fill({ color: 0x201809, alpha }))
  bg.eventMode = 'static'
  if (close) bg.on('pointertap', close)
  return bg
}
