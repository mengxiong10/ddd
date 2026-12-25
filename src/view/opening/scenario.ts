import { type OpeningLayout, label, hit, createPicture } from './art'
import { Container, Graphics } from 'pixi.js'
import { SCENARIOS, lordsForScenario, type ScenarioId } from '../../data/scenarios'
import { OPENING_ART } from '../../ui/assets/registry'

export function drawScenarios(
  { root, width, height, pad, header, compact }: OpeningLayout,
  picture: ReturnType<typeof createPicture>,
  selectedId: ScenarioId,
  select: (s: (typeof SCENARIOS)[number]) => void
) {
  let animatedCard: Container | undefined

  const gap = compact ? 10 : Math.max(10, Math.min(30, width * 0.02))
  const contentW = Math.min(width - pad * 2, 1320),
    left = (width - contentW) / 2
  const w = (contentW - gap * 3) / 4,
    y = header + (compact ? 8 : height * 0.04),
    h = height - y - (compact ? 10 : height * 0.08)
  SCENARIOS.forEach((s, i) => {
    const x = left + i * (w + gap),
      selected = s.id === selectedId
    const card = new Container()
    root.addChild(card)
    picture(card, OPENING_ART.scroll, x, y, w, h)
    if (compact) {
      label(
        card,
        `${s.startYear}年 · ${s.name}`,
        x + w / 2,
        y + h * 0.075,
        Math.min(19, w * 0.105),
        selected ? 0x963e2a : 0x33251c,
        true
      )
      picture(
        card,
        OPENING_ART.periods[s.id],
        x + w * 0.08,
        y + h * 0.18,
        w * 0.84,
        h * 0.42,
        'cover',
        true
      )
      picture(
        card,
        OPENING_ART.territories[s.id],
        x + w * 0.08,
        y + h * 0.6,
        w * 0.84,
        h * 0.33,
        'contain'
      )
    } else {
      label(
        card,
        `${s.startYear}年`,
        x + w / 2,
        y + h * 0.075,
        Math.min(52, w * 0.18),
        selected ? 0x963e2a : 0x33251c,
        true
      )
      label(
        card,
        s.name,
        x + w / 2,
        y + h * 0.16,
        Math.min(28, w * 0.1),
        selected ? 0x963e2a : 0x33251c,
        true
      )
      picture(
        card,
        OPENING_ART.periods[s.id],
        x + w * 0.08,
        y + h * 0.22,
        w * 0.84,
        h * 0.39,
        'cover',
        true
      )
      picture(
        card,
        OPENING_ART.territories[s.id],
        x + w * 0.1,
        y + h * 0.59,
        w * 0.8,
        h * 0.18,
        'contain'
      )
      label(
        card,
        `${lordsForScenario(s.id).length} 家诸侯 · 逐鹿天下`,
        x + w / 2,
        y + h * 0.78,
        13,
        0x705434,
        true,
        false
      )
      card.addChild(
        new Graphics()
          .rect(x + w * 0.13, y + h * 0.87, w * 0.74, Math.min(40, h * 0.07))
          .fill(selected ? 0x953d28 : 0xe6d2ab)
          .stroke({ color: 0xa6874a, width: 1 })
      )
      label(
        card,
        selected ? '✓ 已选定 · 再点进入 ›' : '点选此卷',
        x + w / 2,
        y + h * 0.88,
        Math.min(18, w * 0.065),
        selected ? 0xfff0cc : 0x705434,
        true
      )
    }
    if (selected)
      card.addChild(
        new Graphics()
          .rect(x + w * 0.053, y + h * 0.048, w * 0.894, h * 0.904)
          .stroke({ color: 0xb43f25, width: Math.max(5, Math.min(9, width * 0.0065)) })
          .rect(x + w * 0.053 + 4, y + h * 0.048 + 4, w * 0.894 - 8, h * 0.904 - 8)
          .stroke({ color: 0xedce88, width: 1 })
      )
    if (selected) animatedCard = card
    hit(card, x, y, w, h, () => select(s))
  })
  if (!compact)
    label(
      root,
      '再点所选画卷，择一明主，启程山河。',
      width / 2,
      height - 34,
      14,
      0x705434,
      true,
      false
    )
  return animatedCard
}
