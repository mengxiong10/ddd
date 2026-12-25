import type { BattleAction, BattleState, Game, Position } from '../../core'
import { actToBattleAction, selectUnit, setMove, type ActDraft } from '../../ui/battle/act-draft'
import { selectableReason } from '../../ui/battle/battle-presentation'

type TapResult =
  | { kind: 'select'; draft: ActDraft; menu: boolean; selected?: number }
  | { kind: 'execute'; action: BattleAction | null }
  | { kind: 'move'; officerId: number; position: Position }

export function resolveTap(
  game: Game,
  battle: BattleState,
  draft: ActDraft,
  menu: boolean,
  tappedOfficer: number | null,
  tile: Position
): TapResult {
  const unit =
    tappedOfficer === null ? game.query.unitAt(battle, tile) : battle.units[tappedOfficer]
  const preview =
    draft.kind !== 'idle' && draft.officerId === unit?.officerId ? draft.moveTo : undefined
  const position = preview ?? unit?.pos ?? tile
  if (draft.kind === 'attack' || draft.kind === 'cast') {
    const origin = draft.moveTo ?? battle.units[draft.officerId]!.pos
    if (position.x === origin.x && position.y === origin.y)
      return {
        kind: 'select',
        draft: setMove(selectUnit(draft.officerId), draft.moveTo),
        menu: true,
      }
    return { kind: 'execute', action: actToBattleAction(draft, position) }
  }
  if (menu) return { kind: 'select', draft: { kind: 'idle' }, menu: false }
  if (draft.kind === 'unit') {
    const origin = battle.units[draft.officerId]!.pos
    if (position.x === origin.x && position.y === origin.y)
      return { kind: 'select', draft, menu: true }
  }
  if (unit) {
    const check = selectableReason(game, battle, unit.officerId)
    return {
      kind: 'select',
      draft: check.ok ? selectUnit(unit.officerId) : { kind: 'idle' },
      menu: false,
      selected: unit.officerId,
    }
  }
  if (
    draft.kind === 'unit' &&
    game.query
      .movementDestinations(battle, draft.officerId)
      .some((target) => target.position.x === position.x && target.position.y === position.y)
  ) {
    return { kind: 'move', officerId: draft.officerId, position }
  }
  return { kind: 'select', draft: { kind: 'idle' }, menu: false }
}
