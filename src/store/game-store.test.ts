import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { createGameStore, GameStoreProvider, useCurrentGame } from './game-store'
import type { OutcomeEvent } from '../core/shared/outcome'
import { createInitialState } from '../core/world/fixture'

const fixtureStore = (seed = 1) => createGameStore({ initialGame: createInitialState(seed) })

/** 取队列中首个该 kind 的事件载荷（无则 undefined）。 */
function findEvent(
  store: ReturnType<typeof createGameStore>,
  kind: OutcomeEvent['kind']
): OutcomeEvent | undefined {
  for (const f of store.getState().feedback) {
    if (f.payload.kind === 'event' && f.payload.event.kind === kind) return f.payload.event
  }
  return undefined
}

describe('game-store', () => {
  it('处斩后的瞬态反馈保留下令前人物姓名，且不写入对局', () => {
    const game = createInitialState(1)
    const captive = { ...game.officers[7]!, cityId: 1 }
    const store = createGameStore({
      initialGame: { ...game, officers: { ...game.officers, 7: captive } },
    })
    expect(store.getState().dispatch({ type: 'behead', captiveId: 7 }).ok).toBe(true)
    expect(store.getState().game!.officers[7]).toBeUndefined()
    expect(store.getState().feedback[0]?.context?.officers[7]?.name).toBe('荀彧')
    expect(store.getState().game).not.toHaveProperty('context')
  })

  it('React 控件读取最近的对局 Provider，默认仍使用正常单例', () => {
    function CurrentLord() {
      return createElement('span', null, useCurrentGame().playerLordId)
    }
    const store = fixtureStore()
    const nested = createGameStore({ initialGame: { ...createInitialState(2), playerLordId: 2 } })
    const markup = renderToString(
      createElement(GameStoreProvider, {
        store,
        children: [
          createElement(CurrentLord, { key: 'outer' }),
          createElement(GameStoreProvider, {
            key: 'inner',
            store: nested,
            children: createElement(CurrentLord),
          }),
        ],
      })
    )
    expect(markup).toBe('<span>1</span><span>2</span>')
    expect(() => renderToString(createElement(CurrentLord))).toThrow('game has not started')
  })

  it('两个 store 共享初始快照时，下令与反馈仍相互隔离', () => {
    const initial = createInitialState(1)
    const normal = createGameStore({ initialGame: initial })
    const isolated = createGameStore({ initialGame: initial })
    let changes = 0
    const unsubscribe = isolated.subscribe(() => changes++)
    expect(isolated.getState().dispatch({ type: 'reclaim', officerId: 1 }).ok).toBe(true)
    unsubscribe()
    expect(changes).toBe(1)
    expect(normal.getState().game).toBe(initial)
    expect(normal.getState().feedback).toEqual([])
    expect(isolated.getState().game).not.toBe(initial)
    const snapshot = isolated.getState().game
    isolated.getState().clearFeedback()
    expect(changes).toBe(1)
    expect(isolated.getState().game).toBe(snapshot)
  })

  it('默认无对局且 feedback 为空', () => {
    const store = createGameStore()
    expect(store.getState().game).toBeNull()
    expect(store.getState().feedback).toEqual([])
  })

  it('无对局时 dispatch/canDispatch 抛程序错误', () => {
    const store = createGameStore()
    expect(() => store.getState().dispatch({ type: 'endMonth' })).toThrow(/game has not started/)
    expect(() => store.getState().canDispatch({ type: 'endMonth' })).toThrow(/game has not started/)
  })

  it('可显式注入 fixture，feedback 为空', () => {
    const store = fixtureStore()
    const { game, feedback } = store.getState()
    expect(game).not.toBeNull()
    if (!game) throw new Error('expected fixture game')
    expect(game.year).toBe(189)
    expect(game.month).toBe(1)
    expect(game.playerLordId).toBe(1)
    expect(feedback).toEqual([])
  })

  it('dispatch 即时指令成功：更新 game + 入队 develop-done 事件 + 返回 ok', () => {
    const store = fixtureStore()
    const before = store.getState().game!.cities[1]!.agriculture
    const result = store.getState().dispatch({ type: 'reclaim', officerId: 1 })
    expect(result.ok).toBe(true)
    expect(store.getState().game!.cities[1]!.agriculture).toBeGreaterThan(before)
    const ev = findEvent(store, 'develop-done')
    expect(ev?.kind).toBe('develop-done')
  })

  it('dispatch 失败：game 不变 + 入队 failure(reason) + 返回 ok:false', () => {
    const store = fixtureStore()
    const snapshot = store.getState().game
    const result = store.getState().dispatch({ type: 'reclaim', officerId: 999 })
    expect(result.ok).toBe(false)
    expect(result.reason).toBe('officer-not-found')
    expect(store.getState().game).toBe(snapshot)
    const item = store.getState().feedback.at(-1)!
    expect(item.payload.kind).toBe('failure')
    if (item.payload.kind === 'failure') {
      expect(item.payload.action).toBe('reclaim')
      expect(item.payload.reason).toBe('officer-not-found')
    }
  })

  it('dispatch 成功额外入队 issued 确认项（带完整 action）', () => {
    const store = fixtureStore()
    store.getState().dispatch({ type: 'reclaim', officerId: 1 })
    const issued = store.getState().feedback.find((f) => f.payload.kind === 'issued')
    expect(issued).toBeDefined()
    if (issued?.payload.kind === 'issued') {
      expect(issued.payload.action).toEqual({ type: 'reclaim', officerId: 1 })
    }
  })

  it('dispatch 失败不入队 issued（只入 failure）', () => {
    const store = fixtureStore()
    store.getState().dispatch({ type: 'reclaim', officerId: 999 })
    expect(store.getState().feedback.some((f) => f.payload.kind === 'issued')).toBe(false)
  })

  it('endMonth 推进月份；先掠夺再 endMonth → 队列含 plunder-done', () => {
    const store = fixtureStore()
    store.getState().dispatch({ type: 'plunder', officerId: 1 })
    store.getState().dispatch({ type: 'endMonth' })
    expect(store.getState().game!.month).toBe(2)
    expect(findEvent(store, 'plunder-done')?.kind).toBe('plunder-done')
  })

  it('canDispatch 返回 canApply 结果且不改状态', () => {
    const store = fixtureStore()
    const snapshot = store.getState().game
    expect(store.getState().canDispatch({ type: 'reclaim', officerId: 1 }).ok).toBe(true)
    expect(store.getState().canDispatch({ type: 'reclaim', officerId: 999 })).toEqual({
      ok: false,
      reason: 'officer-not-found',
    })
    expect(store.getState().game).toBe(snapshot)
  })

  it('dismiss 仅移除该项、clearFeedback 清空', () => {
    const store = fixtureStore()
    store.getState().dispatch({ type: 'reclaim', officerId: 1 })
    store.getState().dispatch({ type: 'commerce', officerId: 2 })
    const [first] = store.getState().feedback
    store.getState().dismiss(first!.id)
    expect(store.getState().feedback.some((f) => f.id === first!.id)).toBe(false)
    store.getState().clearFeedback()
    expect(store.getState().feedback).toEqual([])
  })

  it('feedback id 唯一且单调递增', () => {
    const store = fixtureStore()
    store.getState().dispatch({ type: 'reclaim', officerId: 1 })
    store.getState().dispatch({ type: 'commerce', officerId: 2 })
    const ids = store.getState().feedback.map((f) => f.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...ids]).toEqual([...ids].sort((a, b) => a - b))
  })

  it('newGame 创建正式剧本、替换 game 并清空 feedback', () => {
    const store = fixtureStore()
    store.getState().dispatch({ type: 'reclaim', officerId: 1 })
    store.getState().newGame({ scenarioId: 'period-1', playerLordId: 1, seed: 2 })
    expect(store.getState().game?.year).toBe(190)
    expect(store.getState().game?.playerLordId).toBe(1)
    expect(Object.keys(store.getState().game!.cities)).toHaveLength(38)
    expect(store.getState().feedback).toEqual([])
  })
})

