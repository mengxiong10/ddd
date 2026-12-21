export type { GameState, PendingCommand } from './game-state'
export type { EconomyAction } from './economy'
export type { Action } from './game'
export type { CommandCheck, ReasonCode } from './shared/command'
export type { OutcomeEvent } from './shared/outcome'
export type { CityId, OfficerId, ItemId } from './shared/ids'
export type { City, CityStatus } from './world/city'
export type { Officer, Personality } from './world/officer'
export type { Item } from './world/item'
export type { TroopType } from './world/troop-type'
export type { TradeMode } from './economy/city-commands'
export type { Position } from './shared/position'
export type { Adjacency } from './world/adjacency'
export type { SkillId, SkillDef } from './military/battle-skill'
export type { Terrain, BattleMap } from './military/battle-map'
export type {
  BattleState,
  BattleUnit,
  BattleAction,
  BattleSide,
  BattleMode,
  BattleOutcome,
} from './military/battle'
export type { Weather } from './military/battle-weather'
export type { BattleStatus } from './military/battle-status'

export { createGame } from './session'
export type { Game, DispatchResult, ReadonlyGameState } from './session'
export type { GameQueries } from './queries'
export type { FeedbackContext } from './feedback'
export type { GameConfig } from './shared/config'
export { DEFAULT_CONFIG } from './shared/config'
export { MAX_BATTLE_UNITS } from './military/battle'
export { GRID_SIZE, MAX_DAYS } from './military/battle-map'
export type { BattleStepEvent, BattleDayEvent } from './shared/outcome'

import { SKILL_DEFS as skills } from './military/battle-skill'
import { freeze } from './readonly'
export const SKILL_DEFS = freeze(skills)
