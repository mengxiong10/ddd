import { ORIGINAL_TEXT as T, ORIGINAL_DIALOGS as D } from './original-messages'
import type { FeedbackItem } from './queue'
import type {
  Action,
  CityId,
  ReadonlyGameState,
  Game,
  ItemId,
  OfficerId,
  ReasonCode,
} from '../../core'

/** 中文反馈与可见性只在 UI 映射；完整原版文字集中于 original-messages.ts。
 * 台词选择只使用表现随机，不读取或消耗 GameState.rng。 */

/** 失败原因码 → 中文（穷举 Record 保证不漏码）。 */
const REASON_TEXT: Record<ReasonCode, string> = {
  'not-player-officer': '不能指挥非己方武将',
  'not-player-city': '只能处置己方城中的武将',
  'officer-not-found': T.STR_NOPERSON,
  'officer-busy': '该将本月已有任务',
  'officer-not-available': T.STR_NOPERSON,
  'is-captive': '该将为俘虏，无法执行',
  'city-not-found': '城池不存在',
  'gold-insufficient': T.NOTE_STR8,
  'stamina-insufficient': T.NOTE_STR9,
  'food-insufficient': '粮草不足', // 原版 citycmdd.c 出征校验内嵌文案
  'reserve-troops-insufficient': '后备兵不足',
  'target-city-not-found': '目标城池不存在',
  'target-is-self-city': T.NOTE_STR7,
  'target-not-friendly-city': T.NOTE_STR3,
  'target-not-enemy-city': T.NOTE_STR7,
  'target-is-friendly-city': T.NOTE_STR7,
  'target-not-adjacent': T.NOTE_STR4,
  'invalid-amount': '数量不合法',
  'exceeds-allocatable': T.NOTE_STR6,
  'exceeds-recruitable': '超出可征兵上限',
  'invalid-provisions': '随军粮草不合法',
  'agriculture-capped': T.NOTE_STR1,
  'commerce-capped': T.NOTE_STR2,
  'prevention-capped': T.NOTE_STR10,
  'invalid-campaign-size': T.STR_NOFIGHTER,
  'duplicate-officers': '出征名单重复',
  'officers-not-same-city': '出征武将须同城',
  'captive-not-found': T.STR_NOCAPTIVES,
  'captive-not-in-city': T.STR_NOCAPTIVES,
  'target-not-captive': '目标非俘虏',
  'item-not-found': T.STR_CNOGOODS,
  'item-not-in-city': T.STR_CNOGOODS,
  'item-undiscovered': '该道具尚未发现',
  'officer-items-full': T.STR_FULLGOODS,
  'item-not-held-by-officer': T.STR_NOGOODS,
  'target-not-found': '目标不存在',
  'target-not-enemy-officer': '需选择敌方武将',
  'target-not-enemy-governor': '需选择敌方太守',
  'target-not-enemy-lord': '需选择敌方君主',
  'cannot-induce-own-lord': '不能劝降我方君主',
  'city-power-insufficient': '实力不足，无法劝降',
  'already-wandering': '该将已在野',
  'cannot-banish-active-lord': '不能流放在任君主',
  'no-pending-succession': '当前无须拥立新君',
  'invalid-successor': '新君人选不合法',
  'no-pending-defense': '当前无须选择守军',
  'duplicate-defenders': '守军名单重复',
  'too-many-defenders': '守军过多',
  'invalid-defenders': '守军不合法',
  'battle-in-progress': '战斗进行中',
  'pending-succession': '请先拥立新君',
  'pending-defense': '请先处理守军来犯',
  'no-active-battle': '当前无进行中的战斗',
  'battle-ended': '战斗已结束',
  'unit-not-found-or-routed': '该单位不存在或已被击溃',
  'not-player-unit': '非我方单位',
  'unit-already-acted': '该单位本日已行动',
  'cannot-act-status': '该单位当前无法行动',
  'move-unreachable': '无法到达该处',
  'attack-out-of-range': '攻击超出射程',
  'no-enemy-at-target': '目标处无敌军',
  'cannot-cast-status': '该单位当前无法施法',
  'skill-not-found': '无此计谋',
  'skill-not-learned': '尚未习得该计谋',
  'mp-insufficient': '技能点不足',
  'weather-terrain-forbidden': '当前天气/地形不可施放',
  'target-required': '需选择目标',
  'skill-out-of-range': '目标超出范围',
  'no-unit-at-target': '目标处无单位',
  'skill-needs-enemy': '该计谋须对敌方施放',
  'skill-needs-ally': '该计谋须对友军施放',
  'weather-terrain-troop-forbidden': '当前天气/地形/兵种不可施放',
}

