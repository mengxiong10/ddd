import { Assets, Container, Sprite, type Texture } from 'pixi.js'
import { BATTLE_ART } from '../assets/registry'
import { label } from '../widgets/text'
import { paper, shade } from '../widgets/paper'
import { portrait } from '../widgets/portrait'
import { confirmButton } from '../widgets/button'

export function campaignCard(
  parent: Container,
  width: number,
  height: number,
  city: string,
  subtitle: string,
  commander?: number,
  retry?: () => void
) {
  const w = Math.min(580, width * 0.92, Math.max(200, (height - 140) * 1.5)),
    artHeight = commander === undefined ? ((w - 16) * 2) / 3 : 76
  const h = artHeight + 90 + (retry ? 46 : 0)
  const card = paper(parent, (width - w) / 2, (height - h) / 2, w, h)
  label(card, city + '之战', w / 2, 24, 26, 0xffe29c)
  if (commander !== undefined) portrait(card, commander, (w - 76) / 2, 44, 76)
  else {
    const sprite = card.addChild(new Sprite())
    sprite.position.set(8, 44)
    void Assets.load<Texture>(BATTLE_ART.attackIntro).then((t) => {
      if (!sprite.destroyed) {
        sprite.texture = t
        sprite.width = w - 16
        sprite.height = artHeight
      }
    })
  }
  label(card, subtitle, w / 2, artHeight + 65, 16, 0xc6e4d8, w - 26)
  if (retry) confirmButton(card, '重试', w / 2 - 50, artHeight + 84, 100, 44, retry)
  return card
}
export function battleGate(
  root: Container,
  w: number,
  h: number,
  city: string,
  commander: string,
  defender?: number,
  retry?: () => void
) {
  shade(root, w, h, undefined, 0.45)
  campaignCard(
    root,
    w,
    h,
    city,
    [
      defender === undefined ? '我方进攻' : '我方防守',
      commander,
      retry ? '战场加载失败' : '战场准备中',
    ].join(' · '),
    defender,
    retry
  )
}
