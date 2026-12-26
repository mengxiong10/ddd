import { label, hit, type OpeningLayout } from './art'
import { Graphics, Sprite, type FillGradient, type Texture } from 'pixi.js'
import { lordsForScenario, type SCENARIOS } from '../../data/scenarios'
import { portrait } from '../widgets/portrait'
import { scrollArea } from '../widgets/scroll-area'
type Lord = ReturnType<typeof lordsForScenario>[number]
export function drawLords(
  { root, width, height, pad, header, compact }: OpeningLayout,
  scenario: (typeof SCENARIOS)[number],
  lord: Lord | undefined,
  scroll: number,
  onScroll: (offset: number) => void,
  rowGradients: FillGradient[],
  fadeTexture: Texture,
  select: (lord: Lord) => void
) {
  const lords = lordsForScenario(scenario.id),
    listX = pad + 5,
    listY = header + (compact ? 10 : 28)
  const listW = compact
    ? Math.max(220, Math.min(290, (width - pad * 2) * 0.29))
    : Math.max(230, Math.min(350, width * 0.28))
  const listH = height - listY - (compact ? 10 : 55),
    rowH = compact ? 44 : height < 600 ? 50 : 70,
    gap = compact ? 4 : height < 600 ? 8 : 12
  if (!compact)
    label(
      root,
      `群雄名录                              ${lords.length} 家`,
      listX,
      header + 2,
      15,
      0x705434,
      false,
      false
    )
  const area = scrollArea(
    root,
    listX,
    listY,
    listW - 8,
    listH,
    lords.length * (rowH + gap) - gap,
    scroll,
    onScroll,
    'opening'
  )
  const list = area.content
  lords.forEach((l, i) => {
    const x = 0,
      y = i * (rowH + gap),
      w = listW - 12,
      selected = l.id === lord?.id
    list.addChild(new Graphics().rect(x, y, w, rowH).fill(rowGradients[selected ? 1 : 0]!))
    list.addChild(
      new Graphics()
        .rect(x, y, w, rowH)
        .stroke({ color: selected ? 0xbda062 : 0xad8e53, width: 1, alpha: selected ? 1 : 0.5 })
        .rect(x + 2, y + 2, w - 4, rowH - 4)
        .stroke({ color: selected ? 0x9c4c31 : 0xf6ebcb, width: 3 })
        .rect(x + 4, y + 4, w - 8, rowH - 8)
        .stroke({ color: selected ? 0xead3a1 : 0xac8b4b, width: 1, alpha: selected ? 1 : 0.4 })
    )
    const avatar = compact ? 28 : rowH === 50 ? 32 : 50
    const sprite = portrait(list, l.id, x + 7, y + 4, avatar, compact ? 34 : rowH === 50 ? 38 : 58)
    if (sprite) {
      const mask = new Sprite(fadeTexture)
      mask.position.copyFrom(sprite.position)
      mask.width = avatar
      mask.height = compact ? 34 : rowH === 50 ? 38 : 58
      list.addChild(mask)
      sprite.setMask({ mask, channel: 'alpha' })
    }
    const name = label(
      list,
      l.name,
      x + avatar + 13,
      y + (rowH - 25) / 2,
      l.name.length > 2
        ? compact
          ? 18
          : Math.max(18, Math.min(27, width * 0.019))
        : compact
          ? 22
          : Math.max(22, Math.min(32, width * 0.023)),
      selected ? 0xffedca : 0x30251b
    )
    const stats = label(
      list,
      `${l.cityCount}城 · ${l.officerCount}将`,
      name.x + name.width + 5,
      y + (rowH - 12) / 2,
      compact ? 11 : Math.max(12, Math.min(15, width * 0.011)),
      selected ? 0xffedca : 0x604c38,
      false,
      false
    )
    const badgeW = 30,
      badgeH = 16,
      badgeX = x + w - (compact ? 30 : 34) - badgeW,
      badgeY = y + (rowH - badgeH) / 2
    const available = badgeX - 5 - stats.x
    if (stats.width > available) stats.scale.set(available / stats.width)
    const badgeColors = { 简单: 0x477446, 适中: 0x52758a, 艰难: 0xa26d2d, 极难: 0x993f32 }
    list.addChild(
      new Graphics().roundRect(badgeX, badgeY, badgeW, badgeH, 4).fill(badgeColors[l.difficulty])
    )
    label(list, l.difficulty, badgeX + badgeW / 2, badgeY + 2, 10, 0xfff4d9, true, false)
    const iconX = x + w - (compact ? 16 : 18)
    const iconY = y + rowH / 2
    const icon = new Graphics()
    if (selected) {
      icon
        .moveTo(iconX - 5, iconY)
        .lineTo(iconX - 1.5, iconY + 3.5)
        .lineTo(iconX + 5, iconY - 4)
    } else {
      icon
        .moveTo(iconX - 2, iconY - 4)
        .lineTo(iconX + 2, iconY)
        .lineTo(iconX - 2, iconY + 4)
    }
    list.addChild(
      icon.stroke({
        color: selected ? 0xfff0cb : 0x705c40,
        width: 1.5,
        alpha: selected ? 1 : 0.55,
        cap: 'round',
        join: 'round',
      })
    )
    hit(list, x, y, w, rowH, () => {
      if (!area.canTap()) return
      select(l)
    })
  })
  if (!compact)
    label(root, '再点已选君主，即可启程', listX + listW / 2, height - 32, 12, 0x963e2a, true, false)
  return listW
}
