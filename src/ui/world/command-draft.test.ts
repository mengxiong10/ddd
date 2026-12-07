import { describe, it, expect } from 'vitest'
import {
  COMMAND_GROUPS,
  startCommand,
  advanceDraft,
  draftToAction,
  isAwaitingTargetCity,
  validTargetCityIds,
} from './command-draft'

describe('command-draft', () => {
  it('指令按内政、军备、人事、外交顺序分组且不重不漏', () => {
    expect(Object.keys(COMMAND_GROUPS)).toEqual(['develop', 'military', 'personnel', 'diplomacy'])
    expect(COMMAND_GROUPS).toEqual({
      develop: ['reclaim', 'commerce', 'patrol', 'govern', 'trade', 'search', 'banquet'],
      military: ['scout', 'recruit', 'allocate', 'plunder', 'move', 'transport', 'campaign'],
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

  it('campaign 收集名单+目标城+粮草后成 Action', () => {
    let d = advanceDraft(startCommand('campaign'), {
      slot: 'campaign-members',
      officerIds: [1, 2],
    })
    expect(draftToAction(d)).toBeNull()
    d = advanceDraft(d, { slot: 'target-city', targetCityId: 9 })
    expect(draftToAction(d)).toBeNull()
    d = advanceDraft(d, { slot: 'provisions', provisions: 500 })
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
  it('出征用最小粮草校验目标，选城后仍等待真实粮草且不修改原草稿', () => {
    const draft = advanceDraft(startCommand('campaign'), {
      slot: 'campaign-members',
      officerIds: [1, 2],
    })
    const probes: unknown[] = []
    const targets = validTargetCityIds(draft, [1, 2, 3], (action) => {
      probes.push(action)
      return {
        ok: action.type === 'campaign' && action.targetCityId === 3 && action.provisions === 1,
      }
    })
    expect(targets).toEqual([3])
    expect(probes).toHaveLength(3)
    expect(draftToAction(draft)).toBeNull()
    const next = advanceDraft(draft, { slot: 'target-city', targetCityId: 3 })
    expect(next.kind === 'collect' && next.awaiting).toBe('provisions')
    expect(draftToAction(next)).toBeNull()
    expect(draftToAction(advanceDraft(next, { slot: 'provisions', provisions: 200 }))).toEqual({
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
