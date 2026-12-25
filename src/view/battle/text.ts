import type { Container } from 'pixi.js'
import { drawText } from '../widgets/text'

export function battleText(width: number) {
  return (parent: Container, value: string, x: number, y: number, size = 18, color = 0xf8f4dd) => {
    return drawText(parent, value, x, y, {
      fontFamily: 'Shanhe, Noto Serif SC, serif',
      fontSize: size,
      fill: color,
      padding: 4,
      wordWrap: true,
      wordWrapWidth: Math.max(180, width - 64),
    })
  }
}
