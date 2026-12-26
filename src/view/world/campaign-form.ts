import { Container, Graphics } from 'pixi.js'
import { amountField } from '../widgets/amount'
import { confirmButton, option } from '../widgets/button'
import { clear } from '../widgets/container'
import { label } from '../widgets/text'
import { drawOfficerTable } from './officer-table'
import type { FormContext } from './form'

export function drawCampaign(
  { game, body, cityId, draft, w, h, submit }: FormContext,
  roster: { offset: number }
) {
  const state = game.getSnapshot()
  const city = state.cities[cityId]!
  const query = game.query
  const compact = h < 420
  const top = 54,
    bottom = h - 12
  let picked = [...(draft.officerIds ?? [])]
  let amount =
    draft.provisions ??
    (draft.awaiting === 'provisions' ? query.campaignPlan(cityId, picked).recommended : 0)
  function provisions() {
    clear(body)
    const ids = draft.officerIds ?? []
    const plan = query.campaignPlan(cityId, ids, amount)
    const left = (value: string, y: number, size = 13, color = 0xc6e4d8) => {
      const node = label(body, value, 20, y, size, color, w - 40)
      node.anchor.x = 0
      return node
    }
    left(`主将 ${state.officers[ids[0]!]?.name ?? '—'} · ${ids.length} 将 · ${plan.troops} 兵`, 70)
    body.addChild(
      new Graphics()
        .moveTo(20, 88)
        .lineTo(w - 20, 88)
        .stroke({ width: 1, color: 0xbbdfd1, alpha: 0.29 })
    )
    left(`随军粮草上限 ${city.food}`, 108)
    const info = left('', 134, 14, 0xf8f4dd)
    const refresh = () => {
      const current = query.campaignPlan(cityId, ids, amount)
      info.text = `日耗约 ${current.daily} · ${current.days === null ? '当前不耗粮' : `可供约 ${current.days} 日`} · 留城 ${current.left} 粮`
    }
    const choices = [
      ...plan.presets.map((p) => ({ title: `${p.days}日`, food: p.food })),
      { title: '全部', food: city.food },
    ]
    const choiceWidth = (w - 40) / choices.length
    const presets = body.addChild(new Container())
    function drawPresets() {
      clear(presets)
      choices.forEach((choice, i) => {
        option(
          presets,
          choice.title,
          20 + i * choiceWidth,
          155,
          choiceWidth,
          44,
          () => {
            amount = choice.food
            provisions()
          },
          choice.food === amount
        )
      })
    }
    drawPresets()
    const confirmWidth = Math.min(176, (w - 52) * 0.36)
    const confirm = confirmButton(
      body,
      `确定粮草（${amount}）`,
      w - 20 - confirmWidth,
      h - 56,
      confirmWidth,
      44,
      () => submit({ slot: 'provisions', provisions: amount })
    )
    const field = amountField(w - 52 - confirmWidth, 1, city.food, amount, (n) => {
      amount = n
      drawPresets()
      confirm.update(`确定粮草（${amount}）`)
      refresh()
    })
    body.addChild(field).position.set(8, h - 55)
    refresh()
    return
  }
  function members() {
    clear(body)
    const footer = 76
    drawOfficerTable(body, game, 20, top, w - 40, bottom - top - footer, {
      mode: 'multi',
      scrollOffset: roster.offset,
      onScroll: (offset) => {
        roster.offset = offset
      },
      officers: query.officersInCity(cityId, { onlyAvailable: true }),
      selectedIds: picked,
      onToggle: (id) => {
        picked = picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id]
        members()
      },
      onLead: (id) => {
        picked = [id, ...picked.filter((v) => v !== id)]
        members()
      },
      emptyText: '城中无可用武将。',
    })
    const plan = query.campaignPlan(cityId, picked)
    const summary = label(
      body,
      `出征 ${picked.length} 将 ${plan.troops} 兵 · 留守 ${plan.remaining} 将 ${plan.guardTroops} 兵`,
      20,
      bottom - 62,
      compact ? 12 : 13,
      0xd7dac4,
      (w - 52) * 0.55
    )
    summary.anchor.x = 0
    const leadAdvice = label(
      body,
      `${picked.length ? `主将 ${state.officers[picked[0]!]!.name}` : '首选为主将'} · 主将被击溃即败`,
      w - 20,
      bottom - 62,
      compact ? 12 : 13,
      0xb5ccc4,
      (w - 52) * 0.45
    )
    leadAdvice.anchor.x = 1
    const enabled = picked.length > 0 && picked.length <= plan.limit && city.food > 0
    confirmButton(
      body,
      !city.food
        ? '城内无粮，无法出征'
        : picked.length > plan.limit
          ? `最多出征 ${plan.limit} 将`
          : `确定名单（${picked.length}）`,
      20,
      bottom - 44,
      w - 40,
      44,
      () => submit({ slot: 'campaign-members', officerIds: picked }),
      enabled
    )
    return
  }
  if (draft.awaiting === 'provisions') provisions()
  else members()
}
