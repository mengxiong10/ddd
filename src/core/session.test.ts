import { initBattle, concludeBattle } from './military/battle'
import { describe, expect, it } from 'vitest'
import { createGame } from './session'
import { createInitialState } from './world/fixture'
import { DEFAULT_CONFIG } from './shared/config'

it('公开稳定且隔离输入的只读配置，用于外部存档', () => {
  const config = structuredClone(DEFAULT_CONFIG)
  const game = createGame(createInitialState(1), config)
  const saved = game.getConfig()
  expect(saved).toEqual(config)
  expect(game.getConfig()).toBe(saved)
  Object.assign(config, { staminaRecoveryPerMonth: 99 })
  expect(saved.staminaRecoveryPerMonth).toBe(DEFAULT_CONFIG.staminaRecoveryPerMonth)
  expect(() => Object.assign(saved.costs.reclaim, { 0: 0 })).toThrow()
})

describe('Game SDK', () => {
  it('独立持有输入，失败不改快照，成功先提交再通知，可取消订阅', () => {
    const source = createInitialState(1)
    const game = createGame(source)
    const other = createGame(source)
    const before = game.getSnapshot()
    expect(before).toEqual(source)
    expect(before).not.toBe(source)
    let calls = 0
    const unsubscribe = game.subscribe(() => {
      calls++
      expect(game.getSnapshot().cities[1]!.agriculture).toBeGreaterThan(
        before.cities[1]!.agriculture
      )
    })
    expect(game.dispatch({ type: 'reclaim', officerId: 999 })).toMatchObject({
      ok: false,
      reason: 'officer-not-found',
      events: [],
    })
    expect(game.getSnapshot()).toBe(before)
    expect(calls).toBe(0)
    expect(game.dispatch({ type: 'reclaim', officerId: 1 }).ok).toBe(true)
    expect(calls).toBe(1)
    expect(other.getSnapshot()).toEqual(source)
    unsubscribe()
    game.dispatch({ type: 'commerce', officerId: 2 })
    expect(calls).toBe(1)
    expect(() => Object.assign(game.getSnapshot().cities[1]!, { gold: 999 })).toThrow()
  })
})

it('统一拒绝敌将/混合出征/敌城处置，允许己城敌俘且保留底层 actor-agnostic', () => {
  const source = createInitialState(1)
  const game = createGame(source)
  const before = game.getSnapshot()
  for (const action of [
    { type: 'reclaim', officerId: 7 },
    { type: 'campaign', officerIds: [1, 7], targetCityId: 3, provisions: 1 },
    { type: 'banish', officerId: 7 },
    { type: 'behead', captiveId: 7 },
  ] as const) {
    const check = game.canDispatch(action)
    expect(check.ok).toBe(false)
    expect(game.dispatch(action)).toMatchObject({ ...check, events: [] })
    expect(game.getSnapshot()).toBe(before)
  }
  const captiveGame = createGame({
    ...source,
    officers: { ...source.officers, 7: { ...source.officers[7]!, cityId: 1 } },
  })
  expect(captiveGame.dispatch({ type: 'behead', captiveId: 7 }).ok).toBe(true)
})

it('查询按实例绑定，保持未变结果引用，相关变更失效且不能污染结果', () => {
  const game = createGame(createInitialState(1))
  const members = game.query.officersInCity(1)
  const equipment = game.query.itemsOfOfficer(1)
  expect(game.query.officersInCity(1)).toBe(members)
  expect(() => (members as unknown[]).pop()).toThrow()
  const before = game.getSnapshot()
  expect(game.query.canSelectExecutor('reclaim', 1)).toBe(true)
  game.dispatch({ type: 'reclaim', officerId: 1 })
  expect(game.query.canSelectExecutor('reclaim', 1)).toBe(false)
  expect(game.query.officersInCity(1)).not.toBe(members)
  expect(game.query.itemsOfOfficer(1)).toBe(equipment)
  expect(before.pendingCommands).toHaveLength(0)
})

