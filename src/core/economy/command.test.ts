import { expect, it } from 'vitest'
import { applyWithEvents, canApply } from '../game'
import type { GameState } from '../game-state'
import { DEFAULT_CONFIG, type GameConfig } from '../shared/config'
import { buyMaxFood, commandGoldAvailable, recruitMaxTroops } from './city-commands'
import { createInitialState } from '../world/fixture'

it('成本元组只影响指定命令，金钱/体力各扣一次', () => {
  const state = createInitialState(31)
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    costs: { ...DEFAULT_CONFIG.costs, reclaim: [75, 9] },
  }
  expect(canApply(state, { type: 'reclaim', officerId: 2 }, config).ok).toBe(true)
  const result = applyWithEvents(state, { type: 'reclaim', officerId: 2 }, config)
  expect(result.state.cities[1]!.gold).toBe(state.cities[1]!.gold - 75)
  expect(result.state.officers[2]!.stamina).toBe(state.officers[2]!.stamina - 9)
  const commerce = applyWithEvents(state, { type: 'commerce', officerId: 2 }, config)
  expect(commerce.state.cities[1]!.gold).toBe(state.cities[1]!.gold - 50)
})

it('征兵固定费用与动态金钱共用余额，上限与执行一致', () => {
  const base = createInitialState(31)
  const state = { ...base, cities: { ...base.cities, 1: { ...base.cities[1]!, gold: 12 } } }
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    costs: { ...DEFAULT_CONFIG.costs, recruit: [2, 20] },
  }
  const before = JSON.stringify(state)
  expect(canApply(state, { type: 'recruit', officerId: 2, amount: 100 }, config).ok).toBe(true)
  expect(JSON.stringify(state)).toBe(before)
  const invalid = applyWithEvents(state, { type: 'recruit', officerId: 2, amount: 101 }, config)
  expect(invalid.reason).toBe('exceeds-recruitable')
  expect(invalid.state).toBe(state)
  const result = applyWithEvents(state, { type: 'recruit', officerId: 2, amount: 100 }, config)
  expect(result.state.cities[1]!.gold).toBe(0)
  expect(result.state.officers[2]!.stamina).toBe(80)
  expect(result.state.pendingCommands).toEqual([{ type: 'recruit', officerId: 2 }])
})

it('交易与输送的变量资源使用扣除固定费用后的余额', () => {
  const base = createInitialState(31)
  const state = { ...base, cities: { ...base.cities, 1: { ...base.cities[1]!, gold: 12 } } }
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    costs: { ...DEFAULT_CONFIG.costs, trade: [2, 3], transport: [2, 4] },
  }
  const buy = applyWithEvents(
    state,
    { type: 'trade', officerId: 2, mode: 'buy', amount: 2 },
    config
  )
  expect(buy.state.cities[1]!.gold).toBe(0)
  expect(buy.state.cities[1]!.food).toBe(state.cities[1]!.food + 2)
  expect(buy.state.officers[2]!.stamina).toBe(97)
  expect(
    canApply(state, { type: 'trade', officerId: 2, mode: 'buy', amount: 3 }, config).reason
  ).toBe('gold-insufficient')
  const transport = applyWithEvents(
    state,
    { type: 'transport', officerId: 2, targetCityId: 2, food: 0, gold: 10, troops: 0 },
    config
  )
  expect(transport.ok).toBe(true)
  expect(transport.state.cities[1]!.gold).toBe(0)
  expect(transport.state.officers[2]!.stamina).toBe(96)
  expect(transport.state.pendingCommands[0]).toEqual({
    type: 'transport',
    officerId: 2,
    targetCityId: 2,
    food: 0,
    gold: 10,
    troops: 0,
  })
})

it('原本只耗体力的命令可配置城金成本，缺城和缺金分别拒绝', () => {
  const state = createInitialState(31)
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    costs: { ...DEFAULT_CONFIG.costs, search: [1000, 8] },
  }
  const result = applyWithEvents(state, { type: 'search', officerId: 2 }, config)
  expect(result.reason).toBe('gold-insufficient')
  expect(result.state).toBe(state)
  expect(result.events).toEqual([])
  const unplaced = {
    ...state,
    officers: { ...state.officers, 2: { ...state.officers[2]!, cityId: null } },
  }
  expect(canApply(unplaced, { type: 'search', officerId: 2 }, config).reason).toBe('city-not-found')
  expect(canApply(unplaced, { type: 'search', officerId: 2 }).ok).toBe(true)
})

it('宴请配置体力成本后仍即时、不占人；免费分配不受其影响', () => {
  const base = createInitialState(31)
  const state = {
    ...base,
    officers: { ...base.officers, 2: { ...base.officers[2]!, stamina: 10 } },
  }
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    costs: { ...DEFAULT_CONFIG.costs, banquet: [7, 3] },
  }
  const result = applyWithEvents(state, { type: 'banquet', officerId: 2 }, config)
  expect(result.state.cities[1]!.gold).toBe(493)
  expect(result.state.officers[2]!.stamina).toBe(57)
  expect(result.state.pendingCommands).toEqual([])
  expect(result.state.rng).toEqual(state.rng)
  const free = applyWithEvents(state, { type: 'allocate', officerId: 2, amount: 0 }, config)
  expect(free.state.cities[1]!.gold).toBe(500)
  expect(free.state.officers[2]!.stamina).toBe(10)
  expect(free.state.pendingCommands).toEqual([])
})

it('固定费用大于余额时，可用上限为零，预判拒绝且不改状态', () => {
  const state = createInitialState(31)
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    costs: { ...DEFAULT_CONFIG.costs, trade: [600, 12], recruit: [600, 12], transport: [600, 8] },
  }
  expect(buyMaxFood(500, config)).toBe(0)
  expect(recruitMaxTroops(state.cities[1]!, config)).toBe(0)
  expect(commandGoldAvailable(state.cities[1]!, 'transport', config)).toBe(0)
  const before = JSON.stringify(state)
  expect(
    canApply(state, { type: 'trade', officerId: 2, mode: 'buy', amount: 0 }, config).reason
  ).toBe('gold-insufficient')
  expect(
    canApply(
      state,
      { type: 'transport', officerId: 2, targetCityId: 2, food: 0, gold: 0, troops: 0 },
      config
    ).reason
  ).toBe('gold-insufficient')
  expect(JSON.stringify(state)).toBe(before)
})

it('同时不满足多条件时，保留各命令原有的失败原因优先级', () => {
  const base = createInitialState(31)
  const city = base.cities[1]!
  const state: GameState = {
    ...base,
    cities: { ...base.cities, 1: { ...city, gold: 0, agriculture: city.agricultureCap } },
    officers: { ...base.officers, 2: { ...base.officers[2]!, stamina: 0 } },
  }
  expect(canApply(state, { type: 'reclaim', officerId: 2 }).reason).toBe('agriculture-capped')
  expect(canApply(state, { type: 'patrol', officerId: 2 }).reason).toBe('gold-insufficient')
  expect(canApply(state, { type: 'entice', officerId: 2, targetOfficerId: 7 }).reason).toBe(
    'stamina-insufficient'
  )
  const busy: GameState = { ...state, pendingCommands: [{ type: 'search', officerId: 2 }] }
  expect(canApply(busy, { type: 'reclaim', officerId: 2 }).reason).toBe('officer-busy')
})
