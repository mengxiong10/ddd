import {
  canBattle,
  battleOptions,
  type BattleState,
  type GameState,
  type OfficerId,
  type Position,
} from '../../store/selectors'
import { type ActDraft } from './act-draft'

export type BattleModal =
  | 'overview'
  | 'detail'
  | 'settings'
  | 'retreat'
  | 'end-day'
  | 'intro'
  | null

/** 目标合法性完全委派核心；范围显示与可点目标分别呈现。 */
export function validTargets(game: GameState, battle: BattleState, draft: ActDraft): Position[] {
  if (draft.kind !== 'attack' && draft.kind !== 'cast') return []
  return battleOptions(game, battle, draft, draft.kind === 'attack' ? 'attack' : draft.skillId)
    .targets
}

export function skillChoices(
  game: GameState,
  battle: BattleState,
  draft: Exclude<ActDraft, { kind: 'idle' }>
) {
  return battleOptions(game, battle, draft).skills
}

export function selectableReason(game: GameState, battle: BattleState, officerId: OfficerId) {
  return canBattle(
    { ...game, activeBattle: battle },
    { type: 'act', officerId, terminal: { kind: 'rest' } }
  )
}

/** 返回只改草稿；终结动作提交前没有持久态移动。 */
export function backDraft(draft: ActDraft): ActDraft {
  if (draft.kind === 'attack' || draft.kind === 'cast-pick-skill')
    return {
      kind: 'unit',
      officerId: draft.officerId,
      ...(draft.moveTo ? { moveTo: draft.moveTo } : {}),
    }
  if (draft.kind === 'cast')
    return {
      kind: 'cast-pick-skill',
      officerId: draft.officerId,
      ...(draft.moveTo ? { moveTo: draft.moveTo } : {}),
    }
  return { kind: 'idle' }
}