it('合法玩家命令与原纯函数同 seed 回放一致，查询不耗 RNG', async () => {
  const { applyWithEvents } = await import('./game')
  for (const seed of [1, 7, 31, 99]) {
    let reference = createInitialState(seed)
    const game = createGame(reference)
    for (const action of [
      { type: 'reclaim', officerId: 2 },
      { type: 'search', officerId: 3 },
      { type: 'campaign', officerIds: [4, 5], targetCityId: 3, provisions: 1000 },
      { type: 'endMonth' },
      { type: 'battle', action: { type: 'retreat' } },
      { type: 'resumeMonth' },
    ] as const) {
      const expected = applyWithEvents(reference, action)
      const result = game.dispatch(action)
      expect(result.ok).toBe(expected.ok)
      expect(result.reason).toBe(expected.reason)
      expect(result.events).toEqual(expected.events)
      expect(game.getSnapshot()).toEqual(expected.state)
      expect(result).not.toHaveProperty('state')
      const before = game.getSnapshot()
      game.query.playerCities()
      game.query.recruitMaxTroops(1)
      expect(game.getSnapshot()).toBe(before)
      reference = expected.state
    }
  }
})

it('创建时隔离嵌套输入与配置，后续读取和费用不受调用者别名修改影响', async () => {
  const { DEFAULT_CONFIG } = await import('./shared/config')
  const source = createInitialState(1)
  const config = structuredClone(DEFAULT_CONFIG)
  const game = createGame(source, config)
  const before = game.getSnapshot()
  Object.assign(source.cities[1]!, { gold: 0 })
  Object.assign(config.costs.reclaim, [0, 0])
  expect(game.getSnapshot().cities[1]!.gold).toBe(before.cities[1]!.gold)
  expect(game.dispatch({ type: 'reclaim', officerId: 1 }).ok).toBe(true)
  expect(game.getSnapshot().cities[1]!.gold).toBe(before.cities[1]!.gold - 50)
  expect(game.getSnapshot().officers[1]!.stamina).toBe(before.officers[1]!.stamina - 8)
  expect(() => Object.assign(game.getSnapshot().battleMaps[1]!.tiles, { 0: 'city' })).toThrow()
})

it('出征估算按选中名单、库存和实际日耗，零日耗仍至少带一粮', () => {
  const s = createInitialState(1)
  const game = createGame(s)
  expect(game.query.campaignPlan(1, [2, 1], 41)).toMatchObject({
    troops: 200,
    remaining: 1,
    guardTroops: 100,
    daily: 4,
    days: 10,
    recommended: 120,
    left: 359,
  })
  const small = createGame({
    ...s,
    cities: { ...s.cities, 1: { ...s.cities[1]!, food: 3 } },
    officers: { ...s.officers, 1: { ...s.officers[1]!, troops: 1 } },
  })
  expect(small.query.campaignPlan(1, [1])).toMatchObject({ daily: 0, recommended: 1, days: null })
  expect(small.query.campaignPlan(1, [2])).toMatchObject({ recommended: 3, days: 1, left: 0 })
})

it('收入预告按当前月份和取整后的实际增量计算', () => {
  const s = createInitialState(1)
  const game = createGame({ ...s, month: 11 })
  expect(game.query.income('agriculture', 5054, 37)).toEqual({ month: 6, amount: 1263, gain: 9 })
  expect(game.query.income('commerce', 101, 1)).toEqual({ month: 12, amount: 50, gain: 0 })
})

it('战报列出败军每人去向，查看不推进对局，与实际写回一致', () => {
  const s = createInitialState(1)
  const b = initBattle(s, [1, 2], 3, 100)
  const ended = {
    ...s,
    activeBattle: {
      ...b,
      outcome: 'playerLose' as const,
      units: { ...b.units, 2: { ...b.units[2]!, troops: 80 } },
    },
  }
  const game = createGame(ended)
  const before = game.getSnapshot()
  const r = game.query.battleReport()!
  expect(r.playerLoss).toBe(20)
  expect(r.losers.map((o) => o.id)).toEqual([1, 2])
  const after = concludeBattle(ended).state
  expect(r.lostAfter).toBe(
    180 - (after.officers[1]?.troops ?? 0) - (after.officers[2]?.troops ?? 0)
  )
  for (const o of r.losers) expect(o.cityId).toBe(after.officers[o.id]?.cityId)
  expect(game.getSnapshot()).toBe(before)
  expect(game.query.battleReport()).toBe(r)
})
