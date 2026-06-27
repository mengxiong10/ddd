export type NumberStepAction = 'increment' | 'decrement' | 'maximum'

export function nextNumberValue(
  value: string,
  action: NumberStepAction,
  min: number,
  max: number,
  step = 100
): string {
  if (max < min) return value
  if (action === 'maximum') return String(max)

  const parsed = Number(value)
  const current = Number.isFinite(parsed) ? Math.floor(parsed) : min
  const delta = action === 'increment' ? step : -step
  return String(Math.max(min, Math.min(max, current + delta)))
}
