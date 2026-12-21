import { describe, expect, it } from 'vitest'
import { createGame, DEFAULT_CONFIG, type GameState } from './core'
import { createScenarioState, lordsForScenario, SCENARIOS } from './data/scenarios'
import { createInitialState } from './core/world/fixture'
import {
  quarters,
  reportsFor,
  appendReports,
  canSaveGame,
  listSaves,
  loadGame,
  saveGame,
} from './saves'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

describe('三个手动存档位', () => {
  it('四剧本均完整往返；包含未来武将、装备、地图及当月命令，继续同操作得到同结果', () => {
    for (const scenario of SCENARIOS) {
      const playerLordId = lordsForScenario(scenario.id)[0]!.id
      const source = createGame(
        createScenarioState({ scenarioId: scenario.id, playerLordId, seed: 42 }),
        {
          ...DEFAULT_CONFIG,
          staminaRecoveryPerMonth: 7,
          aiLevelUpRate: 2,
          costs: { ...DEFAULT_CONFIG.costs, reclaim: [3, 2] },
        }
      )
      const member = source.query.officersInCity(source.query.playerCities()[0]!.id, {
        onlyAvailable: true,
      })[0]!
      expect(source.dispatch({ type: 'reclaim', officerId: member.id }).ok).toBe(true)
      const before = source.getSnapshot()
      const storage = memoryStorage()
      expect(saveGame(1, source, null, false, storage).ok).toBe(true)
      expect(source.getSnapshot()).toBe(before)
      const restored = loadGame(1, storage)
      expect(restored.ok).toBe(true)
      if (!restored.ok) throw new Error(restored.error)
      expect(restored.value).not.toBe(source)
      expect(restored.value.getConfig()).toEqual(source.getConfig())
      expect(restored.value.getSnapshot()).toEqual(before)
      expect(restored.value.dispatch({ type: 'reclaim', officerId: member.id })).toEqual(
        source.dispatch({ type: 'reclaim', officerId: member.id })
      )
      expect(restored.value.dispatch({ type: 'endMonth' })).toEqual(
        source.dispatch({ type: 'endMonth' })
      )
      expect(restored.value.getSnapshot()).toEqual(source.getSnapshot())
    }
  })

  it('固定三槽互不覆盖；覆写需匹配已确认的旧内容，异常写入保留原档', () => {
    const storage = memoryStorage()
    const game = createGame(createInitialState(123))
    expect(listSaves(storage).map((s) => s.status)).toEqual(['empty', 'empty', 'empty'])
    for (const slot of [1, 2, 3] as const)
      expect(saveGame(slot, game, null, false, storage).ok).toBe(true)
    const before = new Map(storage.data)
    expect(listSaves(storage)).toHaveLength(3)
    expect(saveGame(1, game, null, false, storage)).toEqual({ ok: false, error: 'changed' })
    const token = listSaves(storage)[0]!.token
    expect(
      saveGame(1, game, token, false, {
        getItem: storage.getItem,
        setItem: () => {
          throw new DOMException('full', 'QuotaExceededError')
        },
      })
    ).toEqual({ ok: false, error: 'unavailable' })
    expect(storage.data).toEqual(before)
    game.dispatch({ type: 'reclaim', officerId: 1 })
    expect(saveGame(1, game, token, false, storage).ok).toBe(true)
    expect(storage.getItem('shanhe.save.2')).toBe(before.get('shanhe.save.2'))
    expect(storage.getItem('shanhe.save.3')).toBe(before.get('shanhe.save.3'))
    expect(loadGame(1, storage)).toMatchObject({ ok: true })
  })

  it('损坏槽和错误版本不影响有效槽，存储不可用也不会抛出', () => {
    const storage = memoryStorage()
    expect(saveGame(3, createGame(createInitialState(1)), null, false, storage).ok).toBe(true)
    storage.setItem('shanhe.save.1', '{broken')
    storage.setItem('shanhe.save.2', JSON.stringify({ version: 999 }))
    expect(listSaves(storage)).toMatchObject([
      { slot: 1, status: 'invalid', error: 'corrupt' },
      { slot: 2, status: 'invalid', error: 'incompatible' },
      { slot: 3, status: 'saved' },
    ])
    expect(loadGame(1, storage)).toEqual({ ok: false, error: 'corrupt' })
    expect(loadGame(2, storage)).toEqual({ ok: false, error: 'incompatible' })
    expect(loadGame(3, storage).ok).toBe(true)
    expect(saveGame(1, createGame(createInitialState(1)), '{broken', false, storage).ok).toBe(true)
    const denied = {
      getItem: (): null => {
        throw new Error('blocked')
      },
      setItem: storage.setItem,
    }
    expect(listSaves(denied).every((s) => s.status === 'invalid')).toBe(true)
    expect(loadGame(1, denied)).toEqual({ ok: false, error: 'unavailable' })
  })

  it('拒绝缺字段、非法判别式、地图和实体引用；读取失败不修改磁盘', () => {
    const storage = memoryStorage()
    saveGame(1, createGame(createInitialState(1)), null, false, storage)
    const original = storage.getItem('shanhe.save.1')!
    for (const corrupt of [
      (v: Record<string, unknown>) => {
        delete v.config
      },
      (v: { state: GameState }) => {
        Object.assign(v.state, { month: 13 })
      },
      (v: { state: GameState }) => {
        Object.assign(v.state.officers[1]!, { cityId: 9999 })
      },
      (v: { state: GameState }) => {
        Object.assign(v.state.officers[1]!, { troopType: 'unknown' })
      },
      (v: { state: GameState }) => {
        Object.assign(v.state, { pendingCommands: [{ type: 'unknown', officerId: 1 }] })
      },
      (v: { state: GameState }) => {
        Object.assign(v.state, { battleMaps: {} })
      },
      (v: { state: GameState }) => {
        Object.assign(v.state, {
          pendingCommands: [{ type: 'move', officerId: 1, targetCityId: 9999 }],
        })
      },
    ]) {
      const data = JSON.parse(original)
      corrupt(data)
      const raw = JSON.stringify(data)
      storage.setItem('shanhe.save.1', raw)
      expect(loadGame(1, storage)).toEqual({ ok: false, error: 'corrupt' })
      expect(storage.getItem('shanhe.save.1')).toBe(raw)
    }
  })

  it('消息和三个暂停态禁止保存，保留原档；正常经营可保存已下达命令', () => {
    const storage = memoryStorage()
    const state = createInitialState(1)
    const game = createGame(state)
    saveGame(1, game, null, false, storage)
    const before = storage.getItem('shanhe.save.1')
    expect(canSaveGame(state, true)).toBe(false)
    expect(saveGame(1, game, before, true, storage)).toEqual({ ok: false, error: 'not-ready' })
    for (const paused of [
      { pendingDefense: { targetCityId: 1 } },
      { pendingSuccession: { lordId: 1 } },
      { activeBattle: {} as NonNullable<GameState['activeBattle']> },
    ]) {
      const pausedGame = createGame({ ...state, ...paused })
      expect(canSaveGame(pausedGame.getSnapshot())).toBe(false)
      expect(saveGame(1, pausedGame, before, false, storage)).toEqual({
        ok: false,
        error: 'not-ready',
      })
    }
    expect(storage.getItem('shanhe.save.1')).toBe(before)
    expect(canSaveGame({ ...state, pendingCommands: [{ type: 'reclaim', officerId: 1 }] })).toBe(
      true
    )
  })
})

it('军报按对局隔离，随存档恢复，旧版缺少军报仍能读取', () => {
  const storage = memoryStorage()
  const game = createGame(createInitialState(7))
  quarters.set(game, { start: game.getSnapshot().month, wins: 1, losses: 0, gained: 1, lost: 0 })
  appendReports(game, ['许昌之战'])
  expect(saveGame(1, game, null, false, storage).ok).toBe(true)
  appendReports(game, ['长安旱灾'])
  const restored = loadGame(1, storage)
  expect(restored.ok && reportsFor(restored.value)).toEqual(['许昌之战'])
  const raw = JSON.parse(storage.getItem('shanhe.save.1')!)
  expect(restored.ok && quarters.get(restored.value)).toEqual(quarters.get(game))
  raw.quarter.wins = -1
  storage.setItem('shanhe.save.1', JSON.stringify(raw))
  expect(loadGame(1, storage)).toEqual({ ok: false, error: 'corrupt' })
  delete raw.quarter
  delete raw.reports
  storage.setItem('shanhe.save.1', JSON.stringify(raw))
  const old = loadGame(1, storage)
  expect(old.ok && reportsFor(old.value)).toEqual([])
})
