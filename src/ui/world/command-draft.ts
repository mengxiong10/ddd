import type {
  Action,
  EconomyAction,
  GameState,
  CommandCheck,
  OfficerId,
  CityId,
  ItemId,
  TradeMode,
} from '../../store/selectors'

import { isBusy, isCaptive, isDiplomacyTarget } from '../../store/selectors'

/**
 * 命令优先草稿（本地纯状态机，零规则，`21-main-flow-ui`）：选中我方城 → 点一条命令 →
 * 按命令缺什么补什么逐步收集入参。合法性一律走 canDispatch，本模块只负责「形态收集」。
 */

export type CommandGroup = 'develop' | 'military' | 'personnel' | 'diplomacy'
export type DraftSlot =
  | 'executor'
  | 'amount'
  | 'trade-args'
  | 'item'
  | 'captive'
  | 'target-officer'
  | 'target-city'
  | 'campaign-members'
  | 'provisions'
type DraftField =
  | 'officerId'
  | 'targetCityId'
  | 'officerIds'
  | 'itemId'
  | 'captiveId'
  | 'targetOfficerId'
  | 'amount'
  | 'tradeMode'
  | 'provisions'
  | 'food'
  | 'gold'
  | 'troops'
type Definition = readonly [
  label: string,
  group: CommandGroup,
  steps: readonly DraftSlot[],
  options?: {
    fields?: Partial<Record<DraftSlot, readonly DraftField[]>>
    probe?: Partial<Record<'provisions' | 'food' | 'gold' | 'troops', number>>
  },
]

/** 每条命令只声明一次：文字、菜单顺序、参数步骤，以及真实需要的字段/探测参数差异。 */
export const COMMANDS = {
  reclaim: ['开垦', 'develop', ['executor']],
  commerce: ['招商', 'develop', ['executor']],
  patrol: ['出巡', 'develop', ['executor']],
  govern: ['治理', 'develop', ['executor']],
  trade: ['交易', 'develop', ['executor', 'trade-args']],
  search: ['搜寻', 'develop', ['executor']],
  banquet: ['宴请', 'develop', ['executor']],
  scout: ['侦察', 'military', ['executor', 'target-city']],
  recruit: ['征兵', 'military', ['executor', 'amount']],
  allocate: ['分配', 'military', ['executor', 'amount']],
  plunder: ['掠夺', 'military', ['executor']],
  move: ['移动', 'military', ['executor', 'target-city']],
  transport: [
    '输送',
    'military',
    ['executor', 'target-city', 'amount'],
    { fields: { amount: ['food', 'gold', 'troops'] }, probe: { food: 0, gold: 0, troops: 0 } },
  ],
  campaign: [
    '出征',
    'military',
    ['campaign-members', 'target-city', 'provisions'],
    { probe: { provisions: 1 } },
  ],
  reward: ['赏赐', 'personnel', ['executor', 'item']],
  confiscate: ['没收', 'personnel', ['executor', 'item']],
  suborn: ['招降', 'personnel', ['executor', 'captive']],
  behead: ['处斩', 'personnel', ['captive']],
  banish: ['流放', 'personnel', ['executor']],
  entice: ['招揽', 'diplomacy', ['executor', 'target-officer']],
  alienate: ['离间', 'diplomacy', ['executor', 'target-officer']],
  instigate: ['策反', 'diplomacy', ['executor', 'target-officer']],
  induce: ['劝降', 'diplomacy', ['executor', 'target-officer']],
} as const satisfies Record<EconomyAction['type'], Definition>
export type CommandKind = keyof typeof COMMANDS
const definition = (command: CommandKind): Definition => COMMANDS[command]
const entries = Object.entries(COMMANDS) as [CommandKind, Definition][]
export const COMMAND_LABEL = Object.fromEntries(
  entries.map(([type, [label]]) => [type, label])
) as Record<CommandKind, string>
export const COMMAND_GROUPS: Readonly<Record<CommandGroup, readonly CommandKind[]>> =
  entries.reduce<Record<CommandGroup, CommandKind[]>>(
    (groups, [type, [, group]]) => {
      groups[group].push(type)
      return groups
    },
    { develop: [], military: [], personnel: [], diplomacy: [] }
  )

/**
 * 草稿态：选中城后逐步收集某命令入参。判别式联合显式列举「正在收集什么」，不做通用 slot 引擎。
 * 已收集的参数随收集累积在同一对象上；地图点城在 awaiting==='target-city' 时回填 targetCityId。
 */
export type CommandDraft =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pick-command' }
  | {
      readonly kind: 'collect'
      readonly command: CommandKind
      readonly awaiting: DraftSlot
      readonly officerId?: OfficerId
      readonly targetCityId?: CityId
      readonly officerIds?: readonly OfficerId[]
      readonly itemId?: ItemId
      readonly captiveId?: OfficerId
      readonly targetOfficerId?: OfficerId
      readonly amount?: number
      readonly tradeMode?: TradeMode
      readonly provisions?: number
      readonly food?: number
      readonly gold?: number
      readonly troops?: number
    }

