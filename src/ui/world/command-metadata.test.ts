/// <reference types="node" />
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import {
  COMMAND_GROUPS,
  startCommand,
  advanceDraft,
  draftToAction,
  stepBack,
  type DraftInput,
} from './command-draft'
import { COMMAND_LABEL } from '../labels'

it('全部指令的菜单顺序、标签、参数步骤和回退保持原行为', () => {
  const inputs: Record<string, DraftInput> = {
    executor: { slot: 'executor', officerId: 2 },
    amount: { slot: 'amount', amount: 1 },
    'trade-args': { slot: 'trade-args', mode: 'sell', amount: 1 },
    item: { slot: 'item', itemId: 1 },
    captive: { slot: 'captive', captiveId: 8 },
    'target-officer': { slot: 'target-officer', targetOfficerId: 7 },
    'target-city': { slot: 'target-city', targetCityId: 3 },
    'campaign-members': { slot: 'campaign-members', officerIds: [4, 5] },
    provisions: { slot: 'provisions', provisions: 100 },
  }
  const rows = []
  for (const commands of Object.values(COMMAND_GROUPS))
    for (const command of commands) {
      let draft = startCommand(command)
      for (let i = 0; i < 5 && draft.kind === 'collect'; i++) {
        rows.push({ command, draft, back: stepBack(draft), action: draftToAction(draft) })
        const next = advanceDraft(draft, inputs[draft.awaiting]!)
        if (next.kind === 'collect' && next.awaiting === draft.awaiting) {
          rows.push({ command, draft: next, back: stepBack(next), action: draftToAction(next) })
          break
        }
        draft = next
      }
    }
  const baseline = { groups: COMMAND_GROUPS, labels: Object.entries(COMMAND_LABEL).sort(), rows }
  expect(createHash('sha256').update(JSON.stringify(baseline)).digest('hex')).toMatchSnapshot()
})
