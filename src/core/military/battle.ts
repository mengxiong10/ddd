import type { GameState } from '../game-state'
import type { CityId, OfficerId } from '../shared/ids'
import {
  withEvents,
  commandFail,
  type WithCheck,
  type OutcomeEvent,
  type WithEvents,
} from '../shared/outcome'
import type { Position } from '../shared/position'
import { effectiveOfficer, governorOf, defendingOfficers, isCaptive } from '../world/queries'
import type { BattleMap } from './battle-map'
import { MAX_DAYS, attackDirection, attackerSpawns, defenderSpawns } from './battle-map'
import { dailyFoodCost } from './battle-combat'
import { resolveCampaignOutcome } from './aftermath'
import { INITIAL_WEATHER, refreshWeather } from './battle-weather'
import { dailyStatusCheck, stoneDamage } from './battle-status'
import { initialMp } from './battle-skill'
import type {
  BattleSide,
  BattleState,
  BattleUnit,
  BattleAction,
  BattleOutcome,
} from './battle-core'
import { sideTroops, checkImmediateVictory, canBattle, applyActResolved } from './battle-core'
import { nextOpponentAction } from './battle-ai'

/**
 * 战斗编排（`17-battle-ai` 起从核心机制中分出）：initBattle/startDay/reduceBattle/concludeBattle +
 * advanceDay 的对手方回合循环。import 核心 `battle-core` 与对手决策 `battle-ai`，并再导出核心符号，
 * 使外部 `from './military/battle'` 零改动。
 */
export type {
  BattleSide,
  BattleMode,
  BattleOutcome,
  BattleUnit,
  BattleState,
  BattleAction,
} from './battle-core'
export { canBattle, checkImmediateVictory } from './battle-core'

/** 单次出征参战武将上限（与 economy/campaign 同步的量纲上限）。 */
export const MAX_BATTLE_UNITS = 10

/** 默认守军与显式参战子集共用编队规则；空子集表示弃守，不回退自动选择。 */
export function recommendedDefenderIds(
  state: GameState,
  targetCityId: CityId,
  explicitDefenderIds?: readonly OfficerId[]
): OfficerId[] {
  const governor = governorOf(state, targetCityId)
  const pool = explicitDefenderIds
    ? explicitDefenderIds.map((id) => state.officers[id]!)
    : defendingOfficers(state, targetCityId)
  const governorLeads = governor && pool.some((o) => o.id === governor.id) ? [governor.id] : []
  const rest = pool
    .filter((o) => o.id !== governor?.id)
    .sort((a, b) => b.troops - a.troops || (a.id < b.id ? -1 : 1))
  return [...governorLeads, ...rest.map((o) => o.id)].slice(0, MAX_BATTLE_UNITS)
}

/**
 * 从一条玩家 campaign 初始化战斗：读目标城地图、按攻守模式摆双方单位（≤10/方）、
 * 算战场粮草（攻=随军粮草、守=目标城开战快照城粮）、定主将（防守方第一名）、day=1。
 * 调用方保证玩家参与（攻或守一方为 playerLordId）。
 */
