import { describe, it, expect } from 'vitest'
import {
  COMMAND_GROUPS,
  startCommand,
  advanceDraft,
  draftToAction,
  isAwaitingTargetCity,
  validCompletedTargetCityIds,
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
      validCompletedTargetCityIds(draft, [1, 2, 3], (action) => ({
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
