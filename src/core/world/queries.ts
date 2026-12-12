import type { GameState } from '../game-state'
import type { CityId, OfficerId } from '../shared/ids'
import type { City } from './city'
import type { Officer } from './officer'
import { LOYALTY_MAX } from './officer'
import type { Item } from './item'
import type { TroopType } from './troop-type'
import { BASE_MOVEMENT, resolveOverride } from './troop-type'

/**
 * 俘虏判定（派生，非存储字段）：武将自身归属 ≠ 所在城归属即为俘虏。
 * 占领只改 city.lordId，原守军 lordId 不动，自动在此意义上成俘虏。
 * 无主武将（lordId===null，未登场/在野）不是俘虏——它本就不归属任何势力。
 */
export function isCaptive(state: GameState, officerId: OfficerId): boolean {
  const officer = state.officers[officerId]
  if (!officer) return false
  if (officer.lordId === null) return false
  if (officer.cityId === null) return false
  const city = state.cities[officer.cityId]
  if (!city) return false
  return officer.lordId !== city.lordId
}

/**
 * 占用中（派生，非存储字段）：武将被某条 pending command 引用即"本月已占用"。
 * 占人指令一律入队，故"占用中"恰好等价于"队列引用"——campaign 看 officerIds 成员、其余单人命令看 officerId。
 * 与俘虏/太守/君主忠诚同属"派生不存字段"；出队（runNonCampaignPending 过滤 / dropFirstCampaign 移除）即释放。
 */
export function isBusy(state: GameState, officerId: OfficerId): boolean {
  return state.pendingCommands.some((c) =>
    c.type === 'campaign' ? c.officerIds.includes(officerId) : c.officerId === officerId
  )
}

/**
 * 取驻于某城的武将。onlyAvailable=true 时仅返回「在任」武将（未被占用、非俘虏、非无主/在野），
 * 即可被下令的武将；UI 据此列出可指派对象。在野武将（lordId===null）隐匿、不可被指派。
 */
export function officersInCity(
  state: GameState,
  cityId: CityId,
  opts?: { onlyAvailable?: boolean }
): Officer[] {
  const onlyAvailable = opts?.onlyAvailable ?? false
  return Object.values(state.officers).filter(
    (o) =>
      o.cityId === cityId &&
      (!onlyAvailable || (!isBusy(state, o.id) && o.lordId !== null && !isCaptive(state, o.id)))
  )
}

/** 本城在野武将（lordId===null）：搜寻招募的候选。隐匿，不进在任列表。 */
export function wanderingOfficersInCity(state: GameState, cityId: CityId): Officer[] {
  return Object.values(state.officers).filter((o) => o.cityId === cityId && o.lordId === null)
}

/**
 * 城防守军（`16-ai-campaign`）：在该城、属本城势力、非俘虏、未被占用（isBusy 为假）的武将——即「在任武将」。
 * 占人一律入队故 isBusy 派生自队列：外出 campaign 者仍被其 campaign 命令引用 → 占用中 → 自动排除；
 * 即时/经营类占人在 runNonCampaignPending 已出队（守军判定均在其后调用）→ 非占用 → 计为守军。
 * 「无守军直接占城」判定、initBattle 自动选守、AI vs AI 速算守方均共用此口径。
 */
export function defendingOfficers(state: GameState, cityId: CityId): Officer[] {
  return officersInCity(state, cityId, { onlyAvailable: true })
}

/** 本城俘虏（isCaptive 为真者）：招降/处斩的候选、UI 列示。派生，无第二份存储。 */
export function captivesInCity(state: GameState, cityId: CityId): Officer[] {
  return Object.values(state.officers).filter((o) => o.cityId === cityId && isCaptive(state, o.id))
}

/** 本城未发现道具（holder=本城 且 discovered=false）：搜寻发现的候选。 */
export function undiscoveredItemsInCity(state: GameState, cityId: CityId): Item[] {
  return Object.values(state.items).filter(
    (i) => i.holder?.kind === 'city' && i.holder.cityId === cityId && !i.discovered
  )
}

/** 取归属某君主的全部城池（玩家方传 state.playerLordId）。 */
export function citiesOfLord(state: GameState, lordId: OfficerId): City[] {
  return Object.values(state.cities).filter((c) => c.lordId === lordId)
}

