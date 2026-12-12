/// <reference types="node" />
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createInitialState } from './world/fixture'
import { applyWithEvents, canApply, type Action } from './game'
import type { GameState } from './game-state'
import { initBattle } from './military/battle'
import { createScenarioState, lordsForScenario, SCENARIOS } from '../data/scenarios'

// Captured before refactoring. Hash complete results, including state/RNG and ordered events.
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const actions: readonly Action[] = [
  { type: 'reclaim', officerId: 2 },
  { type: 'commerce', officerId: 2 },
  { type: 'patrol', officerId: 2 },
  { type: 'govern', officerId: 2 },
  { type: 'banquet', officerId: 2 },
  { type: 'search', officerId: 2 },
  { type: 'plunder', officerId: 2 },
  { type: 'recruit', officerId: 2, amount: 10 },
  { type: 'allocate', officerId: 2, amount: 0 },
  { type: 'trade', officerId: 2, mode: 'buy', amount: 1 },
  { type: 'trade', officerId: 2, mode: 'sell', amount: 1 },
  { type: 'reward', officerId: 2, itemId: 1 },
  { type: 'confiscate', officerId: 2, itemId: 1 },
  { type: 'suborn', officerId: 2, captiveId: 8 },
  { type: 'behead', captiveId: 8 },
  { type: 'banish', officerId: 2 },
  { type: 'entice', officerId: 2, targetOfficerId: 7 },
  { type: 'alienate', officerId: 2, targetOfficerId: 7 },
  { type: 'instigate', officerId: 2, targetOfficerId: 9 },
  { type: 'induce', officerId: 2, targetOfficerId: 6 },
  { type: 'scout', officerId: 2, targetCityId: 3 },
  { type: 'move', officerId: 2, targetCityId: 2 },
  { type: 'transport', officerId: 2, targetCityId: 2, food: 10, gold: 10, troops: 0 },
  { type: 'campaign', officerIds: [4, 5], targetCityId: 3, provisions: 100 },
]

function variants(base: GameState): GameState[] {
  const officer = base.officers[2]!
  const city = base.cities[1]!
  return [
    base,
    { ...base, officers: { ...base.officers, 8: { ...base.officers[8]!, cityId: 1 } } },
    {
      ...base,
      items: {
        ...base.items,
        1: { ...base.items[1]!, holder: { kind: 'officer', officerId: 2, equipSeq: 0 } },
      },
    },
    { ...base, pendingCommands: [{ type: 'search', officerId: 2 }] },
    {
      ...base,
      cities: {
        ...base.cities,
        1: {
          ...city,
          gold: 0,
          food: 0,
          agriculture: city.agricultureCap,
          commerce: city.commerceCap,
          disasterPrevention: 100,
        },
      },
      officers: { ...base.officers, 2: { ...officer, stamina: 0 } },
    },
    { ...base, officers: { ...base.officers, 2: { ...officer, lordId: 6 } } },
    { ...base, officers: { ...base.officers, 2: { ...officer, cityId: null } } },
    {
      ...base,
      officers: Object.fromEntries(Object.entries(base.officers).filter(([id]) => id !== '2')),
    },
  ]
}

function run(state: GameState, action: Action) {
  const before = JSON.stringify(state)
  const result = applyWithEvents(state, action)
  expect(JSON.stringify(state)).toBe(before)
  if (!result.ok) {
    expect(result.state).toBe(state)
    expect(result.events).toEqual([])
  }
  return { check: canApply(state, action), result }
}

describe('重构前行为回放（修改实现不得更新基线）', () => {
  it('全部经营命令的成功、失败、多条件优先级及月末效果', () => {
    const hash = createHash('sha256')
    for (const seed of [1, 31, 2026]) {
      for (const state of variants(createInitialState(seed))) {
        for (const action of actions) {
          const result = run(state, action)
          hash.update(JSON.stringify(result))
          if (
            result.result.ok &&
            !Object.values(result.result.state.officers).some(
              (o) => o.cityId === null && o.id === 2
            )
          )
            hash.update(JSON.stringify(run(result.result.state, { type: 'endMonth' })))
        }
      }
    }
    expect(hash.digest('hex')).toMatchSnapshot()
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

  it.each(SCENARIOS)('$id 所有君主开局、固定 seed 连续十二个月', ({ id }) => {
    const hash = createHash('sha256')
    for (const lord of lordsForScenario(id)) {
      let state = createScenarioState({ scenarioId: id, playerLordId: lord.id, seed: 31 })
      hash.update(JSON.stringify(state))
      for (let month = 0; month < 12; month++) {
        const result = run(state, { type: 'endMonth' })
        hash.update(JSON.stringify(result))
        state = result.result.state
        // Keep pause state in the baseline; continuation is covered separately below.
        if (state.activeBattle || state.pendingDefense || state.pendingSuccession) break
      }
    }
    expect(hash.digest('hex')).toMatchSnapshot()
  })

  it('交互式战斗、战后恢复月末、守军与继位选择', () => {
    const base = createInitialState(31)
    let state: GameState = { ...base, activeBattle: initBattle(base, [4, 5], 3, 100) }
    const results = []
    while (state.activeBattle && !state.activeBattle.outcome) {
      const result = run(state, { type: 'battle', action: { type: 'endDay' } })
      results.push(digest(result))
      state = result.result.state
    }
    results.push(digest(run(state, { type: 'resumeMonth' })))
    const defending: GameState = {
      ...base,
      pendingDefense: { targetCityId: 1 },
      pendingCommands: [{ type: 'campaign', officerIds: [6, 7], targetCityId: 1, provisions: 100 }],
    }
    results.push(digest(run(defending, { type: 'chooseDefenders', officerIds: [1, 2] })))
    results.push(digest(run(defending, { type: 'chooseDefenders', officerIds: [] })))
    const succession: GameState = {
      ...base,
      pendingSuccession: { lordId: 1 },
      officers: { ...base.officers, 1: { ...base.officers[1]!, cityId: 3 } },
    }
    results.push(digest(run(succession, { type: 'chooseSuccessor', officerId: 2 })))
    expect(results).toMatchSnapshot()
  })
})
