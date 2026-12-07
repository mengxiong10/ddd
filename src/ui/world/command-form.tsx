import { useState, type ReactNode } from 'react'
import {
  ChevronDown,
  Coins,
  Wheat,
  Swords,
  Store,
  Heart,
  ShieldCheck,
  Crown,
  UserRound,
} from 'lucide-react'
import { useCurrentGame, useGameStore } from '../../store/game-store'
import {
  officersInCity,
  captivesInCity,
  itemsInCity,
  itemsOfOfficer,
  effectiveOfficer,
  governorOf,
  recruitMaxTroops,
  allocateMaxTroops,
  buyMaxFood,
  type Action,
  type City,
  type CityId,
  type GameState,
} from '../../store/selectors'
import { advanceDraft, draftToAction, type CommandDraft } from './command-draft'
import { STATUS_LABEL } from '../labels'
import { reasonText } from '../feedback/messages'
import { OfficerTable } from './officer-table'
import { Button } from '../components/ui/button'
import { NumberStepper } from '../components/ui/number-stepper'
import { Badge } from '../components/ui/badge'
import { StatRow } from '../components/primitives'
/** 城务单卡：顶部金/粮/兵大字强调 + 下方农/商/民忠/防灾/人口紧凑区。 */
function CityStats({
  city,
  governorName,
  title = '城务',
  expanded = true,
  onExpandedChange,
}: {
  readonly city: City
  readonly governorName: string
  readonly title?: string
  readonly expanded?: boolean
  readonly onExpandedChange?: (expanded: boolean) => void
}) {
  const ratio = (n: number, d: number) => (d > 0 ? n / d : 0)
  return (
    <section className="rounded-md border bg-card shadow-[var(--shadow-card)]">
      {onExpandedChange ? (
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 border-b px-2.5 py-1.5 text-left"
          aria-expanded={expanded}
          onClick={() => onExpandedChange(!expanded)}
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-soft">
            <span className="h-3 w-1 rounded-full bg-vermilion" aria-hidden />
            {title}
          </span>
          <span className="flex items-center gap-1.5">
            <Badge variant={city.status === 'normal' ? 'secondary' : 'destructive'}>
              {STATUS_LABEL[city.status]}
            </Badge>
            <ChevronDown
              className={`size-4 text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      ) : (
        <div className="flex items-center justify-between gap-2 border-b px-2.5 py-1.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-soft">
            <span className="h-3 w-1 rounded-full bg-vermilion" aria-hidden />
            {title}
          </h3>
          <Badge variant={city.status === 'normal' ? 'secondary' : 'destructive'}>
            {STATUS_LABEL[city.status]}
          </Badge>
        </div>
      )}
      <div className="flex flex-col gap-2 p-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          <BigStat icon={<Coins />} label="金钱" value={city.gold} />
          <BigStat icon={<Wheat />} label="粮食" value={city.food} />
          <BigStat icon={<Swords />} label="后备兵" value={city.reserveTroops} />
        </div>
        {expanded && (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t pt-2">
              <StatRow
                icon={<Wheat />}
                label="农业"
                value={`${city.agriculture}/${city.agricultureCap}`}
                ratio={ratio(city.agriculture, city.agricultureCap)}
              />
              <StatRow
                icon={<Store />}
                label="商业"
                value={`${city.commerce}/${city.commerceCap}`}
                ratio={ratio(city.commerce, city.commerceCap)}
                barClassName="bg-gold"
              />
              <StatRow
                icon={<Heart />}
                label="民忠"
                value={city.loyalty}
                ratio={ratio(city.loyalty, 100)}
                barClassName="bg-vermilion"
              />
              <StatRow
                icon={<ShieldCheck />}
                label="防灾"
                value={city.disasterPrevention}
                ratio={ratio(city.disasterPrevention, 100)}
              />
            </div>
            <div className="flex items-center justify-between gap-4 border-t pt-2 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground [&_svg]:size-3.5">
                <Crown />
                太守
                <span className="font-medium text-foreground">{governorName}</span>
              </span>
              <span className="flex items-center gap-1.5 text-muted-foreground [&_svg]:size-3.5">
                <UserRound />
                人口
                <span className="font-medium tabular-nums text-foreground">
                  {city.population.toLocaleString()}
                </span>
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

/** 重点指标大字块（金/粮/兵）。 */
function BigStat({
  icon,
  label,
  value,
}: {
  readonly icon: ReactNode
  readonly label: string
  readonly value: number
}) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-md bg-secondary/40 py-1">
      <span className="flex items-center gap-1 text-[11px] text-muted-foreground [&_svg]:size-3">
        {icon}
        {label}
      </span>
      <span className="font-display text-lg font-bold leading-none tabular-nums">
        {value.toLocaleString()}
      </span>
    </div>
  )
}

/** 卷宗内的参数收集正文：按 awaiting 渲染对应选择/输入；终结离散选择即派发 + 命令粘住复用。 */
export function CommandForm({
  cityId,
  draft,
  onDraft,
  onFire,
}: {
  readonly cityId: CityId
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly onDraft: (d: CommandDraft) => void
  readonly onFire: (action: Action) => void
}) {
  const game = useCurrentGame()
  const city = game.cities[cityId]!

  const fire = onFire

  const amountMax =
    draft.command === 'recruit'
      ? recruitMaxTroops(city)
      : draft.officerId !== undefined
        ? allocateMaxTroops(effectiveOfficer(game, draft.officerId), city)
        : 0
  const amountMin = draft.command === 'recruit' ? 1 : 0

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        {draft.awaiting === 'executor' && (
          <ExecutorList game={game} cityId={cityId} draft={draft} onDraft={onDraft} fire={fire} />
        )}
        {draft.awaiting === 'item' && (
          <ItemList game={game} cityId={cityId} draft={draft} fire={fire} />
        )}
        {draft.awaiting === 'captive' && (
          <CaptiveList game={game} cityId={cityId} draft={draft} fire={fire} />
        )}
        {draft.awaiting === 'target-officer' && (
          <TargetOfficerList game={game} draft={draft} fire={fire} />
        )}
        {draft.awaiting === 'campaign-members' && (
          <CampaignMembers game={game} cityId={cityId} draft={draft} onDraft={onDraft} />
        )}
        {draft.awaiting === 'target-city' && (
          <p className="text-sm text-muted-foreground">请在地图上点选目标城（高亮闪烁处）。</p>
        )}
        {draft.awaiting === 'amount' &&
          (draft.command === 'transport' ? (
            <TransportInputs
              draft={draft}
              fire={fire}
              foodMax={city.food}
              goldMax={city.gold}
              troopsMax={city.reserveTroops}
            />
          ) : (
            <AmountInput draft={draft} fire={fire} max={amountMax} min={amountMin} />
          ))}
        {draft.awaiting === 'trade-args' && (
          <TradeInputs
            draft={draft}
            fire={fire}
            buyMax={buyMaxFood(city.gold)}
            sellMax={city.food}
          />
        )}
        {draft.awaiting === 'provisions' && (
          <ProvisionsInput draft={draft} fire={fire} max={city.food} />
        )}
      </div>
    </>
  )
}

/** 可用武将列表（onlyAvailable，已天然排除占用/俘虏/非己方）。 */
function ExecutorList({
  game,
  cityId,
  draft,
  onDraft,
  fire,
}: {
  readonly game: GameState
  readonly cityId: CityId
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly onDraft: (d: CommandDraft) => void
  readonly fire: (a: Action) => void
}) {
  const canDispatch = useGameStore((s) => s.canDispatch)
  const officers = officersInCity(game, cityId).filter(
    (officer) => officer.lordId === game.playerLordId
  )
  return (
    <OfficerTable
      mode="single"
      game={game}
      officers={officers}
      emptyText="城中无可用武将。"
      checkFor={(id) => {
        const probe = draftToAction(advanceDraft(draft, { slot: 'executor', officerId: id }))
        return probe ? canDispatch(probe) : { ok: true as const }
      }}
      onSelect={(id) => {
        const d = advanceDraft(draft, { slot: 'executor', officerId: id })
        const action = draftToAction(d)
        if (action) fire(action)
        else onDraft(d)
      }}
    />
  )
}

/** 俘虏选择（招降/处斩）。 */
function CaptiveList({
  game,
  cityId,
  draft,
  fire,
}: {
  readonly game: GameState
  readonly cityId: CityId
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
}) {
  const canDispatch = useGameStore((s) => s.canDispatch)
  const captives = captivesInCity(game, cityId)
  return (
    <OfficerTable
      mode="single"
      game={game}
      officers={captives}
      checkFor={(id) => {
        const action = draftToAction(advanceDraft(draft, { slot: 'captive', captiveId: id }))
        return action ? canDispatch(action) : { ok: false }
      }}
      emptyText="城中无俘虏。"
      onSelect={(id) => {
        const action = draftToAction(advanceDraft(draft, { slot: 'captive', captiveId: id }))
        if (action) fire(action)
      }}
    />
  )
}

/** 敌方目标武将选择（招揽/离间/策反/劝降）。合法性走 canDispatch 兜底。 */
function TargetOfficerList({
  game,
  draft,
  fire,
}: {
  readonly game: GameState
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
}) {
  const canDispatch = useGameStore((s) => s.canDispatch)
  const enemies = Object.values(game.officers).filter(
    (o) => o.lordId !== null && o.lordId !== game.playerLordId && o.cityId !== null
  )
  return (
    <OfficerTable
      mode="single"
      game={game}
      officers={enemies}
      emptyText="无敌方武将。"
      checkFor={(id) => {
        const action = draftToAction(
          advanceDraft(draft, { slot: 'target-officer', targetOfficerId: id })
        )
        return action ? canDispatch(action) : { ok: false as const }
      }}
      onSelect={(id) => {
        const action = draftToAction(
          advanceDraft(draft, { slot: 'target-officer', targetOfficerId: id })
        )
        if (action) fire(action)
      }}
    />
  )
}

/** 出征名单多选（同城可用武将）。 */
function CampaignMembers({
  game,
  cityId,
  draft,
  onDraft,
}: {
  readonly game: GameState
  readonly cityId: CityId
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly onDraft: (d: CommandDraft) => void
}) {
  const [picked, setPicked] = useState<readonly number[]>(draft.officerIds ?? [])
  const officers = officersInCity(game, cityId, { onlyAvailable: true })
  const toggle = (id: number) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <OfficerTable
          mode="multi"
          game={game}
          officers={officers}
          emptyText="城中无可用武将。"
          selectedIds={picked}
          onToggle={toggle}
        />
      </div>
      <Button
        size="sm"
        disabled={picked.length === 0}
        onClick={() =>
          onDraft(advanceDraft(draft, { slot: 'campaign-members', officerIds: picked }))
        }
      >
        确定名单（{picked.length}）
      </Button>
    </div>
  )
}

/** 道具选择：赏赐=城中已发现道具；没收=执行人持有道具。 */
function ItemList({
  game,
  cityId,
  draft,
  fire,
}: {
  readonly game: GameState
  readonly cityId: CityId
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
}) {
  const canDispatch = useGameStore((s) => s.canDispatch)
  const items =
    draft.command === 'confiscate' && draft.officerId !== undefined
      ? itemsOfOfficer(game, draft.officerId)
      : itemsInCity(game, cityId).filter((i) => i.discovered)
  if (items.length === 0) return <p className="text-sm text-muted-foreground">无可选道具。</p>
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => {
        const action = draftToAction(advanceDraft(draft, { slot: 'item', itemId: i.id }))
        const check = action ? canDispatch(action) : { ok: false as const }
        return (
          <Button
            key={i.id}
            size="sm"
            variant="outline"
            disabled={!check.ok}
            title={!check.ok && check.reason ? reasonText(check.reason) : ''}
            onClick={() => action && fire(action)}
          >
            {i.name}
          </Button>
        )
      })}
    </div>
  )
}

/** 单数值终结槽（征兵/分配）：带可用上限、默认填满、超界钳制/禁用。 */
function AmountInput({
  draft,
  fire,
  max,
  min,
}: {
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
  readonly max: number
  readonly min: number
}) {
  const [n, setN] = useState(String(max))
  const clamped = Math.max(min, Math.min(max, Math.floor(Number(n) || 0)))
  const action = draftToAction(advanceDraft(draft, { slot: 'amount', amount: clamped }))
  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs text-muted-foreground">
        可用上限 <span className="font-medium text-foreground tabular-nums">{max}</span>
      </div>
      <div className="flex items-center gap-2">
        <NumberStepper aria-label="数量" min={min} max={max} value={n} onValueChange={setN} />
        <SubmitAction action={action} fire={fire}>
          执行（{clamped}）
        </SubmitAction>
      </div>
    </div>
  )
}

/** 交易（买/卖 + 数量）：上限随买卖切换重算，默认填满。 */
function TradeInputs({
  draft,
  fire,
  buyMax,
  sellMax,
}: {
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
  readonly buyMax: number
  readonly sellMax: number
}) {
  const [mode, setMode] = useState<'buy' | 'sell'>('buy')
  const [n, setN] = useState('0')
  const max = mode === 'buy' ? buyMax : sellMax
  const clamped = Math.max(0, Math.min(max, Math.floor(Number(n) || 0)))
  const pick = (m: 'buy' | 'sell') => setMode(m)
  const action = draftToAction(advanceDraft(draft, { slot: 'trade-args', mode, amount: clamped }))
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1">
        <Button
          size="sm"
          variant={mode === 'buy' ? 'default' : 'outline'}
          onClick={() => pick('buy')}
        >
          买入
        </Button>
        <Button
          size="sm"
          variant={mode === 'sell' ? 'default' : 'outline'}
          onClick={() => pick('sell')}
        >
          卖出
        </Button>
      </div>
      <div className="text-xs text-muted-foreground">
        可{mode === 'buy' ? '买' : '卖'}上限{' '}
        <span className="font-medium text-foreground tabular-nums">{max}</span>
      </div>
      <div className="flex items-center gap-2">
        <NumberStepper
          aria-label="交易数量"
          min={0}
          max={max}
          value={n}
          onValueChange={setN}
          inputClassName="w-28"
        />
        <SubmitAction action={action} fire={fire}>
          执行（{clamped}）
        </SubmitAction>
      </div>
    </div>
  )
}

/** 出征随军粮草：上限 = 本城城粮，默认填满。 */
function ProvisionsInput({
  draft,
  fire,
  max,
}: {
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
  readonly max: number
}) {
  const [n, setN] = useState(String(max))
  const clamped = Math.max(1, Math.min(max, Math.floor(Number(n) || 0)))
  const action = draftToAction(advanceDraft(draft, { slot: 'provisions', provisions: clamped }))
  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs text-muted-foreground">
        随军粮草上限 <span className="font-medium text-foreground tabular-nums">{max}</span>
      </div>
      <div className="flex items-center gap-2">
        <NumberStepper aria-label="随军粮草" min={1} max={max} value={n} onValueChange={setN} />
        <SubmitAction action={action} fire={fire}>
          出征（{clamped}）
        </SubmitAction>
      </div>
    </div>
  )
}

/** 输送三数（粮/金/兵）：各栏带上限、默认填满；面板直接组装 transport action。 */
function TransportInputs({
  draft,
  fire,
  foodMax,
  goldMax,
  troopsMax,
}: {
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
  readonly foodMax: number
  readonly goldMax: number
  readonly troopsMax: number
}) {
  const [food, setFood] = useState('0')
  const [gold, setGold] = useState('0')
  const [troops, setTroops] = useState('0')
  const clamp = (v: string, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)))
  const action: Action | null =
    draft.officerId === undefined || draft.targetCityId === undefined
      ? null
      : {
          type: 'transport',
          officerId: draft.officerId,
          targetCityId: draft.targetCityId,
          food: clamp(food, foodMax),
          gold: clamp(gold, goldMax),
          troops: clamp(troops, troopsMax),
        }
  return (
    <div className="flex flex-col gap-2">
      <NumberRow label="粮" value={food} max={foodMax} onChange={setFood} />
      <NumberRow label="金" value={gold} max={goldMax} onChange={setGold} />
      <NumberRow label="兵" value={troops} max={troopsMax} onChange={setTroops} />
      <SubmitAction action={action} fire={fire}>
        输送
      </SubmitAction>
    </div>
  )
}

function NumberRow({
  label,
  value,
  max,
  onChange,
}: {
  readonly label: string
  readonly value: string
  readonly max: number
  readonly onChange: (v: string) => void
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-4">{label}</span>
      <NumberStepper
        aria-label={`${label}输送数量`}
        min={0}
        max={max}
        value={value}
        onValueChange={onChange}
        inputClassName="w-28"
      />
      <span className="text-xs text-muted-foreground">/ {max}</span>
    </div>
  )
}

export function CityDetails({ cityId }: { readonly cityId: CityId }) {
  const game = useCurrentGame()
  const city = game.cities[cityId]
  if (!city) return null
  const officers = officersInCity(game, cityId).sort((a, b) => a.id - b.id)
  const captives = captivesInCity(game, cityId).sort((a, b) => a.id - b.id)
  const items = itemsInCity(game, cityId).filter((item) => item.discovered)
  return (
    <>
      <CityStats city={city} governorName={governorOf(game, cityId)?.name ?? '无'} />
      <h3>驻城武将</h3>
      <OfficerTable mode="single" game={game} officers={officers} onSelect={() => undefined} />
      <h3>俘虏</h3>
      <OfficerTable mode="single" game={game} officers={captives} onSelect={() => undefined} />
      <h3>城中道具</h3>
      {items.length ? (
        items.map((item) => (
          <p key={item.id}>
            {item.name} · 武力 +{item.forceBonus} · 智力 +{item.intelBonus}
          </p>
        ))
      ) : (
        <p>无已发现道具。</p>
      )}
    </>
  )
}

/** 数值终结槽统一读取真实命令校验，失败提示与派发使用同一来源。 */
function SubmitAction({
  action,
  fire,
  children,
}: {
  readonly action: Action | null
  readonly fire: (action: Action) => void
  readonly children: ReactNode
}) {
  const canDispatch = useGameStore((s) => s.canDispatch)
  const check = action ? canDispatch(action) : { ok: false }
  return (
    <div>
      <Button
        size="sm"
        disabled={!check.ok}
        title={check.reason ? reasonText(check.reason) : undefined}
        onClick={() => action && fire(action)}
      >
        {children}
      </Button>
      {check.reason && <p className="shanhe-error">{reasonText(check.reason)}</p>}
    </div>
  )
}