export type DraftInput =
  | { readonly slot: 'executor'; readonly officerId: OfficerId }
  | { readonly slot: 'amount'; readonly amount: number }
  | { readonly slot: 'trade-args'; readonly mode: TradeMode; readonly amount: number }
  | { readonly slot: 'item'; readonly itemId: ItemId }
  | { readonly slot: 'captive'; readonly captiveId: OfficerId }
  | { readonly slot: 'target-officer'; readonly targetOfficerId: OfficerId }
  | { readonly slot: 'target-city'; readonly targetCityId: CityId }
  | { readonly slot: 'campaign-members'; readonly officerIds: readonly OfficerId[] }
  | { readonly slot: 'provisions'; readonly provisions: number }

/** 起手：某命令进入收集态（awaiting = 其第一个槽）。 */
export function startCommand(command: CommandKind): CommandDraft {
  return { kind: 'collect', command, awaiting: definition(command)[2][0]! }
}

/** 推进：把一次输入并入草稿，awaiting 前移到下一槽（已是末槽则保持，靠 draftToAction 判集齐）。 */
export function advanceDraft(draft: CommandDraft, input: DraftInput): CommandDraft {
  if (draft.kind !== 'collect') return draft
  const seq = definition(draft.command)[2]
  if (input.slot !== draft.awaiting) return draft
  const idx = seq.indexOf(input.slot)
  const nextSlot = seq[idx + 1] ?? input.slot
  const base = { ...draft, awaiting: nextSlot }
  if (input.slot === 'trade-args') return { ...base, tradeMode: input.mode, amount: input.amount }
  const { slot: _slot, ...value } = input
  return { ...base, ...value }
}

const fieldsFor = (command: CommandKind, slot: DraftSlot): readonly DraftField[] =>
  definition(command)[3]?.fields?.[slot] ?? SLOT_FIELDS[slot]

/** 只复制配置声明的参数；缺参返回 null，交易 tradeMode 显式映射为 action.mode。 */
export function draftToAction(draft: CommandDraft): Action | null {
  if (draft.kind !== 'collect') return null
  const fields = definition(draft.command)[2].flatMap((slot) => fieldsFor(draft.command, slot))
  if (
    fields.some(
      (key) => draft[key] === undefined || (key === 'officerIds' && draft.officerIds!.length === 0)
    )
  )
    return null
  return {
    type: draft.command,
    ...Object.fromEntries(fields.map((key) => [key === 'tradeMode' ? 'mode' : key, draft[key]])),
  } as Action
}

/** 目标探测补入命令配置的最小参数；仅校验，不推进草稿或结算规则。 */
export function validTargetCityIds(
  draft: CommandDraft,
  cityIds: readonly CityId[],
  canDispatch: (action: Action) => CommandCheck
): CityId[] {
  if (draft.kind !== 'collect' || draft.awaiting !== 'target-city') return []
  return cityIds.filter((targetCityId) => {
    const action = draftToAction({ ...draft, ...definition(draft.command)[3]?.probe, targetCityId })
    return action !== null && canDispatch(action).ok
  })
}

/** 名册只按占用和俘虏过滤；资源、体力及其它执行条件留到下令时校验。 */
export function canSelectExecutor(
  game: GameState,
  command: CommandKind,
  officerId: OfficerId
): boolean {
  const officer = game.officers[officerId]
  if (!officer || officer.cityId === null || isCaptive(game, officerId)) return false
  return command === 'reward' || command === 'confiscate' || !isBusy(game, officerId)
}

/** 外交列表按目标身份分类，不用包含金钱、体力、势力规模的完整命令校验过滤。 */
export function isSelectableDiplomacyTarget(
  game: GameState,
  command: CommandKind,
  executorId: OfficerId,
  targetId: OfficerId
): boolean {
  const executor = game.officers[executorId]
  const target = game.officers[targetId]
  if (!executor || !target || target.cityId === null) return false
  return isDiplomacyTarget(game, command, executor.lordId, targetId)
}

/** 每个槽对应的数据字段。 */
const SLOT_FIELDS: Record<DraftSlot, readonly DraftField[]> = {
  executor: ['officerId'],
  'target-city': ['targetCityId'],
  'campaign-members': ['officerIds'],
  item: ['itemId'],
  captive: ['captiveId'],
  'target-officer': ['targetOfficerId'],
  amount: ['amount'],
  'trade-args': ['tradeMode', 'amount'],
  provisions: ['provisions'],
}

/** 上一步：保留退回槽的输入，仅清空下游，避免复用旧目标/数量误下令。 */
export function stepBack(draft: CommandDraft): CommandDraft {
  if (draft.kind !== 'collect') return draft
  const seq = definition(draft.command)[2]
  const idx = seq.indexOf(draft.awaiting)
  if (idx <= 0) return { kind: 'pick-command' }
  const prev = seq[idx - 1]!
  const next = { ...draft, awaiting: prev }
  for (const slot of seq.slice(idx)) {
    for (const k of new Set([...SLOT_FIELDS[slot], ...fieldsFor(draft.command, slot)]))
      delete next[k]
  }
  return next
}

/** 当前草稿是否处于「等地图点目标城」态（驱动地图高亮可选城）。 */
export function isAwaitingTargetCity(draft: CommandDraft): boolean {
  return draft.kind === 'collect' && draft.awaiting === 'target-city'
}
