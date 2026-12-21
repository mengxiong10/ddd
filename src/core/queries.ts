import type { GameState } from './game-state'
import type { OfficerId, CityId } from './shared/ids'
import type { GameConfig } from './shared/config'
import type { BattleState, BattleAction } from './military/battle'
import * as world from './world/queries'
import { successionCandidates } from './world/succession'
import { troopCapacity } from './world/officer'
import { isDiplomacyTarget } from './economy/diplomacy'
import {
  BUY_PRICE,
  SELL_PRICE,
  recruitMaxTroops,
  allocateMaxTroops,
  buyMaxFood,
  commandGoldAvailable,
} from './economy/city-commands'
import * as movement from './military/battle-movement'
import {
  terrainAt,
  isCityTile,
  MOVE_COST,
  REDUCTION_TIER,
  DEFENSE_COEF_PCT,
  type Terrain,
} from './military/battle-map'
import type { TroopType } from './world/troop-type'
import { weatherMul } from './military/battle-skill'
import type { SkillDef } from './military/battle-skill'
import type { Weather } from './military/battle-weather'
import {
  aliveUnits,
  unitAt,
  sideTroops,
  computeDamage,
  battleOptions,
  canBattle,
} from './military/battle-core'
import { income } from './economy/settle'
import { recommendedDefenderIds, battleReport, campaignPlan } from './military/battle'
import { freeze, type DeepReadonly } from './readonly'

type Entry = {
  deps?: readonly unknown[]
  result?: unknown
  values: Map<unknown, Entry>
  objects: WeakMap<object, Entry>
}
const entry = (): Entry => ({ values: new Map(), objects: new WeakMap() })

/** Preserve unchanged result branches without copying or comparing the whole game. */
function share(previous: unknown, next: unknown): unknown {
  if (Object.is(previous, next)) return previous
  if (!previous || !next || typeof previous !== 'object' || typeof next !== 'object') return next
  if (Array.isArray(previous) !== Array.isArray(next)) return next
  const before = previous as Record<string, unknown>,
    after = next as Record<string, unknown>
  const keys = Object.keys(after)
  const result = Object.fromEntries(keys.map((key) => [key, share(before[key], after[key])]))
  if (
    keys.length === Object.keys(before).length &&
    keys.every((key) => Object.hasOwn(before, key) && Object.is(before[key], result[key]))
  )
    return previous
  return Array.isArray(next) ? keys.map((key) => result[key]) : result
}

