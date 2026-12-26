import { expect, it } from 'vitest'
import { createGame, type Action } from '../../core'
import { createInitialState } from '../../core/world/fixture'
import { initBattle } from '../../core/military/battle'
import { feedbackItems } from './queue'

it('战斗结果由场景单路消费，失败不通知，客户端不生成经营消息', () => {
  const source = createInitialState(31)
  const game = createGame({ ...source, activeBattle: initBattle(source, [4, 5], 3, 1000) })
  const action: Action = {
    type: 'battle',
    action: { type: 'act', officerId: 4, terminal: { kind: 'rest' } },
  }
  let notifications = 0
  const unsubscribe = game.subscribe(() => notifications++)
  const result = game.dispatch(action)
  const snapshot = game.getSnapshot()
  expect(result.ok).toBe(true)
  expect(result.events.some((event) => event.kind === 'battle-step')).toBe(true)
  expect(result.context).toBeUndefined()
  expect(feedbackItems(action, result, 10)).toEqual([])
  expect(notifications).toBe(1)
  const failure = game.dispatch(action)
  expect(failure.reason).toBe('unit-already-acted')
  expect(feedbackItems(action, failure, 10)).toEqual([])
  expect(game.getSnapshot()).toBe(snapshot)
  expect(notifications).toBe(1)
  unsubscribe()
})

it('SDK 固定历史身份，客户端生成确认和事件并共用本批身份，失败仍可报告', () => {
  const source = createInitialState(31)
  const game = createGame({
    ...source,
    officers: { ...source.officers, 7: { ...source.officers[7]!, cityId: 1 } },
  })
  const behead: Action = { type: 'behead', captiveId: 7 }
  const deleted = game.dispatch(behead)
  expect(game.getSnapshot().officers[7]).toBeUndefined()
  expect(deleted.context?.officers).toEqual({ 7: { name: '荀彧', lordId: 6 } })
  expect(game.getSnapshot()).not.toHaveProperty('context')
  const action: Action = { type: 'reclaim', officerId: 2 }
  const items = feedbackItems(action, game.dispatch(action), 2)
  expect(items.map((item) => item.id)).toEqual([2, 3])
  expect(items[0]!.context).toBe(items[1]!.context)
  expect(items[0]!.context?.cityNames).toEqual({ 1: '成都' })
  expect(Object.keys(items[0]!.context!.officers)).toEqual(['2'])
  const failure = feedbackItems(action, game.dispatch(action), 4)
  expect(failure[0]!.payload).toMatchObject({ kind: 'failure', reason: 'officer-busy' })
})
