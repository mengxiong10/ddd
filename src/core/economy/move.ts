import type { GameState } from '../game-state'
import type { CityId, OfficerId } from '../shared/ids'

/**
 * 月末执行移动（供 turn 分派，非 campaign 趟）：把武将 cityId 改为目标城。
 * 占人例外：武将不回出发城；占用随该命令出队即释放（派生 isBusy）。
 */
export function executeMove(
  state: GameState,
  officerId: OfficerId,
  targetCityId: CityId
): GameState {
  const officer = { ...state.officers[officerId]!, cityId: targetCityId }
  return { ...state, officers: { ...state.officers, [officerId]: officer } }
}
