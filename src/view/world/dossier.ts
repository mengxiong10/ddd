import { icon } from '../widgets/icon'
import { scrollArea } from '../widgets/scroll-area'
import { Container, Graphics, Rectangle } from 'pixi.js'
import type { Game } from '../../core'
import { STATUS_LABEL, itemEffectText } from '../labels'
import { drawOfficerTable } from './officer-table'
import { clear } from '../widgets/container'
import { label } from '../widgets/text'
import { option, buttonFeedback } from '../widgets/button'

export function rows(
  parent: Container,
  w: number,
  h: number,
  top: number,
  entries: readonly string[],
  click?: (i: number) => void,
  scroll: { offset: number } = { offset: 0 }
) {
  if (!entries.length) {
    label(parent, '暂无记录', w / 2, top + 40, 16)
    return
  }
  const sizes = entries.map((entry) => Math.max(52, entry.split('\n').length * 23 + 20))
  const view = scrollArea(
    parent,
    16,
    top,
    w - 32,
    h - top - 12,
    sizes.reduce((a, b) => a + b, 0),
    scroll.offset,
    (offset) => {
      scroll.offset = offset
    }
  )
  let y = 0
  entries.forEach((value, index) => {
    const size = sizes[index]!
    const row = option(view.content, '', 0, y, w - 42, size - 3, () => {
      if (view.canTap()) click?.(index)
    })
    if (!click) row.eventMode = 'none'
    label(row, value, (w - 42) / 2, (size - 3) / 2, 16, 0xf8f4dd, w - 64)
    y += size
  })
}
export function dossier(
  panel: Container,
  w: number,
  h: number,
  game: Game,
  id: number,
  viewState: { tab: number; offsets: Record<number, { offset: number }> }
) {
  const s = game.getSnapshot(),
    q = game.query,
    c = s.cities[id]!
  const officers = q.officersInCity(id).filter((o) => o.lordId !== null && o.lordId === c.lordId)
  const prisoners = q.captivesInCity(id),
    items = q.itemsInCity(id).filter((i) => i.discovered)
  const owner = c.lordId === null ? '空城' : s.officers[c.lordId]?.name
  const margin = 22
  const contentWidth = w - margin * 2
  const identity = [
    ['归属', owner ?? '未知'],
    ['太守', q.governorOf(id)?.name ?? '无'],
    ['状态', STATUS_LABEL[c.status]],
  ]
  identity.forEach(([title, value], i) => {
    const x = margin + (i * contentWidth) / 3
    const name = label(panel, title!, x, 70, 14, 0xc6e4d8)
    name.anchor.x = 0
    const detail = label(
      panel,
      value!,
      x + 38,
      70,
      14,
      i === 2 ? (c.status === 'normal' ? 0xffe29c : 0xffb69d) : 0xf8f4dd,
      contentWidth / 3 - 45
    )
    detail.anchor.x = 0
  })
  const area = panel.addChild(new Container())
  const line = (x1: number, y1: number, x2: number, y2: number, color = 0xbbdfd1, alpha = 0.29) =>
    area.addChild(new Graphics().moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 1, color, alpha }))
  function show(tab: number) {
    viewState.tab = tab
    const scroll = (viewState.offsets[tab] ??= { offset: 0 })
    clear(area)
    const tabWidth = contentWidth / 4
    const names = ['城务', '武将', '俘虏', '道具']
    const counts = [null, officers.length, prisoners.length, items.length]
    line(margin, 130, w - margin, 130, 0xdfc689, 1)
    names.forEach((name, i) => {
      const node = area.addChild(new Container())
      node.position.set(margin + i * tabWidth, 86)
      node.eventMode = 'static'
      node.cursor = 'pointer'
      node.hitArea = new Rectangle(0, 0, tabWidth, 44)
      if (tab === i)
        node.addChild(
          new Graphics()
            .rect(0, 0, tabWidth - 4, 44)
            .fill({ color: 0xddcc86, alpha: 0.22 })
            .rect(0, 42, tabWidth - 4, 2)
            .fill(0xffe29c)
        )
      const title = label(
        node,
        name,
        tabWidth / 2 - (counts[i] === null ? 0 : 9),
        22,
        17,
        tab === i ? 0xffe29c : 0xc6e4d8
      )
      if (counts[i] !== null)
        label(node, String(counts[i]), title.x + title.width / 2 + 10, 17, 11, 0xc6e4d8)
      buttonFeedback(node, title)
      node.on('pointertap', () => show(i))
    })
    if (tab === 0) {
      const tax = q.income('commerce', c.commerce),
        harvest = q.income('agriculture', c.agriculture)
      const resource = [
        ['金钱', c.gold, 'Coins'],
        ['粮食', c.food, 'Wheat'],
        ['后备兵', c.reserveTroops, 'Swords'],
      ] as const
      resource.forEach(([name, value, iconName], i) => {
        const x = margin + ((i + 0.5) * contentWidth) / 3
        const title = label(area, name, x + 8, 148, 12, 0xc6e4d8)
        icon(area, iconName, x - title.width / 2 - 8, 142, 12)
        label(area, value.toLocaleString(), x, 175, 24, 0xffe29c)
        if (i) line(margin + (i * contentWidth) / 3, 140, margin + (i * contentWidth) / 3, 184)
      })
      line(margin, 195, w - margin, 195)
      label(
        area,
        `预计 ${tax.month}月收税 ${tax.amount} · ${harvest.month}月收粮 ${harvest.amount}`,
        w / 2,
        205,
        13,
        0xc6e4d8,
        contentWidth
      )
      const stats = [
        ['农业', c.agriculture, c.agricultureCap, 0x88cdb2, 'Wheat'],
        ['商业', c.commerce, c.commerceCap, 0xffe29c, 'Store'],
        ['民忠', c.loyalty, 100, 0xdb9175, 'Heart'],
        ['防灾', c.disasterPrevention, 100, 0x88cdb2, 'ShieldCheck'],
      ] as const
      const gap = 24,
        statWidth = (contentWidth - gap) / 2
      stats.forEach(([name, value, max, color, iconName], i) => {
        const x = margin + (i % 2) * (statWidth + gap),
          y = 234 + Math.floor(i / 2) * 42
        icon(area, iconName, x + 4, y - 7, 14)
        const title = label(area, name, x + 24, y, 14, 0xc6e4d8)
        title.anchor.x = 0
        const amount = label(
          area,
          `${value.toLocaleString()} / ${max.toLocaleString()}`,
          x + statWidth - 4,
          y,
          14,
          0xf8f4dd,
          statWidth - 90
        )
        amount.anchor.x = 1
        area.addChild(
          new Graphics()
            .rect(x + 4, y + 14, statWidth - 8, 4)
            .fill({ color: 0xacf4db, alpha: 0.2 })
            .rect(
              x + 4,
              y + 14,
              (statWidth - 8) * (max ? Math.max(0, Math.min(1, value / max)) : 0),
              4
            )
            .fill(color)
        )
      })
      line(margin, 307, w - margin, 307)
      const population = label(
        area,
        `人口  ${c.population.toLocaleString()}`,
        w / 2 + 8,
        327,
        14,
        0xc6e4d8
      )
      icon(area, 'UserRound', population.x - population.width / 2 - 20, 320, 14)
    } else if (tab === 3) {
      rows(
        area,
        w,
        h,
        142,
        items.map((i) => i.name + '   ' + itemEffectText(i)),
        undefined,
        scroll
      )
    } else {
      const people = tab === 1 ? officers : prisoners
      drawOfficerTable(area, game, margin, 138, contentWidth, h - 150, {
        mode: 'readonly',
        scrollOffset: scroll.offset,
        onScroll: (offset) => {
          scroll.offset = offset
        },
        officers: people,
        emptyText: tab === 1 ? '城中无驻守武将。' : '城中无俘虏。',
      })
    }
  }
  show(viewState.tab)
}
