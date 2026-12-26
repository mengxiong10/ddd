import { scrollArea } from '../widgets/scroll-area'
import { Container } from 'pixi.js'
import type { Action, Game } from '../../core'
import { advanceDraft, draftToAction, type CommandDraft, type DraftInput } from './command-draft'
import { itemEffectText } from '../labels'
import { reasonText } from '../feedback/messages'
import { option, setEnabled } from '../widgets/button'
import { label } from '../widgets/text'
import { drawOfficers } from './officer-form'
import { drawCampaign } from './campaign-form'
import { drawAmount } from './amount-form'

type Collect = Extract<CommandDraft, { kind: 'collect' }>

export interface FormContext {
  body: Container
  game: Game
  cityId: number
  draft: Collect
  w: number
  h: number
  submit: (input: DraftInput) => void
  fire: (action: Action) => void
}

/** All command argument collection uses the existing framework-free draft machine. */
export function drawForm(
  panel: Container,
  w: number,
  h: number,
  game: Game,
  cityId: number,
  draft: Collect,
  onDraft: (d: CommandDraft) => void,
  fire: (a: Action) => void,
  campaignRoster: { offset: number },
  scrollOffsets: Record<string, { offset: number }>
): void {
  const body = panel.addChild(new Container())
  const state = game.getSnapshot(),
    query = game.query
  const compact = h < 420
  const font = compact ? 14 : 16
  const submit = (input: DraftInput) => {
    const next = advanceDraft(draft, input)
    const action = draftToAction(next)
    if (action) fire(action)
    else onDraft(next)
  }
  const text = (s: string, y: number, size = font) =>
    label(body, s, w / 2, y, size, 0xc6e4d8, w - 44)
  const context = { body, game, cityId, draft, w, h, submit, fire }
  const scroll = (scrollOffsets[draft.awaiting] ??= { offset: 0 })
  if (draft.awaiting === 'provisions' || draft.awaiting === 'campaign-members') {
    drawCampaign(context, campaignRoster)
    return
  }
  let top = 54
  if (draft.awaiting !== 'executor') {
    const summary = draft.officerIds
      ? `主将 ${state.officers[draft.officerIds[0]!]!.name} · ${draft.officerIds.length} 将 · ${query.campaignPlan(cityId, draft.officerIds).troops} 兵`
      : draft.officerId !== undefined
        ? `执行武将：${state.officers[draft.officerId]?.name ?? '—'}`
        : ''
    if (summary || draft.targetCityId !== undefined) {
      text(
        summary +
          (draft.targetCityId !== undefined
            ? ` · 目标：${state.cities[draft.targetCityId]?.name ?? '—'}`
            : ''),
        top + 10
      )
      top += 30
    }
  }
  const bottom = h - 12
  if (
    draft.awaiting === 'executor' ||
    draft.awaiting === 'captive' ||
    draft.awaiting === 'target-officer'
  ) {
    drawOfficers(context, top, scroll)
    return
  }
  if (draft.awaiting === 'item') {
    const items =
      draft.command === 'confiscate' && draft.officerId !== undefined
        ? query.itemsOfOfficer(draft.officerId)
        : query.itemsInCity(cityId).filter((i) => i.discovered)
    if (!items.length) {
      text('无可选道具。', top + 25)
      return
    }
    const area = scrollArea(
      body,
      18,
      top,
      w - 36,
      bottom - top,
      items.length * 80,
      scroll.offset,
      (offset) => {
        scroll.offset = offset
      }
    )
    items.forEach((item, i) => {
      const action = draftToAction(advanceDraft(draft, { slot: 'item', itemId: item.id }))
      const check = action ? game.canDispatch(action) : null
      const choice = option(area.content, item.name, 0, i * 80, 150, 42, () => {
        if (area.canTap() && action) fire(action)
      })
      if (!check?.ok) {
        setEnabled(choice, false)
      }
      label(
        area.content,
        itemEffectText(item),
        156 + (w - 210) / 2,
        i * 80 + 21,
        font,
        0xf8f4dd,
        w - 220
      )
      if (check && !check.ok && check.reason)
        label(
          area.content,
          reasonText(check.reason),
          (w - 48) / 2,
          i * 80 + 57,
          13,
          0xffb69d,
          w - 70
        )
    })
    return
  }
  if (draft.awaiting === 'target-city') {
    text('请在地图上点选目标城（高亮闪烁处）。', top + 30)
    return
  }
  drawAmount(context, top)
}
