import {
  createElement,
  createContext,
  useContext,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react'
import type { Action, DispatchResult, Game } from '../../core'
import { feedbackItems, type FeedbackItem } from './queue'

interface Queue {
  readonly items: readonly FeedbackItem[]
  readonly nextId: number
}
type Update =
  | { kind: 'append'; action: Action; result: DispatchResult }
  | { kind: 'dismiss'; id: number }
  | { kind: 'clear' }
function reducer(state: Queue, update: Update): Queue {
  if (update.kind === 'clear') return { ...state, items: [] }
  if (update.kind === 'dismiss')
    return { ...state, items: state.items.filter((item) => item.id !== update.id) }
  const items = feedbackItems(update.action, update.result, state.nextId)
  return items.length
    ? { items: [...state.items, ...items], nextId: state.nextId + items.length }
    : state
}
const FeedbackContext = createContext<{
  feedback: readonly FeedbackItem[]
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
        const result = game.dispatch(action)
        if (action.type !== 'battle') send({ kind: 'append', action, result })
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
