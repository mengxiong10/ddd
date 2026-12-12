import type { GameState } from '../game-state'
import type { CityId, OfficerId } from '../shared/ids'
import type { Rng } from '../shared/rng'
import { randInt } from '../shared/rng'
import {
  raiseAttribute,
  gainLoyalty,
  addPopulation,
  setStatus,
  raisePrevention,
} from '../world/city'
import { citiesOfLord } from '../world/queries'
import { aiServingOfficers, busyEnqueue, byId, adjacentEnemyCities } from './ai-shared'

type City = GameState['cities'][CityId]
type InternalType = 'reclaim' | 'commerce' | 'search' | 'patrol' | 'govern'
/** 原骰点 → [命令, 固定成长]；空位不占人、不另取随机数。 */
const INTERNAL: Partial<Record<number, readonly [InternalType, ((city: City) => City)?]>> = {
  0: ['reclaim', (city) => raiseAttribute(city, 'agriculture', 200)],
  1: ['commerce', (city) => raiseAttribute(city, 'commerce', 200)],
  2: ['search'],
  3: ['patrol', (city) => addPopulation(gainLoyalty(city, 4), 100)],
  4: ['govern', (city) => raisePrevention(setStatus(city, 'normal'), 4)],
}
const MOVE_ROLL = 9
const MOVE_MIN_INDEX = 3
const MOVE_MIN_CITIES = 2
const INTERNAL_ROLL_MAX = 10

/**
 * 内政模块（5.5.1）：对在任武将（id 升序）逐人 RandInt(0,10) 分派。
 * 0/1 开垦·招商 +200；2 搜寻入队；3 出巡；4 治理；9 满足条件移动入队；其余跳过。
 * 立即生效命令入队占人、不扣金；搜寻/移动复用现有月末执行器。
 */
export function runAiInternal(state: GameState, cityId: CityId): GameState {
  const serving = aiServingOfficers(state, cityId)
  let next = state
  let rng = state.rng
  for (let i = 0; i < serving.length; i++) {
    const id = serving[i]!.id
    const lordId = serving[i]!.lordId!
    const [roll, r1] = randInt(rng, 0, INTERNAL_ROLL_MAX)
    rng = r1
    if (roll === MOVE_ROLL) {
      const [target, r2] = pickMoveTarget(next, lordId, i, rng)
      rng = r2
      if (target !== null)
        next = busyEnqueue(next, { type: 'move', officerId: id, targetCityId: target })
    } else {
      const entry = INTERNAL[roll]
      if (entry) {
        const [type, change] = entry
        if (change)
          next = { ...next, cities: { ...next.cities, [cityId]: change(next.cities[cityId]!) } }
        next = busyEnqueue(next, { type, officerId: id })
      }
    }
  }
  return { ...next, rng }
}

/**
 * 移动选城（5.5.1）：返回 [目标城 | null, 推进后 rng]。
 * 条件不满足（i<3 或本势力城 <2）→ null、不耗 RNG。
 * 否则：初始候选 = 本势力城（id 升序）首座；扫描本势力城，遇「有相邻敌城」者更新候选并
 * RandInt(0,1)===0（50%）即停步返回；全程无敌邻城则用初始候选。目标可能 = 本城（executeMove 容忍）。
 */
export function pickMoveTarget(
  state: GameState,
  lordId: OfficerId,
  index: number,
  rng: Rng
): readonly [target: CityId | null, next: Rng] {
  if (index < MOVE_MIN_INDEX) return [null, rng]
  const ownCities = citiesOfLord(state, lordId).sort(byId)
  if (ownCities.length < MOVE_MIN_CITIES) return [null, rng]

  let candidate = ownCities[0]!.id
  let cur = rng
  for (const c of ownCities) {
    if (adjacentEnemyCities(state, c.id, lordId).length === 0) continue
    candidate = c.id
    const [stop, r] = randInt(cur, 0, 1)
    cur = r
    if (stop === 0) return [candidate, cur]
  }
  return [candidate, cur]
}
