/// <reference types="node" />
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { SKILL_DEFS, RANGE_MASK, DEFAULT_SKILLS, LORD_SKILLS } from './military/battle-skill'

// Ignore object property insertion order, but preserve every array order and optional field.
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, ordered(v)])
    )
  return value
}
it('技能定义、倍率、范围顺序和默认技能保持重构前完整数据', () => {
  const data = ordered({ SKILL_DEFS, RANGE_MASK, DEFAULT_SKILLS, LORD_SKILLS })
  expect(createHash('sha256').update(JSON.stringify(data)).digest('hex')).toMatchSnapshot()
})
