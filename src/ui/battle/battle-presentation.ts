import { type BattleState, type Game, type OfficerId, type Position } from '../../core'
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
export function validTargets(
  game: Game,
  battle: BattleState,
  draft: ActDraft
): readonly Position[] {
  if (draft.kind !== 'attack' && draft.kind !== 'cast') return []
  return game.query.battleOptions(battle, draft, draft.kind === 'attack' ? 'attack' : draft.skillId)
    .targets
}

export function skillChoices(
  game: Game,
  battle: BattleState,
  draft: Exclude<ActDraft, { kind: 'idle' }>
) {
  return game.query.battleOptions(battle, draft).skills
}

export function selectableReason(game: Game, battle: BattleState, officerId: OfficerId) {
  return game.query.canBattle(battle, { type: 'act', officerId, terminal: { kind: 'rest' } })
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
