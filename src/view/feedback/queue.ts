import type { Action, DispatchResult, FeedbackContext, OutcomeEvent, ReasonCode } from '../../core'

export interface FeedbackItem {
  readonly id: number
  readonly context?: FeedbackContext
  readonly payload:
    | { readonly kind: 'event'; readonly event: OutcomeEvent }
    | {
        readonly kind: 'failure'
        readonly action: Action['type']
        readonly reason: ReasonCode
        readonly command?: Action
      }
    | { readonly kind: 'issued'; readonly action: Action }
}

/** Client-only confirmation/queue; SDK events remain unmodified. */
export function feedbackItems(
  action: Action,
  result: DispatchResult,
  firstId: number
): readonly FeedbackItem[] {
  if (action.type === 'battle') return []
  action = structuredClone(action)
  const payloads: FeedbackItem['payload'][] = result.ok
    ? [
        { kind: 'issued', action },
        ...result.events.map((event) => ({ kind: 'event' as const, event })),
      ]
    : [{ kind: 'failure', action: action.type, command: action, reason: result.reason! }]
  return payloads.map((payload, index) => ({
    id: firstId + index,
    payload,
    ...(result.context && { context: result.context }),
  }))
}
