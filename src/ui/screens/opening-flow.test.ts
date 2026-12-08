import { describe, expect, it } from 'vitest'
import { SCENARIOS, lordsForScenario } from '../../store/selectors'
import { openingFlowReducer, type OpeningFlow } from './opening-flow'

const initial: OpeningFlow = { step: 'cover', scenarioId: null, lordId: null }
const pick = (state: OpeningFlow, index = 0) => {
  const period = SCENARIOS[index]!
  return openingFlowReducer(state, {
    type: 'scenario',
    scenarioId: period.id,
    firstLordId: lordsForScenario(period.id)[0]!.id,
  })
}

describe('开局选择流程', () => {
  it('首次不预选，第一点只高亮，再点同一时期才前进', () => {
    const opened = openingFlowReducer(initial, { type: 'open' })
    expect(opened).toEqual({ step: 'scenario', scenarioId: null, lordId: null })
    const selected = pick(opened)
    expect(selected.step).toBe('scenario')
    expect(selected.scenarioId).toBe(SCENARIOS[0]!.id)
    expect(pick(selected).step).toBe('lord')
  })

  it('返回时期和首页后保留同一时期的君主选择', () => {
    const opened = openingFlowReducer(initial, { type: 'open' })
    const selected = pick(pick(opened))
    const lordId = lordsForScenario(selected.scenarioId!)[1]!.id
    const chosen = openingFlowReducer(selected, { type: 'lord', lordId })
    const back = openingFlowReducer(chosen, { type: 'back' })
    expect(back.step).toBe('scenario')
    expect(pick(back)).toEqual(chosen)
    const cover = openingFlowReducer(back, { type: 'back' })
    expect(cover.step).toBe('cover')
    expect(pick(openingFlowReducer(cover, { type: 'open' }))).toEqual(chosen)
  })

  it('切换时期时只高亮新时期，君主重置为其首位合法候选', () => {
    const opened = openingFlowReducer(initial, { type: 'open' })
    const selected = pick(pick(opened))
    const chosen = openingFlowReducer(selected, {
      type: 'lord',
      lordId: lordsForScenario(selected.scenarioId!)[1]!.id,
    })
    const switched = pick(openingFlowReducer(chosen, { type: 'back' }), 1)
    expect(switched).toEqual({
      step: 'scenario',
      scenarioId: SCENARIOS[1]!.id,
      lordId: lordsForScenario(SCENARIOS[1]!.id)[0]!.id,
    })
    expect(pick(switched, 1).step).toBe('lord')
  })
})