export function reasonText(reason: ReasonCode): string {
  return REASON_TEXT[reason]
}

const pick = (variants: readonly string[]): string =>
  variants[Math.floor(Math.random() * variants.length)]!

/** 一条反馈可展开为多段原版报告；每段独立计时，实际说话者与正文分离。 */
export interface FeedbackMessage {
  readonly text: string
  readonly speaker: { readonly id: OfficerId; readonly name: string } | null
  readonly duration: number
  readonly campaignCity?: string
}

const STATUS_TEXT = { famine: '饥荒', drought: '旱灾', flood: '水灾', riot: '暴动' } as const
const RECRUIT_LINES = [T.P_SAY_STR13, T.P_SAY_STR14, T.P_SAY_STR15, T.P_SAY_STR16]
const REFUSE_LINES = [T.P_SAY_STR17, T.P_SAY_STR18, T.P_SAY_STR19, T.P_SAY_STR20]
const SUBORN_FAIL_LINES = [T.P_SAY_STR1, T.P_SAY_STR2, T.P_SAY_STR3]
const SEARCH_LORD_LINES = [T.P_SAY_STR24, T.P_SAY_STR25, T.P_SAY_STR26]
const SEARCH_OFFICER_LINES = [T.P_SAY_STR21, T.P_SAY_STR22, T.P_SAY_STR23]
// 外交下令台词为本作补充，按执行人是否为君主选择称谓。
const DIPLOMACY_LINES = {
  entice: [
    ['我亲自去延揽此人，各位费心留守了。', '待我去见见这位贤才。'],
    ['属下这就前去招揽，主公静候佳音。', '我定尽力请他前来效力。'],
  ],
  alienate: [
    ['此事由我亲自前去，设法离间他们。', '我且去探探他对主上的心意。'],
    ['属下这就动身，设法离间他们。', '我会留意他与主上的嫌隙。'],
  ],
  instigate: [
    ['我去说动此人，叫他另立门户。', '此番策反，便由我亲自去办。'],
    ['属下这就去劝他自立，主公静候消息。', '我定尽力说动此人。'],
  ],
  induce: [
    ['我去与他商谈归降之事。', '此番劝降，便由我亲自去办。'],
    ['属下这就前去劝降，主公静候佳音。', '我定尽力说服他归降。'],
  ],
} as const
const REWARD_LINES = [T.P_SAY_STR10, T.P_SAY_STR11, T.P_SAY_STR12]
const CONFISCATE_LINES = [T.P_SAY_STR7, T.P_SAY_STR8, T.P_SAY_STR9]
const BEHEAD_LINES = [T.P_SAY_STR4, T.P_SAY_STR5, T.P_SAY_STR6]
const INDUCE_SUCCESS_LINES = [T.P_SAY_STR36, T.P_SAY_STR37, T.P_SAY_STR38, T.P_SAY_STR39]
const INDUCE_FAIL_LINES = [T.P_SAY_STR32, T.P_SAY_STR33, T.P_SAY_STR34, T.P_SAY_STR35]

