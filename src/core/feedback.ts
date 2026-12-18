import type { GameState } from './game-state'

/** 反馈的身份快照，供历史消息读取；同次派发的队列项共享，不持久化。 */
export interface FeedbackContext {
  readonly playerLordId: GameState['playerLordId']
  readonly officers: Readonly<
    Record<number, { readonly name: string; readonly lordId: number | null }>
  >
  readonly cityNames: Readonly<Record<number, string>>
  readonly cityLords: Readonly<Record<number, number | null>>
  readonly itemNames: Readonly<Record<number, string>>
}

/** 只快照本批反馈引用的身份；before 优先，after 补充新实体。 */
export function feedbackContext(
  before: GameState,
  after: GameState,
  values: readonly object[]
): FeedbackContext {
  const officerIds = new Set<number>(),
    cityIds = new Set<number>(),
    itemIds = new Set<number>()
  for (const value of values) {
    if (!value) continue
    for (const [key, id] of Object.entries(value)) {
      if (key === 'officerIds') (id as readonly number[]).forEach((n) => officerIds.add(n))
      else if (typeof id === 'number') {
        if (key === 'cityId' || key === 'targetCityId') cityIds.add(id)
        else if (key === 'itemId') itemIds.add(id)
        else if (
          [
            'officerId',
            'targetId',
            'targetOfficerId',
            'captiveId',
            'attackerId',
            'defenderId',
            'fromLordId',
            'toLordId',
            'lordId',
            'oldLordId',
            'newLordId',
            'attackerLordId',
            'defenderLordId',
            'winnerLordId',
            'reporterId',
          ].includes(key)
        )
          officerIds.add(id)
      }
    }
  }
  const officers = [...officerIds].flatMap((id) => {
    const officer = before.officers[id] ?? after.officers[id]
    return officer ? [[id, { name: officer.name, lordId: officer.lordId }]] : []
  })
  const cities = [...cityIds].flatMap((id) => {
    const city = before.cities[id] ?? after.cities[id]
    return city ? [city] : []
  })
  return {
    playerLordId: before.playerLordId,
    officers: Object.fromEntries(officers),
    cityNames: Object.fromEntries(cities.map((city) => [city.id, city.name])),
    cityLords: Object.fromEntries(cities.map((city) => [city.id, city.lordId])),
    itemNames: Object.fromEntries(
      [...itemIds].flatMap((id) => {
        const item = before.items[id] ?? after.items[id]
        return item ? [[id, item.name]] : []
      })
    ),
  }
}
