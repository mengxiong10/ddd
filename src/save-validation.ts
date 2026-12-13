import {
  DEFAULT_CONFIG,
  type BattleMap,
  type City,
  type GameConfig,
  type GameState,
  type Item,
  type Officer,
} from './core'

// Local save boundary only: check untrusted JSON before it reaches createGame.
type Check = (value: unknown) => boolean
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const integer: Check = (v) => Number.isSafeInteger(v)
const natural: Check = (v) => integer(v) && (v as number) >= 0
const id: Check = (v) => integer(v) && (v as number) > 0
const text: Check = (v) => typeof v === 'string'
const bool: Check = (v) => typeof v === 'boolean'
const nil: Check = (v) => v === null
const either =
  (...checks: Check[]): Check =>
  (v) =>
    checks.some((check) => check(v))
const choice =
  (...values: readonly unknown[]): Check =>
  (v) =>
    values.includes(v)
const array =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check)
const object =
  (shape: Record<string, Check>): Check =>
  (v) =>
    record(v) && Object.entries(shape).every(([key, check]) => check(v[key]))
const indexed =
  (check: Check): Check =>
  (v) =>
    record(v) &&
    Object.entries(v).every(
      ([key, item]) =>
        /^[1-9]\d*$/.test(key) && check(item) && record(item) && item.id === Number(key)
    )
const bounded =
  (min: number, max: number): Check =>
  (v) =>
    integer(v) && (v as number) >= min && (v as number) <= max
const nullableId = either(nil, id)
const appearance = object({ birth: integer, recruiterId: nullableId, cityId: nullableId })
const city = object({
  id,
  name: text,
  x: bounded(0, 11),
  y: bounded(0, 8),
  lordId: nullableId,
  agriculture: natural,
  commerce: natural,
  agricultureCap: natural,
  commerceCap: natural,
  gold: natural,
  food: natural,
  loyalty: bounded(0, 100),
  reserveTroops: natural,
  population: natural,
  status: choice('normal', 'famine', 'drought', 'flood', 'riot'),
  disasterPrevention: bounded(0, 100),
  battleMapId: bounded(1, 7),
} satisfies Record<keyof City, Check>)
const officer = object({
  id,
  name: text,
  intelligence: natural,
  lordId: nullableId,
  cityId: nullableId,
  stamina: bounded(0, 100),
  troops: natural,
  level: natural,
  force: natural,
  loyalty: bounded(0, 100),
  appearanceConditions: appearance,
  personality: bounded(0, 4),
  troopType: choice('cavalry', 'infantry', 'archer', 'navy', 'elite', 'mystic'),
  experience: bounded(0, 99),
  personalSkills: array(id),
} satisfies Record<keyof Officer, Check>)
const item = object({
  id,
  name: text,
  forceBonus: natural,
  intelBonus: natural,
  movementBonus: integer,
  troopTypeOverride: bounded(0, 6),
  discovered: bool,
  appearanceConditions: appearance,
  holder: either(
    nil,
    object({ kind: choice('city'), cityId: id }),
    object({ kind: choice('officer'), officerId: id, equipSeq: natural })
  ),
} satisfies Record<keyof Item, Check>)
const battleMap = object({
  id: bounded(1, 7),
  width: choice(32),
  height: choice(32),
  tiles: array(choice('grass', 'plain', 'mountain', 'forest', 'village', 'city', 'camp', 'river')),
} satisfies Record<keyof BattleMap, Check>)
const pending: Check = (v) => {
  if (!record(v)) return false
  switch (v.type) {
    case 'campaign':
      return (
        array(id)(v.officerIds) &&
        (v.officerIds as unknown[]).length > 0 &&
        id(v.targetCityId) &&
        natural(v.provisions)
      )
    case 'move':
      return id(v.officerId) && id(v.targetCityId)
    case 'transport':
      return (
        id(v.officerId) &&
        id(v.targetCityId) &&
        natural(v.food) &&
        natural(v.gold) &&
        natural(v.troops)
      )
    case 'suborn':
      return id(v.officerId) && id(v.captiveId)
    case 'entice':
    case 'alienate':
    case 'instigate':
    case 'induce':
      return id(v.officerId) && id(v.targetOfficerId)
    case 'plunder':
    case 'search':
    case 'reclaim':
    case 'commerce':
    case 'patrol':
    case 'govern':
    case 'trade':
    case 'scout':
    case 'recruit':
      return id(v.officerId)
    default:
      return false
  }
}
const adjacency: Check = (v) =>
  record(v) &&
  Object.entries(v).every(([key, neighbors]) => /^[1-9]\d*$/.test(key) && array(id)(neighbors))
const stateShape = object({
  year: natural,
  month: bounded(1, 12),
  playerLordId: id,
  cities: indexed(city),
  officers: indexed(officer),
  items: indexed(item),
  rng: object({ seed: bounded(0, 0xffffffff) }),
  adjacency,
  battleMaps: indexed(battleMap),
  pendingCommands: array(pending),
  activeBattle: nil,
  pendingDefense: nil,
  pendingSuccession: nil,
} satisfies Record<keyof GameState, Check>)

export function isSaveState(value: unknown): value is GameState {
  if (!stateShape(value)) return false
  const state = value as GameState
  const cities = Object.values(state.cities)
  if (cities.length === 0) return false
  if (
    cities.some(
      (c) => !state.battleMaps[c.battleMapId] || (c.lordId !== null && !state.officers[c.lordId])
    )
  )
    return false
  if (Object.values(state.officers).some((o) => o.cityId !== null && !state.cities[o.cityId]))
    return false
  // Cities are never removed; officer targets may legitimately be removed by another command.
  if (
    state.pendingCommands.some(
      (command) => 'targetCityId' in command && !state.cities[command.targetCityId]
    )
  )
    return false
  if (
    Object.values(state.items).some(
      ({ holder }) =>
        holder !== null &&
        (holder.kind === 'city' ? !state.cities[holder.cityId] : !state.officers[holder.officerId])
    )
  )
    return false
  if (
    Object.entries(state.adjacency).some(
      ([key, neighbors]) =>
        !state.cities[Number(key)] ||
        neighbors.some(
          (neighbor) => !state.cities[neighbor] || !state.adjacency[neighbor]?.includes(Number(key))
        )
    )
  )
    return false
  return Object.values(state.battleMaps).every(
    (map) =>
      map.tiles.length === 32 * 32 && map.tiles.filter((tile) => tile === 'city').length === 1
  )
}

// Keep every fixed cost, including custom configurations, rather than applying current defaults.
const cost: Check = (v) => Array.isArray(v) && v.length === 2 && v.every(natural)
export const isSaveConfig = object({
  costs: object(Object.fromEntries(Object.keys(DEFAULT_CONFIG.costs).map((key) => [key, cost]))),
  staminaRecoveryPerMonth: natural,
  aiLevelUpRate: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0,
} satisfies Record<keyof GameConfig, Check>) as (value: unknown) => value is GameConfig
