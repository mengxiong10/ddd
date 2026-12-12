import type { OfficerId } from '../../core'
import type { ScenarioId } from '../../data/scenarios'

export interface OpeningFlow {
  readonly step: 'cover' | 'scenario' | 'lord'
  readonly scenarioId: ScenarioId | null
  readonly lordId: OfficerId | null
}

type OpeningAction =
  | { readonly type: 'open' }
  | {
      readonly type: 'scenario'
      readonly scenarioId: ScenarioId
      readonly firstLordId: OfficerId | null
    }
  | { readonly type: 'lord'; readonly lordId: OfficerId }
  | { readonly type: 'back' }

export function openingFlowReducer(state: OpeningFlow, action: OpeningAction): OpeningFlow {
  switch (action.type) {
    case 'open':
      return { ...state, step: 'scenario' }
    case 'scenario':
      if (state.step !== 'scenario') return state
      return state.scenarioId === action.scenarioId
        ? { ...state, step: 'lord' }
        : { step: 'scenario', scenarioId: action.scenarioId, lordId: action.firstLordId }
    case 'lord':
      return state.step === 'lord' ? { ...state, lordId: action.lordId } : state
    case 'back':
      return { ...state, step: state.step === 'lord' ? 'scenario' : 'cover' }
  }
}
