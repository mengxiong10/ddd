import type { CSSProperties, InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { Input } from './input'

export function NumberStepper({
  value,
  onValueChange,
  min,
  max,
  step = 1,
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
  const hasRange = max > min
  const sliderValue = Math.max(min, Math.min(Math.max(min, max), current))

  return (
    <div className={cn('number-stepper flex min-w-0 flex-1 items-center gap-3', className)}>
      <input
        type="range"
        aria-label={`${props['aria-label'] ?? '数量'}滑块`}
        min={min}
        max={Math.max(min, max)}
        step={step}
        value={sliderValue}
        style={
          {
            '--progress': hasRange ? `${((sliderValue - min) / (max - min)) * 100}%` : '0%',
          } as CSSProperties
        }
        disabled={props.disabled || !hasRange}
        onChange={(event) => onValueChange(event.target.value)}
        className="number-stepper-range h-11 min-w-0 flex-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
      />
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
          'w-24 shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
          inputClassName
        )}
      />
    </div>
  )
}
