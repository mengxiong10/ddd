import { it, expect } from 'vitest'
import { createGame } from '../../core'
import { createInitialState } from '../../core/world/fixture'
import { situationReports } from './situation'
import { quarters } from '../../saves'

it('季度只计己方战果，跨年归零，天下局势保留易主时的归属', () => {
  const state = createInitialState(1)
  const game = createGame({ ...state, month: 1, year: state.year + 1 })
  const city = state.cities[3]!
  const before = {
    ...state,
    month: 12,
    cities: { ...state.cities, 3: { ...city, lordId: state.playerLordId } },
  }
  quarters.set(game, { start: 10, wins: 1, losses: 0, gained: 1, lost: 0 })
  const reports = situationReports(game, before, [
    { kind: 'campaign-result', winnerLordId: 6, cityId: 3, playerLost: true },
    { kind: 'campaign-result', winnerLordId: 6, cityId: 4, playerLost: false },
    { kind: 'campaign-result', winnerLordId: 1, cityId: 1, playerLost: false },
  ])
  expect(reports[0]).toContain('许昌 · 刘备 → 曹操')
  expect(reports[1]).toContain('10—12月 · 季度战果\n2 胜 · 1 负\n新得 1 城 · 失去 1 城')
  expect(quarters.has(game)).toBe(false)
})

it('交互战斗在撤退后续月计一次，战中不生成阶段战果', () => {
  const game = createGame({ ...createInitialState(1), month: 3 })
  game.dispatch({ type: 'campaign', officerIds: [4, 5], targetCityId: 3, provisions: 100 })
  game.dispatch({ type: 'endMonth' })
  game.dispatch({ type: 'battle', action: { type: 'retreat' } })
  const before = game.getSnapshot()
  expect(before.activeBattle?.outcome).toBe('playerLose')
  const result = game.dispatch({ type: 'resumeMonth' })
  expect(result.ok).toBe(true)
  expect(situationReports(game, before, result.events).at(-1)).toContain(
    '3月 · 季度战果\n0 胜 · 1 负'
  )
})
