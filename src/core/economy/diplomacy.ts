import type { GameState } from '../game-state'
import type { OfficerId } from '../shared/ids'
import { withEvents, type WithEvents } from '../shared/outcome'
import type { Rng } from '../shared/rng'
import { randInt } from '../shared/rng'
import { adjustLoyalty } from '../world/officer'
import { effectiveOfficer, isCaptive, citiesOfLord, governorOf } from '../world/queries'

/**
 * 外交规则身份（内联常量，不入 config——皆为公式系数/阈值/概率/量纲）：
 * - ROLL_MAX：各关掷骰量纲 RandInt(0,99)。
 * - INTEL_SAFETY：离间/策反/劝降的智力差安全线 +50；招揽无安全线（=0）。
 * - 四张性格系数表（性格关 R < S 通过，S 即通过率百分比）：
 *   招揽/离间/策反按普通武将性格表（0忠义/1大志/2贪财/3怕死/4卤莽），
 *   劝降按君主性格表（0和平/1大义/2奸诈/3狂人/4冒进）。
 * - 招揽成功后忠诚 RandInt(40,79)；离间成功忠诚 −4（下限0）；劝降城池压制倍数 ×2。
 */
const ROLL_MAX = 99
const ENTICE_OK_LOYALTY_MIN = 40
const ENTICE_OK_LOYALTY_MAX = 79
const ALIENATE_LOYALTY_DROP = 4
const INDUCE_CITY_RATIO = 2

export const DIPLOMACY = {
  entice: {
    target: isEnemyServingNonLord,
    safety: 0,
    coeff: [5, 20, 30, 40, 15],
    success: attract,
  },
  alienate: {
    target: isEnemyServingNonLord,
    safety: 50,
    coeff: [5, 30, 40, 30, 50],
    success: lowerLoyalty,
    reportLoyalty: true,
  },
  instigate: { target: isInstigateTarget, safety: 50, coeff: [5, 60, 20, 10, 30], success: secede },
  induce: { target: isEnemyLord, safety: 50, coeff: [15, 5, 20, 1, 10] },
} as const

/** 同一身份谓词供玩家检查、UI 分类和 AI 目标池使用，不包含成本/体力检查。 */
export function isDiplomacyTarget(
  state: GameState,
  command: string,
  execLord: OfficerId | null,
  targetId: OfficerId
): boolean {
  return (
    Object.hasOwn(DIPLOMACY, command) &&
    DIPLOMACY[command as keyof typeof DIPLOMACY].target(state, execLord, targetId)
  )
}
function isEnemyLord(state: GameState, execLord: OfficerId | null, targetId: OfficerId): boolean {
  const target = state.officers[targetId]
  return (
    !!target && target.lordId === target.id && target.id !== execLord && !isCaptive(state, targetId)
  )
}

type ThreeGateType = Exclude<keyof typeof DIPLOMACY, 'induce'>
export const hasDiplomaticPower = (
  state: GameState,
  execLord: OfficerId,
  targetLord: OfficerId
): boolean =>
  citiesOfLord(state, execLord).length >= citiesOfLord(state, targetLord).length * INDUCE_CITY_RATIO

/** 敌方在任非君主武将（招揽/离间目标）：存在、非在野(null)、非己方、非君主、非俘虏。 */
export function isEnemyServingNonLord(
  state: GameState,
  execLord: OfficerId | null,
  targetId: OfficerId
): boolean {
  const t = state.officers[targetId]
  if (!t) return false
  if (t.lordId === null) return false
  if (t.lordId === execLord) return false
  if (t.lordId === t.id) return false
  return !isCaptive(state, targetId)
}

/** 策反目标：敌方在任非君主武将，且恰为其所在城太守（君主驻该城时太守=君主 → 自动排除）。 */
export function isInstigateTarget(
  state: GameState,
  execLord: OfficerId | null,
  targetId: OfficerId
): boolean {
  if (!isEnemyServingNonLord(state, execLord, targetId)) return false
  const gov = governorOf(state, state.officers[targetId]!.cityId!)
  return gov !== null && gov.id === targetId
}

/**
 * 招揽/离间/策反共用三关（智力差→忠诚→性格），按序消费 RNG，返回 [是否全过, 推进后 rng]。
 * 智力取 effectiveOfficer 有效值；忠诚读 target.loyalty raw（目标恒非君主）。
 * intelSafety：招揽 0、离间/策反 50。
 */
function runThreeGates(
  state: GameState,
  execId: OfficerId,
  targetId: OfficerId,
  type: ThreeGateType
): readonly [passed: boolean, next: Rng] {
  const { safety: intelSafety, coeff } = DIPLOMACY[type]
  const execIntel = effectiveOfficer(state, execId).intelligence
  const target = state.officers[targetId]!
  const targetIntel = effectiveOfficer(state, targetId).intelligence

  const [r1, rng1] = randInt(state.rng, 0, ROLL_MAX)
  if (r1 > execIntel - targetIntel + intelSafety) return [false, rng1]
  const [r2, rng2] = randInt(rng1, 0, ROLL_MAX)
  if (r2 < target.loyalty) return [false, rng2]
  const [r3, rng3] = randInt(rng2, 0, ROLL_MAX)
  return [r3 < coeff[target.personality]!, rng3]
}

