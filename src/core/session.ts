import { createQueries, type GameQueries } from './queries'
import { feedbackContext, type FeedbackContext } from './feedback'
import type { GameState } from './game-state'
import { applyWithEvents, canApply, type Action } from './game'
import { DEFAULT_CONFIG, type GameConfig } from './shared/config'
import type { CommandCheck, ReasonCode } from './shared/command'
import type { OutcomeEvent } from './shared/outcome'
import { freeze, type DeepReadonly } from './readonly'

export type ReadonlyGameState = DeepReadonly<GameState>
export interface DispatchResult extends CommandCheck {
  readonly events: DeepReadonly<readonly OutcomeEvent[]>
  readonly context?: FeedbackContext
}
export interface Game {
  readonly query: GameQueries
  getSnapshot(): ReadonlyGameState
  getConfig(): DeepReadonly<GameConfig>
  canDispatch(action: Action): CommandCheck
  dispatch(action: Action): DispatchResult
  subscribe(listener: () => void): () => void
}

/** Ownership is an SDK input constraint, never part of the actor-agnostic reducer. */
function ownership(state: GameState, action: Action): ReasonCode | undefined {
  if (action.type === 'banish' || action.type === 'behead') {
    const officer = state.officers[action.type === 'behead' ? action.captiveId : action.officerId]
    const city = officer?.cityId == null ? undefined : state.cities[officer.cityId]
    return city && city.lordId !== state.playerLordId ? 'not-player-city' : undefined
  }
  const ids =
    action.type === 'campaign'
      ? action.officerIds
      : 'officerId' in action && action.type !== 'chooseSuccessor'
        ? [action.officerId]
        : []
  return ids.some((id) => state.officers[id] && state.officers[id]!.lordId !== state.playerLordId)
    ? 'not-player-officer'
    : undefined
}

export function createGame(initialState: GameState, config: GameConfig = DEFAULT_CONFIG): Game {
  let state: GameState = freeze(structuredClone(initialState))
  const settings = freeze(structuredClone(config))
  const listeners = new Set<() => void>()
  return {
    query: Object.freeze(createQueries(() => state, settings)),
    getSnapshot: () => state,
    getConfig: () => settings,
    canDispatch(action) {
      const reason = ownership(state, action)
      return reason ? { ok: false, reason } : canApply(state, action, settings)
    },
    dispatch(action) {
      const reason = ownership(state, action)
      if (reason)
        return freeze({
          ok: false,
          reason,
          events: [],
          context: feedbackContext(state, state, [action]),
        })
      const before = state
      const { state: next, ...result } = applyWithEvents(state, action, settings)
      const response = freeze({
        ...result,
        ...(action.type !== 'battle' && {
          context: feedbackContext(before, next, [action, ...result.events]),
        }),
      })
      if (next !== state) {
        state = freeze(next)
        for (const listener of [...listeners]) listener()
      }
      return response
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
