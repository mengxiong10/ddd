import { buttonFeedback, optionBackground, optionHover } from '../widgets/button'
import { scrollArea } from '../widgets/scroll-area'
import { Container, Graphics, Rectangle } from 'pixi.js'
import type { Game, Officer } from '../../core'
import { TROOP_LABEL } from '../labels'
import { label } from '../widgets/text'
import { portrait } from '../widgets/portrait'

type Common = {
  readonly officers: readonly Officer[]
  readonly emptyText?: string
  readonly scrollOffset?: number
  readonly onScroll?: (offset: number) => void
}
export type OfficerTableOptions = Common &
  (
    | { readonly mode: 'readonly' }
    | { readonly mode: 'single'; readonly onSelect: (id: number) => void }
    | {
        readonly mode: 'multi'
        readonly selectedIds: readonly number[]
        readonly onToggle: (id: number) => void
        readonly onLead: (id: number) => void
      }
  )

/** One officer per row, with fixed header and a separate commander touch target. */
export function drawOfficerTable(
  parent: Container,
  game: Game,
  x: number,
  y: number,
  width: number,
  height: number,
  props: OfficerTableOptions
): void {
  const state = game.getSnapshot(),
    q = game.query
  if (!props.officers.length) {
    label(
      parent,
      props.emptyText ?? '暂无可选武将。',
      x + width / 2,
      y + 30,
      16,
      0xc6e4d8,
      width - 20
    )
    return
  }
  const local =
    props.mode === 'multi' ||
    (props.mode === 'single' &&
      props.officers.every(
        (o) => o.cityId === props.officers[0]?.cityId && o.lordId === state.playerLordId
      ))
  const multi = props.mode === 'multi'
  // Keep every value readable at the 760px landscape viewport without truncating names.
  const fixed = [146, ...(multi ? [62] : []), ...(!local ? [64, 64] : []), 52, 52, 52, 52, 52, 56]
  const minWidth = local ? 540 : 660
  const tableWidth = Math.max(minWidth, width)
  const fixedWidth = fixed.reduce((a, b) => a + b, 0)
  const columns = [...fixed, Math.max(80, tableWidth - fixedWidth)]
  const scale = width / columns.reduce((a, b) => a + b, 0)
  const centers: number[] = []
  let edge = 0
  for (const size of columns) {
    centers.push(edge + (size * scale) / 2)
    edge += size * scale
  }
  const headings = [
    '武将',
    ...(multi ? ['主将'] : []),
    ...(!local ? ['归属', '城市'] : []),
    '武',
    '智',
    '体力',
    '忠诚',
    '兵力',
    '兵种',
    '装备',
  ]
  parent.addChild(
    new Graphics()
      .moveTo(x, y + 32)
      .lineTo(x + width, y + 32)
      .stroke({ width: 1, color: 0xbbdfd1, alpha: 0.29 })
  )
  headings.forEach((s, i) => {
    const heading = label(
      parent,
      s,
      x + (i === 0 ? (multi ? 58 : 36) * scale : centers[i]!),
      y + 16,
      14,
      0xc6e4d8,
      columns[i]! * scale - 4
    )
    if (i === 0) heading.anchor.x = 0
  })
  const rowHeight = 44
  const area = scrollArea(
    parent,
    x,
    y + 33,
    width,
    Math.max(24, height - 33),
    props.officers.length * rowHeight,
    props.scrollOffset,
    props.onScroll
  )
  props.officers.forEach((o, rowIndex) => {
    const row = area.content.addChild(new Container())
    row.y = rowIndex * rowHeight
    const selected = multi && props.selectedIds.includes(o.id)
    if (selected)
      row.addChild(
        new Graphics()
          .rect(0, 0, width, rowHeight)
          .fill({ color: 0xddcc86, alpha: 0.22 })
          .rect(0, 0, 3, rowHeight)
          .fill(0xffe29c)
      )
    if (rowIndex < props.officers.length - 1)
      row.addChild(
        new Graphics()
          .moveTo(0, rowHeight)
          .lineTo(width, rowHeight)
          .stroke({ width: 1, color: 0xbbdfd1, alpha: 0.29 })
      )
    if (props.mode !== 'readonly') {
      if (!selected) optionHover(row, optionBackground(row, width - 9, rowHeight - 1))
      row.eventMode = 'static'
      row.cursor = 'pointer'
      row.hitArea = new Rectangle(0, 0, width - 9, rowHeight - 1)
      row.on('pointertap', () => {
        if (!area.canTap()) return
        if (props.mode === 'single') props.onSelect(o.id)
        else if (props.mode === 'multi') props.onToggle(o.id)
      })
    }
    const nameWidth = columns[0]! * scale
    if (multi) {
      row.addChild(new Graphics().rect(4, 14, 15, 15).stroke({ width: 1, color: 0xdfc689 }))
      if (selected) label(row, '✓', 11.5, 21.5, 13, 0xffe29c)
    }
    const px = multi ? 24 : 4
    portrait(row, o.id, px, 2, 40)
    const officerName = label(
      row,
      o.name,
      px + 44,
      22,
      15,
      selected ? 0xffe29c : 0xf8f4dd,
      nameWidth - px - 44
    )
    officerName.anchor.x = 0
    const effective = q.effectiveOfficer(o.id)
    const values = [
      ...(!local
        ? [
            o.lordId === null ? '在野' : (state.officers[o.lordId]?.name ?? '—'),
            o.cityId === null ? '—' : (state.cities[o.cityId]?.name ?? '—'),
          ]
        : []),
      String(effective.force),
      String(effective.intelligence),
      String(o.stamina),
      String(q.officerLoyalty(o.id)),
      o.troops.toLocaleString(),
      TROOP_LABEL[q.effectiveTroopType(o.id)],
      q
        .itemsOfOfficer(o.id)
        .map((i) => i.name)
        .join('、') || '—',
    ]
    values.forEach((s, i) => {
      const col = i + 1 + (multi ? 1 : 0)
      label(
        row,
        s,
        centers[col]!,
        22,
        14,
        selected ? 0xffe29c : 0xf8f4dd,
        columns[col]! * scale - 5
      )
    })
    if (multi && selected) {
      const lead = props.selectedIds[0] === o.id
      const button = row.addChild(new Container())
      button.position.set(nameWidth, 0)
      const buttonWidth = columns[1]! * scale
      button.hitArea = new Rectangle(0, 0, buttonWidth, rowHeight)
      button.eventMode = 'static'
      button.cursor = 'pointer'
      if (lead)
        button.addChild(
          new Graphics()
            .rect((buttonWidth - 37) / 2, 9, 37, 26)
            .stroke({ width: 1, color: 0xffe29c })
        )
      else
        button.addChild(
          new Graphics()
            .moveTo((buttonWidth - 28) / 2, 30)
            .lineTo((buttonWidth + 28) / 2, 30)
            .stroke({ width: 1, color: 0xffe29c })
        )
      const title = label(button, lead ? '主将' : '改任', buttonWidth / 2, 22, 14, 0xffe29c)
      buttonFeedback(button, title)
      button.on('pointertap', () => {
        if (area.canTap() && !lead) props.onLead(o.id)
      })
      button.on('pointertap', (e) => e.stopPropagation())
    }
  })
}