export function initBattle(
  state: GameState,
  officerIds: readonly OfficerId[],
  targetCityId: CityId,
  provisions: number,
  explicitDefenderIds?: readonly OfficerId[]
): BattleState {
  const attackerLord = state.officers[officerIds[0]!]!.lordId!
  const target = state.cities[targetCityId]!
  const mode = attackerLord === state.playerLordId ? 'attack' : 'defend'
  const attackerSide: BattleSide = mode === 'attack' ? 'player' : 'opponent'
  const defenderSide: BattleSide = mode === 'attack' ? 'opponent' : 'player'
  const map: BattleMap | undefined = state.battleMaps[target.battleMapId]
  if (!map) throw new Error(`unknown battle map: ${target.battleMapId}`)

  // 防守方：显式守军（玩家防守时 chooseDefenders 传入的已选子集，已 ⊆ defendingOfficers）或自动取
  // defendingOfficers(target)（在城·本势力·非俘虏·未被占用）。两路均「太守领衔（若在守军内）+ 其余兵力降序（平局 id 升序）」、限 10。
  const defenderIds = recommendedDefenderIds(state, targetCityId, explicitDefenderIds)
  const attackerIds = officerIds.slice(0, MAX_BATTLE_UNITS)
  const sourceCityId = state.officers[attackerIds[0]!]!.cityId!
  const source = state.cities[sourceCityId]!
  const direction = attackDirection(source, target)
  const attackPositions = attackerSpawns(map, direction)
  const defensePositions = defenderSpawns(map)

  const units: Record<OfficerId, BattleUnit> = {}
  const place = (ids: readonly OfficerId[], side: BattleSide, spawns: readonly Position[]) => {
    ids.forEach((id, i) => {
      const o = state.officers[id]!
      const eff = effectiveOfficer(state, id)
      const mp = initialMp(eff.intelligence, eff.force, o.level, o.stamina)
      units[id] = {
        officerId: id,
        side,
        pos: spawns[i] ?? spawns[spawns.length - 1]!,
        troops: o.troops,
        experience: o.experience,
        level: o.level,
        acted: false,
        mp,
        maxMp: mp,
        status: o.troops === 0 ? 'dead' : 'normal',
      }
    })
  }
  place(attackerIds, attackerSide, attackPositions)
  place(defenderIds, defenderSide, defensePositions)

  const cityFood = target.food
  return {
    mode,
    mapId: map.id,
    weather: INITIAL_WEATHER,
    day: 1,
    units,
    playerProvisions: mode === 'attack' ? provisions : cityFood,
    opponentProvisions: mode === 'attack' ? cityFood : provisions,
    attackerCommanderId: attackerIds[0] ?? 0,
    defenderCommanderId: defenderIds[0] ?? 0,
    outcome: null,
    targetCityId,
    intelRevealDay: null,
  }
}

/** 日界胜负检查（进入新一天时）：30 天上限优先于粮草；同日双方粮草归零判玩家败。 */
function checkDayBoundaryVictory(battle: BattleState): BattleOutcome | null {
  if (battle.day > MAX_DAYS) return battle.mode === 'attack' ? 'playerLose' : 'playerWin'
  if (battle.playerProvisions <= 0) return 'playerLose'
  if (battle.opponentProvisions <= 0) return 'playerWin'
  return null
}

const setOutcome = (state: GameState, battle: BattleState, outcome: BattleOutcome): GameState => ({
  ...state,
  activeBattle: { ...battle, outcome },
})

/**
 * 每日开头（§6.6，消耗 rng）：查 30 天上限 → 刷新天气 → 逐单位状态判定（石阵先损兵 1/8、可致死亡）
 * → 重置当日行动 → 胜负检查（石阵击溃即时胜负 + 日界粮草）。第 1 天由 turn 装好单位后调用、之后每 endDay 调用。
 * 要求 state.activeBattle 非空且 day 已就位（init=1 / endDay 已 +1）。
 */
export function startDay(state: GameState): GameState {
  const battle = state.activeBattle
  if (!battle || battle.outcome) return state
  // 1. 30 天上限优先（超时即结束，后续步骤略过）
  if (battle.day > MAX_DAYS) {
    return setOutcome(state, battle, battle.mode === 'attack' ? 'playerLose' : 'playerWin')
  }
  // 2. 刷新天气
  let rng = state.rng
  const [weather, rngW] = refreshWeather(rng)
  rng = rngW
  // 3. 逐单位（按 officerId 定序保确定性）状态判定 + 石阵损兵 + 重置 acted
  const units: Record<OfficerId, BattleUnit> = { ...battle.units }
  for (const id of Object.keys(units)
    .map(Number)
    .sort((a, b) => a - b)) {
    let u = units[id]!
    if (u.status !== 'dead') {
      if (u.status === 'stone') {
        const t = Math.max(0, u.troops - stoneDamage(u.troops))
        u = { ...u, troops: t, status: t === 0 ? 'dead' : u.status }
      }
      if (u.status !== 'dead') {
        const [ns, rngS] = dailyStatusCheck(u.status, effectiveOfficer(state, id).intelligence, rng)
        rng = rngS
        u = { ...u, status: ns }
      }
    }
    units[id] = { ...u, acted: false }
  }
  const advanced: BattleState = { ...battle, weather, units }
  // 4. 胜负：石阵击溃即时检查 + 日界粮草
  const map = state.battleMaps[battle.mapId]!
  const outcome = checkImmediateVictory(advanced, map) ?? checkDayBoundaryVictory(advanced)
  return { ...state, rng, activeBattle: outcome ? { ...advanced, outcome } : advanced }
}

