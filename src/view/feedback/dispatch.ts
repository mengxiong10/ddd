import type { Action, Game } from '../../core'
import { STATUS_LABEL } from '../../ui/labels'
import { appendReports } from '../../saves'
import { situationReports } from '../../ui/feedback/situation'
import { battleLines } from '../../ui/battle/battle-presentation'
import { feedbackMessages, orderResult } from '../../ui/feedback/messages'
import { feedbackItems } from '../../ui/feedback/queue'

const important = new Set([
  'campaign-started',
  'campaign-result',
  'campaign-captives',
  'campaign-death',
  'search-recruited',
  'search-item',
  'transport-robbed',
  'suborn-result',
  'diplomacy-result',
  'lord-surrendered',
  'lord-instigated',
  'lord-stricken',
  'lord-succeeded',
  'lord-eliminated',
])
export function dispatchWithReports(game: Game, action: Action) {
  const before = game.getSnapshot()
  const report = action.type === 'resumeMonth' ? battleLines(game) : null
  const result = game.dispatch(action)

  const after = game.getSnapshot()
  const items = feedbackItems(action, result, 0).map((item) => {
    const messages = feedbackMessages(item, game)
    const detail = orderResult(item, before, after)
    if (!detail) return { ...item, messages }
    const original = messages[0]
    return {
      ...item,
      messages: [
        { speaker: null, duration: 2400, ...original, text: (original?.text ?? '') + detail },
      ],
    }
  })
  const date = (s: typeof before) => `${s.year}年${s.month}月`
  const records: string[] = []
  const newMonth = before.month !== after.month || before.year !== after.year
  if (report && result.ok)
    records.push(
      [
        `${date(before)} · ${report.title}`,
        report.summary,
        report.aftermath,
        report.details.join('，'),
      ].join('\n')
    )
  for (const { payload, messages } of items) {
    if (payload.kind !== 'event') continue
    const event = payload.event
    if (event.kind === 'city-disaster') {
      if (!newMonth && event.cityLordId === after.playerLordId) {
        records.push(
          `${date(after)} · ${after.cities[event.cityId]!.name}发生${STATUS_LABEL[event.status]}，须尽快治理。`
        )
      }
      continue
    }
    if (!important.has(event.kind)) continue
    if (report && (event.kind === 'campaign-captives' || event.kind === 'campaign-death')) continue
    const message = messages[0]
    if (!message) continue
    const label = message.speaker?.name ?? message.campaignCity
    records.push(date(before) + ' · ' + (label ? label + ' · ' : '') + message.text.trim())
  }
  if (result.ok) records.push(...situationReports(game, before, result.events))
  if (newMonth) {
    const cities = game.query.playerCities()
    const gold = cities.reduce((sum, c) => sum + c.gold, 0)
    const food = cities.reduce((sum, c) => sum + c.food, 0)
    const disasters = cities
      .filter((c) => c.status !== 'normal')
      .map((c) => c.name + STATUS_LABEL[c.status])
    records.push(
      [
        `${date(after)} · 月报`,
        `治下 ${cities.length} 城 · 金钱 ${gold} · 粮食 ${food}`,
        disasters.join('、'),
      ]
        .filter(Boolean)
        .join('\n')
    )
  }
  appendReports(game, records.reverse())
  return { result, messages: items.flatMap((i) => i.messages) }
}