it('战斗只返回演出事件，保留已有经营反馈且一次通知；失败也不入经营队列', async () => {
  const { initBattle } = await import('../core/military/battle')
  const game = createInitialState(31)
  const store = createGameStore({ initialGame: game })
  store.getState().dispatch({ type: 'search', officerId: 1 })
  const battleGame = { ...game, activeBattle: initBattle(game, [4, 5], 3, 1000) }
  store.setState({ game: battleGame })
  const feedback = store.getState().feedback
  let notifications = 0
  const unsubscribe = store.subscribe(() => notifications++)
  const result = store.getState().dispatch({
    type: 'battle',
    action: { type: 'act', officerId: 4, terminal: { kind: 'rest' } },
  })
  expect(result.ok).toBe(true)
  expect(result.events.some((event) => event.kind === 'battle-step')).toBe(true)
  expect(store.getState().feedback).toBe(feedback)
  expect(notifications).toBe(1)
  const failure = store.getState().dispatch({
    type: 'battle',
    action: { type: 'act', officerId: 4, terminal: { kind: 'rest' } },
  })
  expect(failure.reason).toBe('unit-already-acted')
  expect(failure.state).toBe(result.state)
  expect(store.getState().feedback).toBe(feedback)
  expect(notifications).toBe(1)
  unsubscribe()
})

it('反馈仅采集本批引用的身份，保留删除人物；同批结果共用快照', () => {
  const game = createInitialState(31)
  const store = createGameStore({
    initialGame: {
      ...game,
      officers: { ...game.officers, 7: { ...game.officers[7]!, cityId: 1 } },
    },
  })
  store.getState().dispatch({ type: 'behead', captiveId: 7 })
  const context = store.getState().feedback[0]!.context!
  expect(context.officers).toEqual({ 7: { name: '荀彧', lordId: 6 } })
  expect(context.cityNames).toEqual({})
  expect(context.itemNames).toEqual({})
  store.getState().clearFeedback()
  store.getState().dispatch({ type: 'reclaim', officerId: 2 })
  const items = store.getState().feedback
  expect(items).toHaveLength(2)
  expect(items[0]!.context).toBe(items[1]!.context)
  expect(Object.keys(items[0]!.context!.officers)).toEqual(['2'])
  expect(items[0]!.context!.cityNames).toEqual({ 1: '成都' })
})
