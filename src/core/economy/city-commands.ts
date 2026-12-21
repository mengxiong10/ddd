import { DEFAULT_CONFIG, type GameConfig } from '../shared/config'
import { withEvents } from '../shared/outcome'
import type { City } from '../world/city'
import {
  attributeCap,
  raiseAttribute,
  addPopulation,
  gainLoyalty,
  raisePrevention,
  setStatus,
  addReserveTroops,
  spendGold,
  spendFood,
  addFood,
  addGold,
} from '../world/city'
import type { Officer } from '../world/officer'
import { setTroops, troopCapacity, recoverStamina, adjustLoyalty } from '../world/officer'
import { effectiveOfficer } from '../world/queries'
import { randInt } from '../shared/rng'
import type { Effect } from './command'

export type TradeMode = 'buy' | 'sell'
const TROOPS_PER_GOLD = 10
const TROOPS_PER_LOYALTY = 20
export const BUY_PRICE = 5
export const SELL_PRICE = 2

export const commandGoldAvailable = (
  city: Pick<City, 'gold'>,
  type: keyof GameConfig['costs'],
  config: GameConfig = DEFAULT_CONFIG
): number => Math.max(0, city.gold - config.costs[type][0])

/** 可用余额必须扣除固定费用；动态征兵费用仍为 ceil(amount/10)。 */
export function recruitMaxTroops(city: City, config: GameConfig = DEFAULT_CONFIG): number {
  return Math.max(
    0,
    Math.min(
      city.loyalty * TROOPS_PER_LOYALTY,
      commandGoldAvailable(city, 'recruit', config) * TROOPS_PER_GOLD
    )
  )
}
export const recruitGoldCost = (amount: number): number => Math.ceil(amount / TROOPS_PER_GOLD)
export const allocateMaxTroops = (officer: Officer, city: City): number =>
  Math.min(troopCapacity(officer), city.reserveTroops + officer.troops)
export const buyMaxFood = (gold: number, config: GameConfig = DEFAULT_CONFIG): number =>
  Math.floor(commandGoldAvailable({ gold }, 'trade', config) / BUY_PRICE)

/** 开垦/招商：有效智力/5 + RandInt(0,30)，城级上限截断。 */
export const develop: Effect<'reclaim' | 'commerce'> = ({ state, action, officer, city }) => {
  const attr = action.type === 'reclaim' ? 'agriculture' : 'commerce'
  const [rand, rng] = randInt(state.rng, 0, 30)
  const gain = Math.floor(effectiveOfficer(state, officer.id).intelligence / 5) + rand
  const nextCity = raiseAttribute(city, attr, gain)
  const newValue = nextCity[attr]
  return withEvents({ ...state, rng, cities: { ...state.cities, [city.id]: nextCity } }, [
    {
      kind: 'develop-done',
      officerId: officer.id,
      cityId: city.id,
      attr,
      newValue,
      delta: newValue - city[attr],
    },
  ])
}

export const patrol: Effect<'patrol'> = ({ state, officer, city }) => {
  const [gain, rng] = randInt(state.rng, 1, 4)
  const next = addPopulation(gainLoyalty(city, gain), 100)
  return withEvents({ ...state, rng, cities: { ...state.cities, [city.id]: next } }, [
    {
      kind: 'patrol-done',
      officerId: officer.id,
      cityId: city.id,
      newLoyalty: next.loyalty,
      loyaltyDelta: next.loyalty - city.loyalty,
    },
  ])
}

export const govern: Effect<'govern'> = ({ state, officer, city }) => {
  const [gain, rng] = randInt(state.rng, 1, 4)
  const next = raisePrevention(setStatus(city, 'normal'), gain)
  return withEvents({ ...state, rng, cities: { ...state.cities, [city.id]: next } }, [
    {
      kind: 'govern-done',
      officerId: officer.id,
      cityId: city.id,
      newPrevention: next.disasterPrevention,
      delta: next.disasterPrevention - city.disasterPrevention,
    },
  ])
}

export const recruit: Effect<'recruit'> = ({ state, action, city }) =>
  withEvents({
    ...state,
    cities: {
      ...state.cities,
      [city.id]: spendGold(addReserveTroops(city, action.amount), recruitGoldCost(action.amount)),
    },
  })

export const allocate: Effect<'allocate'> = ({ state, action, officer, city }) =>
  withEvents({
    ...state,
    cities: { ...state.cities, [city.id]: addReserveTroops(city, officer.troops - action.amount) },
    officers: { ...state.officers, [officer.id]: setTroops(officer, action.amount) },
  })

export const banquet: Effect<'banquet'> = ({ state, officer }) => {
  const recovered = recoverStamina(officer, 50)
  return withEvents({
    ...state,
    officers: {
      ...state.officers,
      [officer.id]: officer.lordId === officer.id ? recovered : adjustLoyalty(recovered, 1),
    },
  })
}

export const trade: Effect<'trade'> = ({ state, action, city }) =>
  withEvents({
    ...state,
    cities: {
      ...state.cities,
      [city.id]:
        action.mode === 'buy'
          ? spendGold(addFood(city, action.amount), action.amount * BUY_PRICE)
          : addGold(spendFood(city, action.amount), action.amount * SELL_PRICE),
    },
  })

/** 属性上限检查与效果使用相同字段映射。 */
export const developmentRoom = (city: City, type: 'reclaim' | 'commerce'): boolean => {
  const attr = type === 'reclaim' ? 'agriculture' : 'commerce'
  return city[attr] < attributeCap(city, attr)
}