/** 月末三关共享目标、参数与成功效果；失败短路的 RNG 和报告字段保持原顺序。 */
export function executeDiplomacy(
  state: GameState,
  officerId: OfficerId,
  targetOfficerId: OfficerId,
  type: ThreeGateType
): WithEvents<GameState> {
  const officer = state.officers[officerId]
  const spec = DIPLOMACY[type]
  if (!officer || !spec.target(state, officer.lordId, targetOfficerId)) return withEvents(state)
  const [success, rng] = runThreeGates(state, officerId, targetOfficerId, type)
  const seeded = { ...state, rng }
  const result = success ? spec.success(seeded, officerId, targetOfficerId) : withEvents(seeded)
  return withEvents(result.state, [
    {
      kind: 'diplomacy-result',
      command: type,
      officerId,
      targetOfficerId,
      success,
      ...('reportLoyalty' in spec && spec.reportLoyalty
        ? { targetLoyalty: result.state.officers[targetOfficerId]!.loyalty }
        : {}),
    },
    ...result.events,
  ])
}

/** 招揽成功：迁入执行人城并重掷忠诚。 */
function attract(
  state: GameState,
  officerId: OfficerId,
  targetOfficerId: OfficerId
): WithEvents<GameState> {
  const officer = state.officers[officerId]!
  const [loyalty, rng] = randInt(state.rng, ENTICE_OK_LOYALTY_MIN, ENTICE_OK_LOYALTY_MAX)
  const target = {
    ...state.officers[targetOfficerId]!,
    cityId: officer.cityId!,
    lordId: officer.lordId,
    loyalty,
  }
  return withEvents({ ...state, rng, officers: { ...state.officers, [targetOfficerId]: target } })
}

/** 离间成功：只降忠诚，不额外消费 RNG。 */
function lowerLoyalty(
  state: GameState,
  _officerId: OfficerId,
  targetOfficerId: OfficerId
): WithEvents<GameState> {
  const target = adjustLoyalty(state.officers[targetOfficerId]!, -ALIENATE_LOYALTY_DROP)
  return withEvents({ ...state, officers: { ...state.officers, [targetOfficerId]: target } })
}

/** 策反成功：非君主太守带本城原势力武将自立，第三方俘虏不动。 */
function secede(
  state: GameState,
  _officerId: OfficerId,
  targetOfficerId: OfficerId
): WithEvents<GameState> {
  const target = state.officers[targetOfficerId]!
  const oldLord = target.lordId
  const cityId = target.cityId!
  const officers = { ...state.officers }
  for (const o of Object.values(state.officers)) {
    if (o.cityId === cityId && o.lordId === oldLord)
      officers[o.id] = { ...o, lordId: targetOfficerId }
  }
  const cities = {
    ...state.cities,
    [cityId]: { ...state.cities[cityId]!, lordId: targetOfficerId },
  }
  return withEvents({ ...state, officers, cities }, [
    { kind: 'lord-instigated', officerId: targetOfficerId, fromLordId: oldLord! },
  ])
}

/**
 * 月末执行劝降：①目标=玩家君主直接失败（无 RNG，游戏规则非归属校验）②城池压制重校
 * ③智力差关（安全线50）④君主性格关（INDUCE_COEFF）。成功则整体吸收：
 * 目标君主全部城与城内臣属（含君主本人）归执行人君主、其散落（不在其城内）武将转在野（lordId=null）。
 * 先按原势力快照算城集与待迁武将再写回。守卫：目标已非敌方君主 → 原样返回、不动 RNG。
 */
export function executeInduce(
  state: GameState,
  officerId: OfficerId,
  targetOfficerId: OfficerId
): WithEvents<GameState> {
  const officer = state.officers[officerId]
  if (!officer) return withEvents(state)
  const target = state.officers[targetOfficerId]
  if (
    !target ||
    target.lordId !== target.id ||
    target.lordId === officer.lordId ||
    isCaptive(state, targetOfficerId)
  )
    return withEvents(state)
  const fail = (s: GameState): WithEvents<GameState> =>
    withEvents(s, [
      { kind: 'diplomacy-result', command: 'induce', officerId, targetOfficerId, success: false },
    ])

  // ① 玩家君主免疫（防 AI 劝降玩家君主）
  if (target.id === state.playerLordId) return fail(state)

  const execLord = officer.lordId!
  const targetLord = target.id
  // ② 城池压制重校
  if (!hasDiplomaticPower(state, execLord, targetLord)) return fail(state)

  // ③ 智力差关
  const [r1, rng1] = randInt(state.rng, 0, ROLL_MAX)
  const execIntel = effectiveOfficer(state, officerId).intelligence
  const targetIntel = effectiveOfficer(state, targetOfficerId).intelligence
  if (r1 > execIntel - targetIntel + DIPLOMACY.induce.safety) return fail({ ...state, rng: rng1 })

  // ④ 君主性格关
  const [r2, rng2] = randInt(rng1, 0, ROLL_MAX)
  if (r2 >= DIPLOMACY.induce.coeff[target.personality]!) return fail({ ...state, rng: rng2 })

  // 成功：按原势力快照吸收
  const cityIdSet = new Set(citiesOfLord(state, targetLord).map((c) => c.id))
  const cities = { ...state.cities }
  for (const id of cityIdSet) cities[id] = { ...cities[id]!, lordId: execLord }
  const officers = { ...state.officers }
  for (const o of Object.values(state.officers)) {
    if (o.lordId === targetLord)
      officers[o.id] = {
        ...o,
        lordId: o.cityId !== null && cityIdSet.has(o.cityId) ? execLord : null,
      }
  }
  return withEvents({ ...state, rng: rng2, officers, cities }, [
    { kind: 'diplomacy-result', command: 'induce', officerId, targetOfficerId, success: true },
    { kind: 'lord-surrendered', fromLordId: targetLord, toLordId: execLord },
  ])
}
