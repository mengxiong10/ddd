import { Assets, Container, Sprite, Texture, Rectangle } from 'pixi.js'
import { officerPortrait, PORTRAIT_TILE } from '../../ui/assets/registry'

export function portrait(
  parent: Container,
  id: number,
  x: number,
  y: number,
  size: number,
  height = size,
  onReady?: () => void
) {
  const data = officerPortrait(id)
  if (!data) return
  const sprite = parent.addChild(new Sprite())
  sprite.position.set(x, y)
  const show = (atlas: Texture) => {
    if (sprite.destroyed) return
    const frame = new Texture({
      source: atlas.source,
      frame: new Rectangle(data.x, data.y, PORTRAIT_TILE, PORTRAIT_TILE),
    })
    sprite.texture = frame
    sprite.width = size
    sprite.height = height
    sprite.once('destroyed', () => frame.destroy(false))
    onReady?.()
  }
  const atlas = Assets.get<Texture>(data.image)
  if (atlas) show(atlas)
  else
    void Assets.load<Texture>(data.image)
      .then(show)
      .catch(() => undefined)
  return sprite
}
