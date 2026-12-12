import type { InputHTMLAttributes } from 'react'
import { Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { Input } from './input'
import { nextNumberValue, type NumberStepAction } from './number-stepper-value'

export function NumberStepper({
  value,
  onValueChange,
  min,
  max,
  step = 100,
  className,
  inputClassName,
  ...props
}: Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'className' | 'max' | 'min' | 'onChange' | 'step' | 'type' | 'value'
> & {
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly min: number
  readonly max: number
  readonly step?: number
  readonly className?: string
  readonly inputClassName?: string
}) {
  const parsed = Number(value)
  const current = Number.isFinite(parsed) ? Math.floor(parsed) : min
  const hasRange = max >= min

  const apply = (action: NumberStepAction) =>
    onValueChange(nextNumberValue(value, action, min, max, step))

  return (
    <div className={cn('number-stepper flex items-center gap-2', className)}>
      <div className="number-stepper-field relative">
        <Input
          {...props}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          className={cn(
            'w-32 pr-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
            inputClassName
          )}
        />
        <div className="number-stepper-controls absolute inset-y-px right-px flex w-8 flex-col overflow-hidden rounded-r-[calc(var(--radius-md)-1px)] border-l bg-card">
          <button
            type="button"
            aria-label={`增加 ${step}`}
            className="flex min-h-0 flex-1 items-center justify-center border-b hover:bg-secondary disabled:pointer-events-none disabled:opacity-40"
            disabled={!hasRange || current >= max}
            onClick={() => apply('increment')}
          >
            <Plus className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={`减少 ${step}`}
            className="flex min-h-0 flex-1 items-center justify-center hover:bg-secondary disabled:pointer-events-none disabled:opacity-40"
            disabled={!hasRange || current <= min}
            onClick={() => apply('decrement')}
          >
            <Minus className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        className="px-3"
        disabled={!hasRange || current === max}
        onClick={() => apply('maximum')}
      >
        最大
      </Button>
    </div>
  )
}
