import { COMMAND_GROUPS } from './command-draft'
import { STATUS_LABEL } from '../labels'
import { label } from '../widgets/text'
import { drawOfficerTable } from './officer-table'
import type { FormContext } from './form'

export function drawOfficers(
  { game, body, cityId, draft, w, h, submit }: FormContext,
  top: number,
  scroll: { offset: number }
) {
  const state = game.getSnapshot()
  const query = game.query
  const city = state.cities[cityId]!
  const compact = h < 420
  const bottom = h - 12
  const executor = draft.awaiting === 'executor'
  const officers = executor
    ? query
        .officersInCity(cityId)
        .filter(
          (o) => o.lordId === state.playerLordId && query.canSelectExecutor(draft.command, o.id)
        )
    : draft.awaiting === 'captive'
      ? query.captivesInCity(cityId)
      : Object.values(state.officers).filter(
          (o) =>
            draft.officerId !== undefined &&
            query.isSelectableDiplomacyTarget(draft.command, draft.officerId, o.id)
        )
  const advice = executor && COMMAND_GROUPS.develop.includes(draft.command)
  const footerHeight = advice ? 36 : 0
  drawOfficerTable(body, game, 20, top, w - 40, bottom - top - footerHeight, {
    mode: 'single',
    scrollOffset: scroll.offset,
    onScroll: (offset) => {
      scroll.offset = offset
    },
    officers,
    emptyText: executor
      ? '城中无可用武将。'
      : draft.awaiting === 'captive'
        ? '城中无俘虏。'
        : '暂无可选目标。',
    onSelect: (id) =>
      submit(
        executor
          ? { slot: 'executor', officerId: id }
          : draft.awaiting === 'captive'
            ? { slot: 'captive', captiveId: id }
            : { slot: 'target-officer', targetOfficerId: id }
      ),
  })
  if (advice) {
    const costs = game.getConfig().costs
    const [gold, stamina] = costs[draft.command as keyof typeof costs] ?? [0, 0]
    const costText = label(
      body,
      `金钱 ${city.gold}${gold ? ` · 耗金 ${gold}` : ''}${stamina ? ` · 耗体力 ${stamina}` : ''}`,
      20,
      bottom - 10,
      compact ? 12 : 14,
      0xd7dac4,
      (w - 52) * 0.4
    )
    costText.anchor.x = 0
    const prices = query.tradePrices()
    let effect =
      (
        {
          search: '智力影响寻访人才、宝物和钱粮的收获，月末回报',
          govern: `${STATUS_LABEL[city.status]} · 防灾 ${city.disasterPrevention}/100 · 平息灾害，提高防灾`,
          patrol: `民忠 ${city.loyalty}/100 · 提高民忠与人口`,
          trade: `存粮 ${city.food} · 买 ${prices.buy} 金/粮 · 卖 ${prices.sell} 金/粮`,
          banquet: '恢复体力，非君主还可增加忠诚',
          move: '月末移驻己方城池',
          transport: '月末运抵己方城池，途中有被劫风险',
        } as Partial<Record<typeof draft.command, string>>
      )[draft.command] ?? ''
    if (draft.command === 'reclaim' || draft.command === 'commerce') {
      const agriculture = draft.command === 'reclaim',
        attr = agriculture ? 'agriculture' : 'commerce'
      const income = query.income(attr, city[attr])
      effect = `${agriculture ? '农业' : '商业'} ${city[attr]}/${agriculture ? city.agricultureCap : city.commerceCap} · 智力影响增量 · ${income.month}月预计${agriculture ? '收粮' : '收税'} ${income.amount}`
    }
    const effectText = label(
      body,
      effect,
      w - 20,
      bottom - 10,
      compact ? 12 : 14,
      0xb5ccc4,
      (w - 52) * 0.6
    )
    effectText.anchor.x = 1
  }
}
