import { describe, it, expect } from 'vitest'
import { createGame, type GameState } from '../../core'
import { SCENARIOS, lordsForScenario, createScenarioState } from '../../data/scenarios'
import {
  COMMAND_GROUPS,
  startCommand,
  advanceDraft,
  draftToAction,
  isAwaitingTargetCity,
  validTargetCityIds,
  stepBack,
} from './command-draft'

const canSelectExecutor = (state: GameState, command: string, id: number) =>
  createGame(state).query.canSelectExecutor(command, id)
const isSelectableDiplomacyTarget = (
  state: GameState,
  command: string,
  executor: number,
  target: number
) => createGame(state).query.isSelectableDiplomacyTarget(command, executor, target)
const governorOf = (state: GameState, cityId: number) => createGame(state).query.governorOf(cityId)

describe('command-draft', () => {
  it('指令按内政、军备、人事、外交顺序分组且不重不漏', () => {
    expect(Object.keys(COMMAND_GROUPS)).toEqual(['develop', 'military', 'personnel', 'diplomacy'])
    expect(COMMAND_GROUPS).toEqual({
      develop: [
        'reclaim',
        'commerce',
        'patrol',
        'govern',
        'trade',
        'search',
        'banquet',
        'plunder',
        'move',
        'transport',
      ],
      military: ['scout', 'recruit', 'allocate', 'campaign'],
      personnel: ['reward', 'confiscate', 'suborn', 'behead', 'banish'],
      diplomacy: ['entice', 'alienate', 'instigate', 'induce'],
    })
    expect(new Set(Object.values(COMMAND_GROUPS).flat()).size).toBe(23)
  })

  it('执行人-only 命令选将即集齐成 Action', () => {
    const d = advanceDraft(startCommand('reclaim'), { slot: 'executor', officerId: 7 })
    expect(draftToAction(d)).toEqual({ type: 'reclaim', officerId: 7 })
  })

  it('scout/move 在收集执行人后处于等目标城态', () => {
    const d = advanceDraft(startCommand('scout'), { slot: 'executor', officerId: 3 })
    expect(isAwaitingTargetCity(d)).toBe(true)
    expect(draftToAction(d)).toBeNull()
    const done = advanceDraft(d, { slot: 'target-city', targetCityId: 12 })
    expect(draftToAction(done)).toEqual({ type: 'scout', officerId: 3, targetCityId: 12 })
  })

  it('完成 action 的目标城按 canDispatch 结果筛选', () => {
    const draft = advanceDraft(startCommand('scout'), { slot: 'executor', officerId: 3 })
    expect(
      validTargetCityIds(draft, [1, 2, 3], (action) => ({
        ok: action.type === 'scout' && action.targetCityId === 3,
      }))
    ).toEqual([3])
  })

  it('campaign 收集名单、粮草后，选城即成 Action', () => {
    let d = advanceDraft(startCommand('campaign'), {
      slot: 'campaign-members',
      officerIds: [1, 2],
    })
    expect(draftToAction(d)).toBeNull()
    d = advanceDraft(d, { slot: 'provisions', provisions: 500 })
    expect(draftToAction(d)).toBeNull()
    d = advanceDraft(d, { slot: 'target-city', targetCityId: 9 })
    expect(draftToAction(d)).toEqual({
      type: 'campaign',
      officerIds: [1, 2],
      targetCityId: 9,
      provisions: 500,
    })
  })

  it('recruit 数量终结槽集齐成 Action', () => {
    const d = advanceDraft(
      advanceDraft(startCommand('recruit'), { slot: 'executor', officerId: 5 }),
      { slot: 'amount', amount: 200 }
    )
    expect(draftToAction(d)).toEqual({ type: 'recruit', officerId: 5, amount: 200 })
  })
})

describe('水墨地图多阶段目标选择', () => {
  it('回退保留出征名单供修改，清空旧目标与粮草，不能误提交旧命令', () => {
    let draft = advanceDraft(startCommand('campaign'), {
      slot: 'campaign-members',
      officerIds: [1, 2],
    })
    draft = advanceDraft(draft, { slot: 'provisions', provisions: 500 })
    draft = advanceDraft(draft, { slot: 'target-city', targetCityId: 9 })
    expect(stepBack(draft)).toMatchObject({ awaiting: 'provisions', provisions: 500 })
    const back = stepBack(stepBack(draft))
    expect(back).toEqual({
      kind: 'collect',
      command: 'campaign',
      awaiting: 'campaign-members',
      officerIds: [1, 2],
    })
    expect(
      draftToAction(advanceDraft(back, { slot: 'campaign-members', officerIds: [3] }))
    ).toBeNull()
    expect(draftToAction(draft)).toEqual({
      type: 'campaign',
      officerIds: [1, 2],
      targetCityId: 9,
      provisions: 500,
    })
  })

  it('出征用已选粮草校验目标，选城后可立即派发', () => {
    let draft = advanceDraft(startCommand('campaign'), {
      slot: 'campaign-members',
      officerIds: [1, 2],
    })
    draft = advanceDraft(draft, { slot: 'provisions', provisions: 200 })
    const probes: unknown[] = []
    const targets = validTargetCityIds(draft, [1, 2, 3], (action) => {
      probes.push(action)
      return {
        ok: action.type === 'campaign' && action.targetCityId === 3 && action.provisions === 200,
      }
    })
    expect(targets).toEqual([3])
    expect(probes).toHaveLength(3)
    expect(draftToAction(draft)).toBeNull()
    const next = advanceDraft(draft, { slot: 'target-city', targetCityId: 3 })
    expect(draftToAction(next)).toEqual({
      type: 'campaign',
      officerIds: [1, 2],
      targetCityId: 3,
      provisions: 200,
    })
  })

  it('输送用零资源校验目标，选城后继续收集资源', () => {
    const draft = advanceDraft(startCommand('transport'), { slot: 'executor', officerId: 1 })
    expect(
      validTargetCityIds(draft, [1, 2], (action) => ({
        ok:
          action.type === 'transport' &&
          action.targetCityId === 2 &&
          action.food === 0 &&
          action.gold === 0 &&
          action.troops === 0,
      }))
    ).toEqual([2])
    const next = advanceDraft(draft, { slot: 'target-city', targetCityId: 2 })
    expect(next.kind === 'collect' && next.awaiting).toBe('amount')
    expect(draftToAction(next)).toBeNull()
  })
})

