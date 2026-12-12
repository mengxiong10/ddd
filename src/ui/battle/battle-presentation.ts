import {
  availableSkills,
  canBattle,
  effectiveTroopType,
  SKILL_DEFS,
  type BattleAction,
  type BattleState,
  type GameState,
  type OfficerId,
  type Position,
} from '../../store/selectors'
import { type ActDraft, actToBattleAction } from './act-draft'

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
  return Object.values(battle.units)
    .filter((u) => u.status !== 'dead')
    .flatMap((u) => {
      const action = actToBattleAction(draft, u.pos)
      return action && canBattle({ ...game, activeBattle: battle }, action).ok ? [u.pos] : []
    })
}

export function skillChoices(
  game: GameState,
  battle: BattleState,
  draft: Exclude<ActDraft, { kind: 'idle' }>
) {
  const officer = game.officers[draft.officerId]!
  const unit = battle.units[draft.officerId]!
  return [
    ...availableSkills(
      effectiveTroopType(game, officer.id),
      unit.level,
      officer.personalSkills,
      officer.lordId === officer.id
    ),
  ].map((id) => {
    const def = SKILL_DEFS[id]!
    const candidates: BattleAction[] =
      def.target === 'self'
        ? [
            {
              type: 'act',
              officerId: officer.id,
              ...(draft.moveTo ? { moveTo: draft.moveTo } : {}),
              terminal: { kind: 'cast', skillId: id },
            },
          ]
        : Object.values(battle.units)
            .filter((u) => u.status !== 'dead')
            .map((u) => ({
              type: 'act',
              officerId: officer.id,
              ...(draft.moveTo ? { moveTo: draft.moveTo } : {}),
              terminal: { kind: 'cast', skillId: id, target: u.pos },
            }))
    const checks = candidates.map((action) => canBattle({ ...game, activeBattle: battle }, action))
    return {
      def,
      enabled: checks.some((c) => c.ok),
      reason:
        checks.find(
          (c) => !c.ok && c.reason !== 'skill-needs-ally' && c.reason !== 'skill-needs-enemy'
        )?.reason ?? checks.find((c) => !c.ok)?.reason,
    }
  })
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
