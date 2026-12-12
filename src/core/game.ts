import type { GameState } from './game-state'
import type { OfficerId } from './shared/ids'
import type { GameConfig } from './shared/config'
import type { CommandCheck } from './shared/command'
import type { WithCheck } from './shared/outcome'
import { DEFAULT_CONFIG } from './shared/config'
import { type EconomyAction, isEconomyAction, economyCan, economyCall } from './economy'
import {
  endMonthWithEvents,
  resumeMonth,
  chooseSuccessor,
  chooseDefenders,
  canChooseDefenders,
  canEndMonth,
} from './turn/end-month'
import { canChooseSuccessor } from './world/succession'
import { canBattle, reduceBattleWithEvents, type BattleAction } from './military/battle'

/**
 * 阶段推进动作（非经营命令）：由 game.ts 直接分派，各自保留阶段守卫。
 * battle 委派 military/battle；resumeMonth/endMonth/chooseSuccessor/chooseDefenders 委派 turn。
 */
export type PhaseAction =
  | { type: 'battle'; action: BattleAction } // 战斗推进（单包装委派 military/battle，不需 config）
  | { type: 'resumeMonth' } // 战斗分胜负后续跑月末（写回 + 续 campaign/尾段）
  | { type: 'chooseSuccessor'; officerId: OfficerId } // 玩家君主遭劫后手动立新君（续跑月末）
  | { type: 'chooseDefenders'; officerIds: readonly OfficerId[] } // AI 进攻玩家城后玩家选守军开战/弃守
  | { type: 'endMonth' }

/**
 * 对外可派发的动作 = 经营命令（EconomyAction，注册于 economy/index）+ 阶段动作（PhaseAction）。
 * 所有状态变更只经由 apply 这一入口。
 */
export type Action = EconomyAction | PhaseAction

/** 校验动作能否执行；经营动作读注册表检查，阶段动作读各自守卫，供 UI 预判。 */
export function canApply(
  state: GameState,
  action: Action,
  config: GameConfig = DEFAULT_CONFIG
): CommandCheck {
  if (isEconomyAction(action)) return economyCan(state, action, config)
  switch (action.type) {
    case 'battle':
      return canBattle(state, action.action)
    case 'resumeMonth':
      return { ok: true }
    case 'chooseSuccessor':
      return canChooseSuccessor(state, action.officerId)
    case 'chooseDefenders':
      return canChooseDefenders(state, action.officerIds)
    case 'endMonth':
      return canEndMonth(state)
  }
}

/**
 * 下令结果（`18-command-feedback`）：校验结果（ok/reason）与 状态/事件 并列。
 * = CommandCheck & WithEvents<GameState> = { ok, reason?, state, events }。
 */
export type CommandResult = WithCheck<GameState>

/**
 * 富入口：按 action 分派，返回 CommandResult（ok/reason/state/events 一次到手，`18-command-feedback`）。
 * 经营命令委派注册表的统一执行器（检查只跑一次，统一固定扣费/效果/入队）；
 * 阶段动作直接转发领域执行器自报告的结果，不再外层重复校验。
 */
export function applyWithEvents(
  state: GameState,
  action: Action,
  config: GameConfig = DEFAULT_CONFIG
): CommandResult {
  if (isEconomyAction(action)) return economyCall(state, action, config)
  switch (action.type) {
    case 'battle':
      return reduceBattleWithEvents(state, action.action)
    case 'resumeMonth':
      return resumeMonth(state, config)
    case 'chooseSuccessor':
      return chooseSuccessor(state, action.officerId, config)
    case 'chooseDefenders':
      return chooseDefenders(state, action.officerIds, config)
    case 'endMonth':
      return endMonthWithEvents(state, config)
  }
}

/** 唯一状态变更入口（简化包装）：丢弃 ok/reason/事件、只取新状态；行为与既往逐字节一致。 */
export function apply(
  state: GameState,
  action: Action,
  config: GameConfig = DEFAULT_CONFIG
): GameState {
  return applyWithEvents(state, action, config).state
}