describe('武将列表只按占用、俘虏和外交身份筛选', () => {
  function fixture() {
    const scenarioId = SCENARIOS[0]!.id
    const playerLordId = lordsForScenario(scenarioId).find((o) => o.name === '曹操')!.id
    const game = createScenarioState({ scenarioId, playerLordId, seed: 31 })
    return { game, officerId: playerLordId, cityId: game.officers[playerLordId]!.cityId! }
  }

  it('占用者从普通指令中隐藏，赏赐和没收保留；俘虏不能作为执行人', () => {
    const { game, officerId, cityId } = fixture()
    const next = { ...game, pendingCommands: [{ type: 'reclaim' as const, officerId }] }
    const snapshot = JSON.stringify(next)
    for (const command of [
      'reclaim',
      'recruit',
      'allocate',
      'trade',
      'scout',
      'transport',
      'entice',
    ] as const) {
      expect(canSelectExecutor(next, command, officerId)).toBe(false)
    }
    expect(canSelectExecutor(next, 'reward', officerId)).toBe(true)
    expect(canSelectExecutor(next, 'confiscate', officerId)).toBe(true)
    const captured = {
      ...game,
      cities: { ...game.cities, [cityId]: { ...game.cities[cityId]!, lordId: -1 } },
    }
    expect(canSelectExecutor(captured, 'reward', officerId)).toBe(false)
    expect(JSON.stringify(next)).toBe(snapshot)
  })

  it('金粮、体力为零或没有后续目标也不隐藏执行人，真实点击仍由下令入口拒绝', () => {
    const { game, officerId, cityId } = fixture()
    const next = {
      ...game,
      cities: { [cityId]: { ...game.cities[cityId]!, gold: 0, food: 0 } },
      officers: { [officerId]: { ...game.officers[officerId]!, stamina: 0 } },
      items: {},
    }
    const instance = createGame(next)
    const before = instance.getSnapshot()
    for (const command of [
      'reclaim',
      'recruit',
      'reward',
      'confiscate',
      'move',
      'transport',
      'entice',
      'induce',
    ] as const) {
      expect(canSelectExecutor(next, command, officerId)).toBe(true)
    }
    const result = instance.dispatch({ type: 'reclaim', officerId })
    expect(result.ok).toBe(false)
    expect(result.reason).toBe('gold-insufficient')
    expect(instance.getSnapshot()).toBe(before)
  })

  it('外交目标身份不受执行人的资源、体力和城池压制条件掩盖', () => {
    const { game, officerId, cityId } = fixture()
    const next = {
      ...game,
      cities: { ...game.cities, [cityId]: { ...game.cities[cityId]!, gold: 0 } },
      officers: { ...game.officers, [officerId]: { ...game.officers[officerId]!, stamina: 0 } },
    }
    const candidates = Object.values(next.officers)
    const ordinary = candidates.filter(
      (o) =>
        o.cityId !== null &&
        o.lordId !== null &&
        o.lordId !== officerId &&
        o.id !== o.lordId &&
        next.cities[o.cityId]?.lordId === o.lordId
    )
    for (const command of ['entice', 'alienate'] as const) {
      expect(
        candidates
          .filter((o) => isSelectableDiplomacyTarget(next, command, officerId, o.id))
          .map((o) => o.id)
      ).toEqual(ordinary.map((o) => o.id))
    }
    expect(
      candidates
        .filter((o) => isSelectableDiplomacyTarget(next, 'instigate', officerId, o.id))
        .map((o) => o.id)
    ).toEqual(ordinary.filter((o) => governorOf(next, o.cityId!)?.id === o.id).map((o) => o.id))
    const lords = candidates.filter(
      (o) =>
        o.cityId !== null &&
        o.lordId === o.id &&
        o.id !== officerId &&
        next.cities[o.cityId]?.lordId === o.lordId
    )
    expect(lords.length).toBeGreaterThan(0)
    expect(
      candidates
        .filter((o) => isSelectableDiplomacyTarget(next, 'induce', officerId, o.id))
        .map((o) => o.id)
    ).toEqual(lords.map((o) => o.id))
  })
})
