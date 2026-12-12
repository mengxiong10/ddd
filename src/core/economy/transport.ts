import type { GameState } from '../game-state'
import type { CityId, OfficerId } from '../shared/ids'
import { withEvents, type WithEvents } from '../shared/outcome'
import { randInt } from '../shared/rng'
import { addFood, addGold, addReserveTroops } from '../world/city'

/** 送达概率（规则身份，内联常量，不入 config）：月末 randInt(1,100) ≤ 80 即送达，否则永损。 */
const TRANSPORT_SUCCESS_PERCENT = 80

/**
 * 月末执行输送（供 turn 分派，非 campaign 趟）：消费 RNG 判 80% 送达。
 * 送达 → 目标城 += food/gold/后备兵；失败 → 资源永损（不退回）。无论成败都推进 RNG。
 * 执行人 cityId 不变；占用随该命令出队即释放（派生 isBusy）。
 */
export function executeTransport(
  state: GameState,
  officerId: OfficerId,
  targetCityId: CityId,
  food: number,
  gold: number,
  troops: number
): WithEvents<GameState> {
  const [roll, nextRng] = randInt(state.rng, 1, 100)
  if (roll > TRANSPORT_SUCCESS_PERCENT)
    return withEvents({ ...state, rng: nextRng }, [
      { kind: 'transport-robbed', officerId, targetCityId },
    ])

  const target = state.cities[targetCityId]!
  const nextTarget = addReserveTroops(addGold(addFood(target, food), gold), troops)
  return withEvents(
    { ...state, rng: nextRng, cities: { ...state.cities, [targetCityId]: nextTarget } },
    [{ kind: 'transport-delivered', officerId, targetCityId, food, gold, troops }]
  )
}