/**
 * 对手方（AI）回合：循环「选将→决策（battle-ai）→应用（battle-core）」直到无可动 AI 单位
 * 或已分胜负。每步即时胜负在 applyActResolved 内检查。返回推进后的 state 与逐次攻击事件
 * （AI 攻击事件由 UI 按攻击方归属过滤、不弹给玩家）。
 */
function runOpponentTurn(state: GameState): WithEvents<GameState> {
  let s = state
  const events: OutcomeEvent[] = []
  // 兜底防御：单位数有限、每个被处理后置 acted，循环必终止；上限按单位数 ×2 守护。
  const guard = Object.keys(s.activeBattle?.units ?? {}).length * 2 + 1
  for (let i = 0; i < guard; i++) {
    const battle = s.activeBattle
    if (!battle || battle.outcome) break
    const decided = nextOpponentAction(s)
    if (!decided) break
    const r = applyActResolved(decided.state, decided.state.activeBattle!, decided.action)
    s = r.state
    events.push(...r.events)
  }
  return withEvents(s, events)
}

/**
 * endDay：对手方（AI）行动 → 双方扣当日粮草 → 进入下一天 → 交给 startDay
 * （刷新天气/状态判定/重置行动/日界与即时胜负）。AI 逐次攻击事件随结果带出。
 */
function advanceDay(state: GameState, battle: BattleState): WithEvents<GameState> {
  const ai = runOpponentTurn({ ...state, activeBattle: battle })
  const b = ai.state.activeBattle!
  if (b.outcome) return ai // AI 行动已分胜负，交 resumeMonth 收尾
  const playerProvisions = Math.max(0, b.playerProvisions - dailyFoodCost(sideTroops(b, 'player')))
  const opponentProvisions = Math.max(
    0,
    b.opponentProvisions - dailyFoodCost(sideTroops(b, 'opponent'))
  )
  const advanced: BattleState = {
    ...b,
    day: b.day + 1,
    playerProvisions,
    opponentProvisions,
  }
  const next = startDay({ ...ai.state, activeBattle: advanced })
  return withEvents(next, [
    ...ai.events,
    { kind: 'battle-day', before: b, after: next.activeBattle! },
  ])
}

/**
 * 战斗 reducer（带事件）：非法 no-op；活动战斗已结束亦 no-op。act 普攻产逐次反馈事件。
 * `reduceBattle` 是其退化包装（丢弃事件），供既有调用与测试零改动（同 apply/applyWithEvents 范式）。
 */
export function reduceBattleWithEvents(
  state: GameState,
  action: BattleAction
): WithCheck<GameState> {
  const check = canBattle(state, action)
  if (!check.ok) return commandFail(check, state)
  const battle = state.activeBattle!
  const result =
    action.type === 'retreat'
      ? withEvents(setOutcome(state, battle, 'playerLose'))
      : action.type === 'endDay'
        ? advanceDay(state, battle)
        : applyActResolved(state, battle, action)
  const ended = result.state.activeBattle
  if (!ended?.outcome) return { ok: true, ...result }
  const reason =
    action.type === 'retreat'
      ? 'retreat'
      : ended.day > MAX_DAYS
        ? 'timeout'
        : ended.day !== battle.day && ended.playerProvisions <= 0
          ? 'player-food'
          : ended.day !== battle.day && ended.opponentProvisions <= 0
            ? 'opponent-food'
            : 'field'
  return {
    ok: true,
    ...result,
    events: [...result.events, { kind: 'battle-ended', outcome: ended.outcome, reason }],
  }
}

/** 战斗 reducer（纯，退化包装）：丢弃事件，行为与既往逐字节一致。 */
export function reduceBattle(state: GameState, action: BattleAction): GameState {
  return reduceBattleWithEvents(state, action).state
}

