import type { GameState, PendingCommand } from '../game-state'
import type { CityId, OfficerId } from '../shared/ids'
import type { Rng } from '../shared/rng'
import { randInt, pickRandom } from '../shared/rng'
import { captivesInCity } from '../world/queries'
import { DIPLOMACY } from '../economy/diplomacy'
import { removeCaptive } from '../economy/captive'
import { aiServingOfficers, busyEnqueue, byId } from './ai-shared'

const DIPLO_ROLL_MAX = 7
type EnqueueDiploType = keyof typeof DIPLOMACY

type CaptiveAction = (
  state: GameState,
  cityId: CityId,
  lordId: OfficerId,
  rng: Rng
) => readonly [GameState, Rng]
const DIPLOMACY_ROLLS: Partial<Record<number, CaptiveAction | EnqueueDiploType>> = {
  0: suborn,
  1: (s, city, _lord, rng) => behave(s, city, rng),
  3: 'alienate',
  4: 'entice',
  5: 'instigate',
  6: 'induce',
}

/**
 * 外交模块（5.5.3）：对在任武将（id 升序）逐人 RandInt(0,7) 分派。
 * 0 招降 / 1 处斩为**即时**俘虏处置（不入队、不占人）；2/7 跳过；
 * 3 离间 / 4 招揽 / 5 策反 / 6 劝降为入队命令（池非空才入队，复用月末 executeX）。
 */
export function runAiDiplomacy(state: GameState, cityId: CityId): GameState {
  const lordId = state.cities[cityId]!.lordId
  if (lordId === null) return state
  const serving = aiServingOfficers(state, cityId)
  let next = state
  let rng = next.rng
  for (const o of serving) {
    const [roll, r1] = randInt(rng, 0, DIPLO_ROLL_MAX)
    rng = r1
    const entry = DIPLOMACY_ROLLS[roll]
    const step =
      typeof entry === 'function'
        ? entry(next, cityId, lordId, rng)
        : entry
          ? enqueuePool(
              next,
              o.id,
              rng,
              Object.values(next.officers)
                .filter((target) => DIPLOMACY[entry].target(next, lordId, target.id))
                .sort(byId)
                .map((target) => target.id),
              entry
            )
          : ([next, rng] as const)
    next = step[0]
    rng = step[1]
  }
  return { ...next, rng }
}

/** 即时招降：随机选本城俘虏，归属改本势力（派生不再是俘虏）。无俘虏跳过。 */
function suborn(
  state: GameState,
  cityId: CityId,
  lordId: OfficerId,
  rng: Rng
): readonly [GameState, Rng] {
  const captives = captivesInCity(state, cityId)
  if (captives.length === 0) return [state, rng]
  const [cap, next] = pickRandom(rng, captives)
  const officer = { ...state.officers[cap.id]!, lordId }
  return [{ ...state, officers: { ...state.officers, [cap.id]: officer } }, next]
}

/** 即时处斩：随机选本城俘虏并删除（复用 removeCaptive，道具退城）。无俘虏跳过。 */
function behave(state: GameState, cityId: CityId, rng: Rng): readonly [GameState, Rng] {
  const captives = captivesInCity(state, cityId)
  if (captives.length === 0) return [state, rng]
  const [cap, next] = pickRandom(rng, captives)
  return [removeCaptive(state, cap.id), next]
}

/** 池非空则随机选目标入队对应外交命令（置 busy）；池空跳过。 */
function enqueuePool(
  state: GameState,
  officerId: OfficerId,
  rng: Rng,
  pool: readonly OfficerId[],
  type: EnqueueDiploType
): readonly [GameState, Rng] {
  if (pool.length === 0) return [state, rng]
  const [target, next] = pickRandom(rng, pool)
  const cmd = { type, officerId, targetOfficerId: target } as PendingCommand
  return [busyEnqueue(state, cmd), next]
}
