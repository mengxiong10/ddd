import { Container, Text, type TextStyleOptions } from 'pixi.js'
export function drawText(
  parent: Container,
  text: string,
  x: number,
  y: number,
  style: TextStyleOptions
) {
  const node = parent.addChild(new Text({ text, style }))
  node.position.set(x, y)
  return node
}
export function fitWidth(text: Text, maxWidth: number) {
  text.scale.set(1)
  if (text.width > maxWidth) text.scale.set(maxWidth / text.width)
}
export function label(
  parent: Container,
  text: string,
  x: number,
  y: number,
  size = 18,
  fill = 0xf8f4dd,
  maxWidth = Infinity
) {
  const t = drawText(parent, text, x, y, {
    fontFamily: ['Shanhe', 'serif'],
    fontSize: size,
    fill,
    fontWeight: '500',
  })
  t.anchor.set(0.5)
  fitWidth(t, maxWidth)
  return t
}
