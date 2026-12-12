import type { GameState, PendingCommand } from '../game-state'
import type { CityId, ItemId, OfficerId } from '../shared/ids'
import type { Cost, GameConfig } from '../shared/config'
import type { CommandCheck, ReasonCode } from '../shared/command'
import {
  commandOk,
  commandFail,
  withEvents,
  type WithEvents,
  type WithCheck,
} from '../shared/outcome'
import type { City } from '../world/city'
import { spendGold } from '../world/city'
import { spendStamina, type Officer } from '../world/officer'
import type { TradeMode } from './city-commands'

export type EconomyAction =
  | { type: 'reclaim'; officerId: OfficerId } // 开垦 -> agriculture
  | { type: 'commerce'; officerId: OfficerId } // 招商 -> commerce
  | { type: 'recruit'; officerId: OfficerId; amount: number } // 征兵（占人）
  | { type: 'allocate'; officerId: OfficerId; amount: number } // 分配（不占人）
  | { type: 'plunder'; officerId: OfficerId } // 掠夺（占人，效果延到月末）
  | { type: 'scout'; officerId: OfficerId; targetCityId: CityId } // 侦察（占人，即时）
  | { type: 'campaign'; officerIds: readonly OfficerId[]; targetCityId: CityId; provisions: number } // 出征（占人，月末交互式）
  | { type: 'reward'; officerId: OfficerId; itemId: ItemId } // 赏赐（不占人，即时）
  | { type: 'confiscate'; officerId: OfficerId; itemId: ItemId } // 没收（不占人，即时）
  | { type: 'patrol'; officerId: OfficerId } // 出巡（占人，即时）
  | { type: 'banquet'; officerId: OfficerId } // 宴请（不占人，即时）
  | { type: 'trade'; officerId: OfficerId; mode: TradeMode; amount: number } // 交易（占人，即时）
  | { type: 'move'; officerId: OfficerId; targetCityId: CityId } // 移动（占人，效果延到月末）
  | {
      type: 'transport'
      officerId: OfficerId
      targetCityId: CityId
      food: number
      gold: number
      troops: number
    } // 输送（占人，效果延到月末）
  | { type: 'search'; officerId: OfficerId } // 搜寻（占人，效果延到月末）
  | { type: 'suborn'; officerId: OfficerId; captiveId: OfficerId } // 招降（占人，效果延到月末）
  | { type: 'entice'; officerId: OfficerId; targetOfficerId: OfficerId } // 招揽（占人，月末）
  | { type: 'alienate'; officerId: OfficerId; targetOfficerId: OfficerId } // 离间（占人，月末）
  | { type: 'instigate'; officerId: OfficerId; targetOfficerId: OfficerId } // 策反（占人，月末）
  | { type: 'induce'; officerId: OfficerId; targetOfficerId: OfficerId } // 劝降（占人，月末）
  | { type: 'behead'; captiveId: OfficerId } // 处斩（不占人，即时）
  | { type: 'banish'; officerId: OfficerId } // 流放（不占人，即时）
  | { type: 'govern'; officerId: OfficerId } // 治理（占人，即时）

export type EconomyType = EconomyAction['type']
type Actions = { [A in EconomyAction as A['type']]: A }
export type ActionOf<T extends EconomyType> = Actions[T]

/** 上下文只取数据，不补充校验；有序 checks 先确认实体存在，再使用对应字段。 */
interface CommandContext {
  readonly state: GameState
  readonly config: GameConfig
  readonly cost: Cost
  readonly officer: Officer
  readonly city: City
}
export type Context<T extends EconomyType = EconomyType> = CommandContext & {
  readonly action: ActionOf<T>
}

export type Rule<T extends EconomyType = EconomyType> = readonly [
  reason: ReasonCode,
  allows: (c: Context<T>) => boolean,
]
export type Effect<T extends EconomyType = EconomyType> = (c: Context<T>) => WithEvents<GameState>
export interface Command<T extends EconomyType> {
  readonly checks: readonly Rule<T>[]
  readonly effect?: Effect<T>
  readonly pending?: 'actor' | 'action'
  readonly run?: (
    state: GameState,
    command: Extract<PendingCommand, { type: T }>,
    config: GameConfig
  ) => WithEvents<GameState>
}

export function context<T extends EconomyType>(
  state: GameState,
  action: ActionOf<T>,
  config: GameConfig
): Context<T> {
  const id =
    'officerId' in action
      ? action.officerId
      : 'officerIds' in action
        ? action.officerIds[0]
        : action.captiveId
  const officer = state.officers[id!]!
  const cost = config.costs[action.type as keyof GameConfig['costs']] ?? [0, 0]
  return { state, action, config, cost, officer, city: state.cities[officer?.cityId ?? 0]! }
}

/** 预判和执行共用；遇首个失败即停，不扣费、不取随机数。 */
export function check<T extends EconomyType>(c: Context<T>, spec: Command<T>): CommandCheck {
  for (const [reason, allows] of spec.checks) if (!allows(c)) return { ok: false, reason }
  return { ok: true }
}

export function issue<T extends EconomyType>(
  c: Context<T>,
  spec: Command<T>
): WithCheck<GameState> {
  const checked = check(c, spec)
  if (!checked.ok) return commandFail(checked, c.state)
  const [gold, stamina] = c.cost
  const paid = {
    ...c.state,
    ...(gold !== 0 && { cities: { ...c.state.cities, [c.city.id]: spendGold(c.city, gold) } }),
    ...(stamina !== 0 && {
      officers: { ...c.state.officers, [c.officer.id]: spendStamina(c.officer, stamina) },
    }),
  }
  const result = spec.effect?.(context(paid, c.action, c.config)) ?? withEvents(paid)
  const pending =
    spec.pending === 'actor' ? { type: c.action.type, officerId: c.officer.id } : c.action
  const next = spec.pending
    ? {
        ...result.state,
        pendingCommands: [...result.state.pendingCommands, pending as PendingCommand],
      }
    : result.state
  return commandOk(next, result.events)
}
