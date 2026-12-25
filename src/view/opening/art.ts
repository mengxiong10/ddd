import { drawText } from '../widgets/text'
import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js'
export interface OpeningLayout {
  root: Container
  width: number
  height: number
  pad: number
  header: number
  compact: boolean
}

export function createPicture(fadeTexture: Texture) {
  return function picture(
    parent: Container,
    url: string,
    x: number,
    y: number,
    w: number,
    h: number,
    fit: 'stretch' | 'cover' | 'contain' = 'stretch',
    fade = false
  ) {
    const texture = Assets.get<Texture>(url)
    if (!texture) return
    const sprite = new Sprite(texture)
    if (fit === 'stretch') {
      sprite.position.set(x, y)
      sprite.width = w
      sprite.height = h
    } else {
      const scale = (fit === 'cover' ? Math.max : Math.min)(w / texture.width, h / texture.height)
      sprite.width = texture.width * scale
      sprite.height = texture.height * scale
      sprite.position.set(x + (w - sprite.width) / 2, y + (h - sprite.height) * (fade ? 0.36 : 0.5))
      if (fit === 'cover') {
        const mask = fade ? new Sprite(fadeTexture) : new Graphics().rect(x, y, w, h).fill(0xffffff)
        if (fade) {
          mask.position.set(x, y)
          mask.width = w
          mask.height = h
        }
        parent.addChild(mask)
        if (mask instanceof Sprite) sprite.setMask({ mask, channel: 'alpha' })
        else sprite.mask = mask
      }
    }
    parent.addChild(sprite)
  }
}

export function label(
  parent: Container,
  text: string,
  x: number,
  y: number,
  size = 20,
  color = 0x49362b,
  center = false,
  brush = true
) {
  const t = drawText(parent, text, x, y, {
    fontFamily: brush ? 'Calligraphy, serif' : 'Shanhe, serif',
    fontSize: size,
    fill: color,
  })
  if (center) t.anchor.x = 0.5
  return t
}

export function hit(
  parent: Container,
  x: number,
  y: number,
  w: number,
  h: number,
  action: () => void
) {
  const area = new Graphics().rect(x, y, w, h).fill({ color: 0xffffff, alpha: 0.001 })
  area.eventMode = 'static'
  area.cursor = 'pointer'
  area.on('pointertap', action)
  parent.addChild(area)
}
