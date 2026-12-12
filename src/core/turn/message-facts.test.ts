import { describe, it, expect } from 'vitest'
import { createInitialState } from '../world/fixture'
import { executeDiplomacy } from '../economy/diplomacy'
import { runNonCampaignPending } from './pending'
import { executeSearch } from '../economy/search'
import { runDisasters } from '../world/disaster'
import { governorOf } from '../world/queries'
import { DEFAULT_CONFIG } from '../shared/config'

describe('月末消息保留结算时事实', () => {
  it('离间事件携带本次结算后的忠诚，不依赖整个月结算后的目标', () => {
    const state = createInitialState(1)
    const result = executeDiplomacy(state, 1, 7, 'alienate')
    const event = result.events.find((e) => e.kind === 'diplomacy-result')
    expect(event).toMatchObject({ targetLoyalty: result.state.officers[7]!.loyalty })
  })
  it('月末命令的报告归属取执行时势力，而非整个月末最终归属', () => {
    const state = createInitialState(1)
    const result = runNonCampaignPending(
      { ...state, pendingCommands: [{ type: 'plunder', officerId: 1 }] },
      DEFAULT_CONFIG
    )
    expect(result.events.find((e) => e.kind === 'plunder-done')).toMatchObject({ actorLordId: 1 })
  })
  it('搜寻未招募区分仅听闻与见面拒绝，且不影响招募结果', () => {
    let encounters = 0
    for (let seed = 1; seed < 1000 && encounters < 2; seed++) {
      const initial = createInitialState(seed)
      const wanderer = initial.officers[11]!
      const state = {
        ...initial,
        officers: {
          ...initial.officers,
          2: { ...initial.officers[2]!, intelligence: 30 },
          11: {
            ...wanderer,
            cityId: 1,
            appearanceConditions: { ...wanderer.appearanceConditions, recruiterId: null },
          },
          12: { ...initial.officers[12]!, cityId: null },
        },
      }
      const refused = executeSearch(state, 2).events.find(
        (e) => e.kind === 'search-found-not-recruited'
      )
      if (!refused) continue
      expect(refused).toMatchObject({ encounter: 'refused' })
      const heard = executeSearch(
        {
          ...state,
          officers: {
            ...state.officers,
            11: {
              ...state.officers[11]!,
              appearanceConditions: { ...wanderer.appearanceConditions, recruiterId: 3 },
            },
          },
        },
        2
      ).events.find((e) => e.kind === 'search-found-not-recruited')
      expect(heard).toMatchObject({ encounter: 'heard' })
      encounters++
    }
    expect(encounters).toBe(2)
  })
  it('灾害携带受灾当时的太守与势力，无太守时明确为 null', () => {
    let found = false
    for (let seed = 1; seed < 100 && !found; seed++) {
      const state = createInitialState(seed)
      const event = runDisasters(state).events.find((e) => e.kind === 'city-disaster')
      if (!event || event.kind !== 'city-disaster') continue
      expect(event).toMatchObject({
        reporterId: governorOf(state, event.cityId)?.id ?? null,
        cityLordId: state.cities[event.cityId]!.lordId,
      })
      const empty = { ...state, officers: {} }
      expect(runDisasters(empty).events.find((e) => e.kind === 'city-disaster')).toMatchObject({
        reporterId: null,
      })
      found = true
    }
    expect(found).toBe(true)
  })
})