/** 原版普通消息框（GamMsgBox / ShowConstStrMsg）：居中、无头像。 */
const notice = (text: string): FeedbackMessage => ({ text, speaker: null, duration: 2000 })

export function feedbackMessages(item: FeedbackItem, instance: Game): readonly FeedbackMessage[] {
  const game = instance.getSnapshot()
  const context = item.context
  const player = context?.playerLordId ?? game.playerLordId
  // 玩家继位会改 playerLordId；同次续月末中的新旧身份仍代表同一玩家。
  const isPlayerLord = (id: OfficerId | null | undefined) =>
    id === player || id === game.playerLordId
  const officerName = (id: OfficerId) =>
    context?.officers[id]?.name ?? game.officers[id]?.name ?? String(id)
  const cityName = (id: CityId) => context?.cityNames[id] ?? game.cities[id]?.name ?? String(id)
  const itemName = (id: ItemId) => context?.itemNames[id] ?? game.items[id]?.name ?? String(id)
  const ownedBy = (id: OfficerId) =>
    isPlayerLord(context?.officers[id] ? context.officers[id].lordId : game.officers[id]?.lordId)
  const report = (id: OfficerId, text: string): FeedbackMessage => ({
    text,
    speaker: { id, name: officerName(id) },
    duration: 3000,
  })
  const payload = item.payload
  if (payload.kind === 'failure') {
    const command = payload.command
    if (payload.reason === 'target-not-friendly-city' && command && 'targetCityId' in command) {
      const lord = context
        ? context.cityLords[command.targetCityId]
        : game.cities[command.targetCityId]?.lordId
      return [notice(lord === null ? T.NOTE_STR5 : T.NOTE_STR3)]
    }
    return [notice(reasonText(payload.reason))]
  }
  if (payload.kind === 'issued') {
    const action: Action = payload.action
    switch (action.type) {
      case 'entice':
      case 'alienate':
      case 'instigate':
      case 'induce':
        return [
          report(
            action.officerId,
            pick(DIPLOMACY_LINES[action.type][action.officerId === player ? 0 : 1])
          ),
        ]
      case 'search':
        return [
          report(
            action.officerId,
            pick(action.officerId === player ? SEARCH_LORD_LINES : SEARCH_OFFICER_LINES)
          ),
        ]
      case 'move':
      case 'transport':
        return [report(action.officerId, T.P_SAY_STR31)]
      case 'plunder':
        return [report(action.officerId, T.P_SAY_STR27)]
      case 'campaign': {
        const id = action.officerIds[0]!
        const officer = game.officers[id]
        if (!officer) return [notice(T.STR_ARMOUT)]
        const lines =
          id === player
            ? [
                '此行当安民。',
                '诸军随我，兴复山河！',
                '兵贵出奇，随我来。',
                '谁敢挡我！',
                '疾行，莫误战机！',
              ]
            : [
                '末将必不辱命。',
                '此战，正好建功！',
                '立功之日，莫忘行赏！',
                '先探明前路。',
                '让某打头阵！',
              ]
        return [
          {
            ...report(
              id,
              lines[officer.personality] + '进军' + cityName(action.targetCityId) + '！'
            ),
            duration: 2000,
          },
        ]
      }
      case 'suborn':
        return [report(action.officerId, T.P_SAY_STR41)]
      case 'reward':
        return action.officerId === player ? [] : [report(action.officerId, pick(REWARD_LINES))]
      case 'confiscate':
        return action.officerId === player ? [] : [report(action.officerId, pick(CONFISCATE_LINES))]
      case 'banquet':
        return action.officerId === player ? [] : [report(action.officerId, T.P_SAY_STR40)]
      case 'behead':
        return [report(action.captiveId, pick(BEHEAD_LINES))]
      default:
        return []
    }
  }

  const event = payload.event
  const lordName = (id: OfficerId) => (isPlayerLord(id) ? '我方' : officerName(id))
  switch (event.kind) {
    case 'strategy-started':
      return []
    case 'campaign-started': {
      if (event.interactive) return []
      const attacker = lordName(event.attackerLordId)
      const opponent =
        event.meeting && event.defenderLordId !== null
          ? ` · 对阵${officerName(event.defenderLordId)}军`
          : ''
      return [
        {
          ...notice(`${attacker}${T.STR_ATTACKC}${cityName(event.cityId)}${opponent}`),
          campaignCity: cityName(event.cityId),
        },
      ]
    }
    case 'campaign-result':
      return [
        {
          ...notice(
            isPlayerLord(event.winnerLordId)
              ? `${T.STR_OURS}${T.STR_WON}`
              : event.playerLost
                ? `${T.STR_OURS}${T.STR_LOST}`
                : `${officerName(event.winnerLordId)}${T.STR_WON}`
          ),
          campaignCity: cityName(event.cityId),
        },
      ]
    case 'campaign-captives':
      return [
        notice(
          officerName(event.officerId) + (event.count > 1 ? T.STR_CAV_NOTE2 : T.STR_CAV_NOTE1)
        ),
      ]
    case 'campaign-death':
      return [notice(officerName(event.officerId) + T.STR_PERSONOVER)]
  }
  // 月末命令使用执行当时势力；后续易主/被俘不会反向隐藏此前的报告。
  const actorIsPlayer = (id: OfficerId) =>
    event.actorLordId !== undefined ? isPlayerLord(event.actorLordId) : ownedBy(id)
  if ('officerId' in event && event.kind !== 'lord-instigated' && !actorIsPlayer(event.officerId))
    return []
  switch (event.kind) {
    case 'develop-done': {
      const forecast = instance.query.income(event.attr, event.newValue, event.delta)
      const benefit = event.attr === 'agriculture' ? '收粮' : '收税'
      return [
        report(
          event.officerId,
          `${event.attr === 'agriculture' ? T.STR_RP3 : T.STR_RP6}${event.newValue}${T.STR_RP4}${event.delta}${T.STR_RP5}${forecast.month}月预计${benefit} +${forecast.gain}。`
        ),
      ]
    }
    case 'govern-done':
      return [
        report(
          event.officerId,
          `${T.STR_RP8}${event.newPrevention}${T.STR_RP4}${event.delta}${T.STR_RP5}`
        ),
      ]
    case 'patrol-done':
      return [
        report(
          event.officerId,
          `${T.STR_RP7}${event.newLoyalty}${T.STR_RP4}${event.loyaltyDelta}${T.STR_RP5}`
        ),
      ]
    case 'search-none':
      return [report(event.officerId, T.STR_GETNOTHING)]
    case 'search-recruited':
      return [
        report(event.officerId, T.STR_GETGOODS + officerName(event.targetId)),
        report(event.targetId, pick(RECRUIT_LINES)),
      ]
    case 'search-found-not-recruited':
      return event.encounter === 'refused'
        ? [
            report(event.officerId, T.STR_GETGOODS + officerName(event.targetId)),
            report(event.targetId, pick(REFUSE_LINES)),
          ]
        : [report(event.officerId, T.STR_HEARPERSON)]
    case 'search-item':
      return [report(event.officerId, T.STR_GETGOODS + itemName(event.itemId))]
    case 'search-resource':
      return [
        report(
          event.officerId,
          (event.resource === 'gold' ? T.STR_GETSOME1 : T.STR_GETSOME2) + event.amount
        ),
      ]
    case 'plunder-done':
      return [
        report(
          event.officerId,
          `${T.P_SAY_STR28}${event.goldGained}${T.P_SAY_STR29}${event.foodGained}${T.P_SAY_STR30}`
        ),
      ]
    case 'transport-delivered':
      return [report(event.officerId, T.STR_RP9)]
    case 'transport-robbed':
      return [report(event.officerId, T.STR_RP10)]
    case 'suborn-result':
      return [report(event.captiveId, event.success ? T.STR_WONP : pick(SUBORN_FAIL_LINES))]
    case 'diplomacy-result': {
      let text: string
      switch (event.command) {
        case 'entice':
          text = pick(event.success ? D.enticeSuccess : D.enticeFailure)
          break
        case 'alienate': {
          const loyalty = event.targetLoyalty ?? game.officers[event.targetOfficerId]?.loyalty ?? 0
          const index = loyalty > 80 ? 0 : loyalty > 60 ? 1 : loyalty > 40 ? 2 : 3
          text = event.success ? D.alienateSuccess[index]! : D.alienateFailure[Math.min(index, 2)]!
          break
        }
        case 'instigate':
          text = pick(event.success ? D.instigateSuccess : D.instigateFailure)
          break
        case 'induce':
          text = pick(event.success ? INDUCE_SUCCESS_LINES : INDUCE_FAIL_LINES)
          break
      }
      return [report(event.targetOfficerId, text)]
    }
    case 'city-disaster': {
      const lord =
        event.cityLordId !== undefined
          ? event.cityLordId
          : (context?.cityLords[event.cityId] ?? game.cities[event.cityId]?.lordId)
      if (!isPlayerLord(lord)) return []
      const reporterId =
        event.reporterId !== undefined
          ? event.reporterId
          : (instance.query.governorOf(event.cityId)?.id ?? null)
      return reporterId === null
        ? []
        : [
            report(
              reporterId,
              `${cityName(event.cityId)}${T.STR_RP1}${STATUS_TEXT[event.status]}${T.STR_RP2}`
            ),
          ]
    }
    case 'lord-surrendered':
      // 玩家劝降已由目标君主回应；原版仅 AI 劝降成功时另出势力公告。
      return isPlayerLord(event.toLordId)
        ? []
        : [
            notice(
              `${officerName(event.fromLordId)}${T.STR_INDUCENOTE}${officerName(event.toLordId)}`
            ),
          ]
    case 'lord-instigated':
      return [notice(officerName(event.officerId) + T.STR_BEKINGED)]
    case 'lord-stricken':
      return [notice(T.STR_KING + officerName(event.lordId) + T.STR_DEAD)]
    case 'succession-pending':
      return [notice(T.STR_MAKENEWKING)]
    case 'lord-succeeded':
      return [notice(officerName(event.newLordId) + T.STR_BEKING)]
    case 'lord-eliminated':
      return [notice(officerName(event.lordId) + T.STR_OVER)]
    case 'battle-step':
    case 'battle-day':
    case 'battle-ended':
    case 'battle-attack':
    case 'city-recovered':
      return []
  }
}

/** 即时操作按本次提交前后的实值反馈，封顶时不虚报增量。 */
export function orderResult(
  item: FeedbackItem,
  before: ReadonlyGameState,
  after: ReadonlyGameState
) {
  const p = item.payload
  const change = (value: number) => (value > 0 ? '+' + value : String(value))
  if (p.kind === 'event' && p.event.kind === 'patrol-done') {
    const id = p.event.cityId
    return '人口 ' + change(after.cities[id]!.population - before.cities[id]!.population) + '。'
  }
  if (p.kind !== 'issued') return ''
  const a = p.action
  if (a.type === 'banquet') {
    const old = before.officers[a.officerId]!,
      next = after.officers[a.officerId]!
    return (
      '体力 ' + change(next.stamina - old.stamina) + ' · 忠诚 ' + change(next.loyalty - old.loyalty)
    )
  }
  if (a.type === 'trade') {
    const id = before.officers[a.officerId]!.cityId!
    const old = before.cities[id]!,
      next = after.cities[id]!
    return (
      old.name +
      ' · 金钱 ' +
      change(next.gold - old.gold) +
      ' · 粮食 ' +
      change(next.food - old.food)
    )
  }
  return ''
}
