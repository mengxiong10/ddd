import { describe, expect, it } from 'vitest'
import { nextNumberValue } from './number-stepper-value'

describe('nextNumberValue', () => {
  it('按 100 增减当前整数', () => {
    expect(nextNumberValue('200', 'increment', 0, 1000)).toBe('300')
    expect(nextNumberValue('200', 'decrement', 0, 1000)).toBe('100')
  })

  it('步进结果钳制在最小值和最大值内', () => {
    expect(nextNumberValue('200', 'increment', 0, 250)).toBe('250')
    expect(nextNumberValue('50', 'decrement', 1, 250)).toBe('1')
  })

  it('最大快捷操作精确使用非 100 倍数的上限', () => {
    expect(nextNumberValue('100', 'maximum', 0, 275)).toBe('275')
  })
})
