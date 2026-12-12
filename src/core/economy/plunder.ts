import type { GameState } from '../game-state'
import type { OfficerId } from '../shared/ids'
import { withEvents, type WithEvents } from '../shared/outcome'
import { addFood, addGold, ravage } from '../world/city'
import { effectiveOfficer } from '../world/queries'

/**
 * 掠夺收益转化率（规则身份，内联常量，不入 config）：
 * power = 执行人智力 + 武力；粮 += power × PLUNDER_FOOD_PER_POWER、金 += power × PLUNDER_GOLD_PER_POWER。
 * 破坏（农业/商业/民忠减半）是城级降级，见 city.ravage。
 */
const PLUNDER_FOOD_PER_POWER = 5
const PLUNDER_GOLD_PER_POWER = 2

/**
 * 月末执行单条掠夺（供 turn 层按 type 分派）：本城 = 执行人所在城。
 * 破坏本城（ravage）+ 收益本城（粮 += power×5、金 += power×2）。
 */
export function executePlunder(state: GameState, officerId: OfficerId): WithEvents<GameState> {
  const officer = state.officers[officerId]!
  const cityId = officer.cityId!
  const eff = effectiveOfficer(state, officerId)
  const power = eff.intelligence + eff.force
  const goldGained = power * PLUNDER_GOLD_PER_POWER
  const foodGained = power * PLUNDER_FOOD_PER_POWER
  const ravaged = ravage(state.cities[cityId]!)
  const nextCity = addGold(addFood(ravaged, foodGained), goldGained)

  return withEvents({ ...state, cities: { ...state.cities, [cityId]: nextCity } }, [
    { kind: 'plunder-done', officerId, cityId, goldGained, foodGained },
  ])
}