/**
 * 分胜负后写回（不 import turn）：每单位 troops/experience/level 写回 Officer；
 * 从 BattleState 组装 CampaignOutcome（attackerWins 由 mode+outcome、攻/守名单由 units.side 派生、
 * attackerLord 由攻方单位 Officer.lordId 派生、mergedFood=双方剩余战场粮草之和），
 * 交 resolveCampaignOutcome 做完整战后处理；清空 activeBattle。
 * 要求 battle.outcome 非空。
 */
export function concludeBattle(state: GameState): WithEvents<GameState> {
  const battle = state.activeBattle
  if (!battle || !battle.outcome) return withEvents(state)

  const officers = { ...state.officers }
  for (const u of Object.values(battle.units)) {
    const o = officers[u.officerId]
    if (!o) continue
    officers[u.officerId] = { ...o, troops: u.troops, experience: u.experience, level: u.level }
  }
  const attackerWins =
    battle.mode === 'attack' ? battle.outcome === 'playerWin' : battle.outcome === 'playerLose'
  const attackerSide: BattleSide = battle.mode === 'attack' ? 'player' : 'opponent'
  const idsBySide = (side: BattleSide): OfficerId[] =>
    Object.values(battle.units)
      .filter((u) => u.side === side)
      .map((u) => u.officerId)
  const attackerIds = idsBySide(attackerSide)
  // 攻方君主 = 任一攻方单位对应 Officer 的 lordId（整场不变；占城前 officers 必含且必有主）。
  const attackerLord = officers[attackerIds[0]!]!.lordId!
  const withTroops: GameState = { ...state, officers, activeBattle: null }
  const resolved = resolveCampaignOutcome(withTroops, {
    attackerWins,
    attackerLord,
    targetCityId: battle.targetCityId,
    attackerIds,
    defenderIds: idsBySide(attackerSide === 'player' ? 'opponent' : 'player'),
    mergedFood: battle.playerProvisions + battle.opponentProvisions,
  })
  // 交互战斗的胜败已在战场显示，续月末只发送其余战后报告。
  return {
    ...resolved,
    events: resolved.events.filter((event) => event.kind !== 'campaign-result'),
  }
}

export function campaignPlan(
  state: GameState,
  cityId: CityId,
  ids: readonly OfficerId[],
  food?: number
) {
  const available = defendingOfficers(state, cityId)
  const guards = available.filter((o) => !ids.includes(o.id))
  const guardTroops = guards.reduce((sum, o) => sum + o.troops, 0)
  const troops = available.reduce((sum, o) => sum + o.troops, 0) - guardTroops
  const daily = dailyFoodCost(troops)
  const stock = state.cities[cityId]!.food
  const ration = (days: number) => Math.min(stock, Math.max(1, daily * days))
  const recommended = ration(MAX_DAYS)
  const carried = food ?? recommended
  return {
    troops,
    remaining: guards.length,
    guardTroops,
    daily,
    recommended,
    left: stock - carried,
    days: daily ? Math.floor(carried / daily) : null,
    presets: [10, 20, MAX_DAYS].map((days) => ({ days, food: ration(days) })),
    limit: MAX_BATTLE_UNITS,
  }
}

/** 只在胜负确定后，按同一个不可变快照试算战后去向。不提交新 RNG 或执行后续月份。 */
export function battleReport(state: GameState) {
  const b = state.activeBattle
  if (!b?.outcome) return null
  const after = concludeBattle(state).state
  const units = Object.values(b.units)
  const loss = (side: BattleSide) =>
    units
      .filter((u) => u.side === side)
      .reduce((sum, u) => sum + Math.max(0, state.officers[u.officerId]!.troops - u.troops), 0)
  const losingSide = b.outcome === 'playerWin' ? 'opponent' : 'player'
  const losers = units
    .filter((u) => u.side === losingSide)
    .map(
      ({ officerId: id }) =>
        ({
          id,
          cityId: after.officers[id]?.cityId,
          fate: !after.officers[id] ? 'dead' : isCaptive(after, id) ? 'captive' : 'escaped',
        }) as const
    )
  return {
    playerLoss: loss('player'),
    opponentLoss: loss('opponent'),
    lostAfter: losers.reduce(
      (sum, o) => sum + (o.fate === 'escaped' ? 0 : b.units[o.id]!.troops),
      0
    ),
    losers,
    owner: after.cities[b.targetCityId]!.lordId,
  }
}