/** 取归属某城的道具（按 holder 派生，无第二份存储）。 */
export function itemsInCity(state: GameState, cityId: CityId): Item[] {
  return Object.values(state.items).filter(
    (i) => i.holder?.kind === 'city' && i.holder.cityId === cityId
  )
}

/** 取归属某武将的道具（按 holder 派生），按装备先后 equipSeq 升序返回。 */
const equipmentCache = new WeakMap<GameState['items'], Map<OfficerId, Item[]>>()

export function itemsOfOfficer(state: GameState, officerId: OfficerId): Item[] {
  let index = equipmentCache.get(state.items)
  if (!index) {
    index = new Map()
    for (const item of Object.values(state.items)) {
      if (item.holder?.kind !== 'officer') continue
      const id = item.holder.officerId
      const items = index.get(id) ?? []
      items.push(item)
      index.set(id, items)
    }
    for (const items of index.values())
      items.sort(
        (a, b) =>
          (a.holder?.kind === 'officer' ? a.holder.equipSeq : 0) -
          (b.holder?.kind === 'officer' ? b.holder.equipSeq : 0)
      )
    equipmentCache.set(state.items, index)
  }
  // 返回独立数组，调用者排序/筛选不会污染共享索引。
  return [...(index.get(officerId) ?? [])]
}

type OfficerStats = { officer: Officer; troopType: TroopType; movement: number }
const statsCache = new WeakMap<Officer, WeakMap<GameState['items'], OfficerStats>>()

/** 装备和武将均不可变；按两者引用复用，既不持久化也不污染 GameState。 */
function officerStats(state: GameState, officerId: OfficerId): OfficerStats {
  const source = state.officers[officerId]!
  let cache = statsCache.get(source)
  if (!cache) {
    cache = new WeakMap()
    statsCache.set(source, cache)
  }
  const cached = cache.get(state.items)
  if (cached) return cached
  const items = itemsOfOfficer(state, officerId)
  let force = source.force,
    intelligence = source.intelligence,
    movementBonus = 0
  for (const item of items) {
    force += item.forceBonus
    intelligence += item.intelBonus
    movementBonus += item.movementBonus
  }
  const officer = items.length ? { ...source, force, intelligence } : source
  let troopType = source.troopType
  for (const item of items) {
    const next = resolveOverride(item.troopTypeOverride, force, intelligence)
    if (next !== null) troopType = next
  }
  const stats = { officer, troopType, movement: BASE_MOVEMENT[troopType] + movementBonus }
  cache.set(state.items, stats)
  return stats
}

/** 有效武力/智力；装备加成不写回基础武将。 */
export const effectiveOfficer = (state: GameState, id: OfficerId): Officer =>
  officerStats(state, id).officer
/** 按装备先后覆盖兵种，玄/极门槛读取全部装备的有效属性。 */
export const effectiveTroopType = (state: GameState, id: OfficerId): TroopType =>
  officerStats(state, id).troopType
/** 有效兵种基础移动力加装备移动力。 */
export const officerMovement = (state: GameState, id: OfficerId): number =>
  officerStats(state, id).movement

/** 武将忠诚（派生）：君主（lordId===自身）恒 LOYALTY_MAX，否则取存储值。 */
export function officerLoyalty(state: GameState, officerId: OfficerId): number {
  const officer = state.officers[officerId]!
  return officer.lordId === officer.id ? LOYALTY_MAX : officer.loyalty
}

/**
 * 太守（派生，零存储字段）：某城的领头武将。
 * - 该城归属君主（id===city.lordId 的武将）正驻本城（其 cityId===本城）→ 返该君主。
 * - 否则 → 本城在任武将（lordId===city.lordId，自动排除俘虏/在野）中有效智力最高者，平局取数字 id 最小。
 * - 空城 / 仅俘虏 → null。
 * 智力取 effectiveOfficer 有效值。仅服务策反（instigate）目标判定。
 */
export function governorOf(state: GameState, cityId: CityId): Officer | null {
  const city = state.cities[cityId]
  if (!city || city.lordId === null) return null
  const lord = state.officers[city.lordId]
  if (lord && lord.cityId === cityId) return lord
  const serving = Object.values(state.officers).filter(
    (o) => o.cityId === cityId && o.lordId === city.lordId
  )
  if (serving.length === 0) return null
  return serving.reduce((best, o) => {
    const oi = effectiveOfficer(state, o.id).intelligence
    const bi = effectiveOfficer(state, best.id).intelligence
    return oi > bi || (oi === bi && o.id < best.id) ? o : best
  })
}