export function createQueries(read: () => GameState, config: GameConfig) {
  function bind<A extends unknown[], R>(
    fn: (state: GameState, ...args: A) => R,
    extra?: (s: GameState) => unknown
  ) {
    const root = entry()
    return (...args: A): DeepReadonly<R> => {
      let node = root
      for (const arg of args) {
        const object = arg !== null && typeof arg === 'object'
        // Small value arguments (positions/options) use value semantics; battle snapshots use weak identity.
        const simple =
          object && Object.values(arg).every((v) => v === null || typeof v !== 'object')
        const key = simple
          ? JSON.stringify(Object.entries(arg).sort(([a], [b]) => a.localeCompare(b)))
          : arg
        const map = object && !simple ? node.objects : node.values
        let child = map.get(key as object)
        if (!child) {
          child = entry()
          map.set(key as object, child)
        }
        node = child
      }
      const s = read()
      const deps = [
        s.officers,
        s.cities,
        s.items,
        s.pendingCommands,
        s.battleMaps,
        s.playerLordId,
        extra?.(s),
      ]
      if (!node.deps || !deps.every((value, i) => value === node.deps![i])) {
        node.result = freeze(share(node.result, fn(s, ...args)))
        node.deps = deps
      }
      return node.result as DeepReadonly<R>
    }
  }
  return {
    campaignPlan: bind(campaignPlan),
    battleReport: bind(battleReport, (s) => s),
    income: bind(income, (s) => s.month),
    tradePrices: bind(() => ({ buy: BUY_PRICE, sell: SELL_PRICE })),
    officersInCity: bind(world.officersInCity),
    captivesInCity: bind(world.captivesInCity),
    itemsInCity: bind(world.itemsInCity),
    itemsOfOfficer: bind(world.itemsOfOfficer),
    undiscoveredItemsInCity: bind(world.undiscoveredItemsInCity),
    wanderingOfficersInCity: bind(world.wanderingOfficersInCity),
    citiesOfLord: bind(world.citiesOfLord),
    playerCities: bind((s) => world.citiesOfLord(s, s.playerLordId)),
    effectiveOfficer: bind(world.effectiveOfficer),
    effectiveTroopType: bind(world.effectiveTroopType),
    officerMovement: bind(world.officerMovement),
    officerLoyalty: bind(world.officerLoyalty),
    governorOf: bind(world.governorOf),
    isBusy: bind(world.isBusy),
    isCaptive: bind(world.isCaptive),
    defendingOfficers: bind(world.defendingOfficers),
    successionCandidates: bind(successionCandidates),
    recommendedDefenderIds: bind(recommendedDefenderIds),
    isDiplomacyTarget: bind(isDiplomacyTarget),
    troopCapacity: bind((s, id: OfficerId) => troopCapacity(world.effectiveOfficer(s, id))),
    recruitMaxTroops: bind((s, id: CityId) => recruitMaxTroops(s.cities[id]!, config)),
    allocateMaxTroops: bind((s, id: OfficerId) =>
      allocateMaxTroops(world.effectiveOfficer(s, id), s.cities[s.officers[id]!.cityId!]!)
    ),
    buyMaxFood: bind((s, id: CityId) => buyMaxFood(s.cities[id]!.gold, config)),
    commandGoldAvailable: bind(
      (s, id: CityId, command: Parameters<typeof commandGoldAvailable>[1]) =>
        commandGoldAvailable(s.cities[id]!, command, config)
    ),
    canSelectExecutor: bind((s, command: string, id: OfficerId) => {
      const o = s.officers[id]
      return (
        !!o &&
        o.cityId !== null &&
        !world.isCaptive(s, id) &&
        (command === 'reward' || command === 'confiscate' || !world.isBusy(s, id))
      )
    }),
    isSelectableDiplomacyTarget: bind(
      (s, command: string, executorId: OfficerId, targetId: OfficerId) => {
        const executor = s.officers[executorId],
          target = s.officers[targetId]
        return (
          !!executor &&
          !!target &&
          target.cityId !== null &&
          isDiplomacyTarget(s, command, executor.lordId, targetId)
        )
      }
    ),
    movementPath: bind(movement.movementPath),
    movementDestinations: bind(movement.movementDestinations),
    reachableTiles: bind(movement.reachableTiles),
    attackableTiles: bind((_s, ...args: Parameters<typeof movement.attackableTiles>) =>
      movement.attackableTiles(...args)
    ),
    skillTargetTiles: bind((_s, ...args: Parameters<typeof movement.skillTargetTiles>) =>
      movement.skillTargetTiles(...args)
    ),
    terrainAt: bind((_s, ...args: Parameters<typeof terrainAt>) => terrainAt(...args)),
    weatherSkillMultiplier: bind((_s, skill: SkillDef, weather: Weather) =>
      weatherMul(skill, weather)
    ),
    terrainEffects: bind((_s, terrain: Terrain, troop: TroopType) => ({
      moveCost: MOVE_COST[troop][terrain],
      reductionDivisor: 2 ** REDUCTION_TIER[troop][terrain],
      defensePercent: DEFENSE_COEF_PCT[terrain],
    })),
    isCityTile: bind((_s, ...args: Parameters<typeof isCityTile>) => isCityTile(...args)),
    aliveUnits: bind((_s, battle: BattleState) => aliveUnits(battle)),
    unitAt: bind((_s, ...args: Parameters<typeof unitAt>) => unitAt(...args)),
    sideTroops: bind((_s, ...args: Parameters<typeof sideTroops>) => sideTroops(...args)),
    computeDamage: bind((_s, ...args: Parameters<typeof computeDamage>) => computeDamage(...args)),
    battleOptions: bind(battleOptions),
    canBattle: bind((s, battle: BattleState, action: BattleAction) =>
      canBattle({ ...s, activeBattle: battle }, action)
    ),
  }
}
export type GameQueries = ReturnType<typeof createQueries>
