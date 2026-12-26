import { type OpeningLayout, label, hit, createPicture } from './art'
import { Container, FillGradient, Graphics, GraphicsContext } from 'pixi.js'
import { SCENARIOS, lordsForScenario, type ScenarioId } from '../../data/scenarios'
import { territory } from './territory'
import { OPENING_ART } from '../assets/registry'

const scenarioDescriptions: Record<ScenarioId, string> = {
  'period-1': '群雄并起，天下未定',
  'period-2': '中原逐鹿，强敌环伺',
  'period-3': '曹军南下，孙刘抗衡',
  'period-4': '三国相持，天下待定',
}

const selectionEdge = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 0, y: 1 },
  colorStops: [
    { offset: 0, color: 0x582018 },
    { offset: 0.12, color: 0xb84429 },
    { offset: 0.32, color: 0x86251a },
    { offset: 0.48, color: 0xc85130 },
    { offset: 0.63, color: 0x752117 },
    { offset: 0.86, color: 0xb43b25 },
    { offset: 1, color: 0x582018 },
  ],
})

const selectionMark = new GraphicsContext()
  .poly([0, -7, 5, 0, 0, 7, -5, 0])
  .fill(0xb63221)
  .stroke({ color: 0xffe1ac, width: 1, join: 'round' })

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
      label(
        card,
        scenarioDescriptions[s.id],
        x + w / 2,
        y + h * 0.15,
        Math.min(11, w * 0.06),
        0x705434,
        true,
        false
      )
      picture(
        card,
        OPENING_ART.periods[s.id],
        x + w * 0.08,
        y + h * 0.22,
        w * 0.84,
        h * 0.38,
        'cover',
        true
      )
      territory(card, s.id, x + w * 0.08, y + h * 0.6, w * 0.84, h * 0.29)
      if (selected)
        label(
          card,
          '再点进入 ›',
          x + w / 2,
          y + h * 0.89,
          Math.min(11, w * 0.06),
          0x963e2a,
          true,
          false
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
      label(
        card,
        scenarioDescriptions[s.id],
        x + w / 2,
        y + h * 0.21,
        Math.min(13, w * 0.05),
        0x705434,
        true,
        false
      )
      picture(
        card,
        OPENING_ART.periods[s.id],
        x + w * 0.08,
        y + h * 0.25,
        w * 0.84,
        h * 0.36,
        'cover',
        true
      )
      territory(card, s.id, x + w * 0.1, y + h * 0.59, w * 0.8, h * 0.18)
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
    if (selected) {
      animatedCard = card
      // 沿卷轴素材两侧的金边中心绘制，给上下轴杆各留出 5% 的高度。
      const edgeWidth = w * 0.032
      for (const edge of [0.078, 0.92]) {
        const rail = new Graphics().rect(-edgeWidth / 2, 0, edgeWidth, h * 0.9).fill(selectionEdge)
        rail.position.set(x + w * edge, y + h * 0.05)
        card.addChild(rail)
        const mark = new Graphics(selectionMark)
        mark.position.set(rail.x, y + h / 2)
        card.addChild(mark)
      }
    }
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
