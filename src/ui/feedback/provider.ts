import {
  createElement,
  createContext,
  useContext,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react'
import type { Action, DispatchResult, Game } from '../../core'
import { STATUS_LABEL } from '../labels'
import { appendReports } from '../../saves'
import { situationReports } from './situation'
import { battleLines } from '../battle/battle-presentation'
import { feedbackMessages, orderResult, type FeedbackMessage } from './messages'
import { feedbackItems, type FeedbackItem } from './queue'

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
type Prepared = FeedbackItem & { messages: readonly FeedbackMessage[] }
interface Queue {
  readonly items: readonly Prepared[]
  readonly nextId: number
}
type Update =
  | { kind: 'append'; items: readonly Prepared[] }
  | { kind: 'dismiss'; id: number }
  | { kind: 'clear' }
function reducer(state: Queue, update: Update): Queue {
  if (update.kind === 'clear') return { ...state, items: [] }
  if (update.kind === 'dismiss')
    return { ...state, items: state.items.filter((item) => item.id !== update.id) }
  const items = update.items.map((item, i) => ({ ...item, id: state.nextId + i }))
  return items.length
    ? { items: [...state.items, ...items], nextId: state.nextId + items.length }
    : state
}
const FeedbackContext = createContext<{
  feedback: readonly Prepared[]
  dispatch(action: Action): DispatchResult
  dismiss(id: number): void
  clearFeedback(): void
} | null>(null)

export function FeedbackProvider({ game, children }: { game: Game | null; children: ReactNode }) {
  const [queue, send] = useReducer(reducer, { items: [], nextId: 1 })
  const commands = useMemo(
    () => ({
      dispatch(action: Action) {
        if (!game) throw new Error('game has not started')
        const before = game.getSnapshot()
        const report = action.type === 'resumeMonth' ? battleLines(game) : null
        const result = game.dispatch(action)
        if (action.type === 'battle') return result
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
          if (report && (event.kind === 'campaign-captives' || event.kind === 'campaign-death'))
            continue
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
        send({ kind: 'append', items: items.filter((i) => i.messages.length > 0) })
        return result
      },
      dismiss: (id: number) => send({ kind: 'dismiss', id }),
      clearFeedback: () => send({ kind: 'clear' }),
    }),
    [game]
  )
  return createElement(
    FeedbackContext.Provider,
    { value: { feedback: queue.items, ...commands } },
    children
  )
}
export function useFeedback() {
  const value = useContext(FeedbackContext)
  if (!value) throw new Error('feedback provider is missing')
  return value
}
