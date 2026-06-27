import { describe, expect, it } from 'vitest'
import { shouldGateBattle } from './app-routing'

describe('battle screen routing', () => {
  it('keeps an entered battle mounted while battle feedback is pending', () => {
    expect(shouldGateBattle(true, false)).toBe(false)
  })

  it('keeps the world screen mounted until a new battle is entered', () => {
    expect(shouldGateBattle(true, true)).toBe(true)
  })
})
