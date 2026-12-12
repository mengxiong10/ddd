import type { GameState } from '../game-state'
import type { OfficerId } from '../shared/ids'
import { withEvents } from '../shared/outcome'
import { holdByCity, discover } from '../world/item'
import { itemsOfOfficer } from '../world/queries'
import { pickRandomCity } from '../world/placement'
import type { Effect } from './command'

/** 已确认的俘虏删除效果，供玩家指令和 AI 即时处斩共享。 */
export function removeCaptive(state: GameState, captiveId: OfficerId): GameState {
  const captive = state.officers[captiveId]!
  const items = { ...state.items }
  for (const item of itemsOfOfficer(state, captiveId))
    items[item.id] = discover(holdByCity(item, captive.cityId!))
  const { [captiveId]: _removed, ...officers } = state.officers
  return { ...state, items, officers }
}

/** 流放保留道具，随机落城；判定在注册表中完成。 */
export const banish: Effect<'banish'> = ({ state, officer }) => {
  const [cityId, rng] = pickRandomCity(state)
  return withEvents({
    ...state,
    rng,
    officers: { ...state.officers, [officer.id]: { ...officer, lordId: null, cityId } },
  })
}
