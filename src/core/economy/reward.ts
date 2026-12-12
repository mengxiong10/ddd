import type { Effect } from './command'
import { withEvents } from '../shared/outcome'
import { holdByCity, holdByOfficer } from '../world/item'
import { adjustLoyalty } from '../world/officer'
import { itemsOfOfficer } from '../world/queries'

/** 赏赐/没收即装备/卸下；君主忠诚恒派生 100，不写原存储值。 */
export const reward: Effect<'reward' | 'confiscate'> = ({ state, action, officer }) => {
  const giving = action.type === 'reward'
  const item = state.items[action.itemId]!
  const equipSeq =
    1 +
    itemsOfOfficer(state, officer.id).reduce(
      (max, i) => (i.holder?.kind === 'officer' ? Math.max(max, i.holder.equipSeq) : max),
      -1
    )
  const items = {
    ...state.items,
    [item.id]: giving
      ? holdByOfficer(item, officer.id, equipSeq)
      : holdByCity(item, officer.cityId!),
  }
  if (officer.lordId === officer.id) return withEvents({ ...state, items })
  return withEvents({
    ...state,
    items,
    officers: { ...state.officers, [officer.id]: adjustLoyalty(officer, giving ? 8 : -20) },
  })
}
