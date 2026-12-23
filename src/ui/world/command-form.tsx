import { useState, type ReactNode } from 'react'
import { Coins, Wheat, Swords, Store, Heart, ShieldCheck, UserRound } from 'lucide-react'
import { useCurrentGame, useGameInstance } from '../game-context'
import { type Action, type City, type CityId, type GameState } from '../../core'
import { COMMAND_GROUPS, advanceDraft, draftToAction, type CommandDraft } from './command-draft'
import { STATUS_LABEL, itemEffectText } from '../labels'

import { reasonText } from '../feedback/messages'
import { OfficerTable } from './officer-table'
import { Button } from '../components/ui/button'
import { NumberStepper } from '../components/ui/number-stepper'
import { StatRow } from '../components/primitives/stat-row'

/** 城务直接排在卷宗纸面，避免卡片叠卡片。 */
function CityStats({ city }: { readonly city: City }) {
  const { query } = useGameInstance()
  const harvest = query.income('agriculture', city.agriculture)
  const tax = query.income('commerce', city.commerce)
  const ratio = (n: number, d: number) => (d > 0 ? n / d : 0)
  return (
    <section className="shanhe-city-stats" aria-label="城务概览">
      <div className="shanhe-city-treasury">
        <BigStat icon={<Coins />} label="金钱" value={city.gold} />
        <BigStat icon={<Wheat />} label="粮食" value={city.food} />
        <BigStat icon={<Swords />} label="后备兵" value={city.reserveTroops} />
      </div>
      <p className="text-center text-xs text-muted-foreground">
        预计 {tax.month}月收税 {tax.amount} · {harvest.month}月收粮 {harvest.amount}
      </p>
      <div className="shanhe-city-development">
        <StatRow
          icon={<Wheat />}
          label="农业"
          value={`${city.agriculture.toLocaleString()} / ${city.agricultureCap.toLocaleString()}`}
          ratio={ratio(city.agriculture, city.agricultureCap)}
        />
        <StatRow
          icon={<Store />}
          label="商业"
          value={`${city.commerce.toLocaleString()} / ${city.commerceCap.toLocaleString()}`}
          ratio={ratio(city.commerce, city.commerceCap)}
          barClassName="bg-gold"
        />
        <StatRow
          icon={<Heart />}
          label="民忠"
          value={`${city.loyalty} / 100`}
          ratio={ratio(city.loyalty, 100)}
          barClassName="bg-vermilion"
        />
        <StatRow
          icon={<ShieldCheck />}
          label="防灾"
          value={`${city.disasterPrevention} / 100`}
          ratio={ratio(city.disasterPrevention, 100)}
        />
      </div>
      <p className="shanhe-city-population">
        <UserRound size={15} /> 人口 <strong>{city.population.toLocaleString()}</strong>
      </p>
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
    <div className="shanhe-big-stat">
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
  const { query, getConfig } = useGameInstance()
  const city = game.cities[cityId]!
  const costs = getConfig().costs
  const fire = onFire
  const plan = draft.officerIds ? query.campaignPlan(cityId, draft.officerIds) : null
  const cmd = draft.command
  const hint = () => {
    if (!COMMAND_GROUPS.develop.includes(cmd)) return null
    const [gold, stamina] = costs[cmd as keyof typeof costs] ?? [0, 0]
    const prices = query.tradePrices()
    const effects: Partial<Record<typeof cmd, string>> = {
      search: '智力影响寻访人才、宝物和钱粮的收获，月末回报',
      govern: `${STATUS_LABEL[city.status]} · 防灾 ${city.disasterPrevention}/100 · 平息灾害，提高防灾`,
      patrol: `民忠 ${city.loyalty}/100 · 提高民忠与人口`,
      trade: `存粮 ${city.food} · 买 ${prices.buy} 金/粮 · 卖 ${prices.sell} 金/粮`,
      banquet: '恢复体力，非君主还可增加忠诚',
      move: '月末移驻己方城池',
      transport: '月末运抵己方城池，途中有被劫风险',
    }
    if (cmd === 'reclaim' || cmd === 'commerce') {
      const ag = cmd === 'reclaim'
      const attr = ag ? 'agriculture' : 'commerce'
      const { month, amount } = query.income(attr, city[attr])
      effects[cmd] =
        `${ag ? '农业' : '商业'} ${city[attr]}/${ag ? city.agricultureCap : city.commerceCap} · 智力影响增量 · ${month}月预计${ag ? '收粮' : '收税'} ${amount}`
    }
    return (
      <footer className="order-advice">
        <b>
          金钱 {city.gold}
          {gold > 0 && ` · 耗金 ${gold}`}
          {stamina > 0 && ` · 耗体力 ${stamina}`}
        </b>
        <span>{effects[cmd]}</span>
      </footer>
    )
  }

  const amountMax =
    draft.command === 'recruit'
      ? query.recruitMaxTroops(cityId)
      : draft.officerId !== undefined
        ? query.allocateMaxTroops(draft.officerId)
        : 0
  const amountMin = draft.command === 'recruit' ? 1 : 0
  const showOfficerContext = draft.awaiting !== 'executor' && draft.awaiting !== 'campaign-members'

  return (
    <>
      {((showOfficerContext && (draft.officerIds || draft.officerId !== undefined)) ||
        draft.targetCityId !== undefined) && (
        <div className="shanhe-command-context">
          <span>
            {showOfficerContext && draft.officerIds
              ? `主将 ${game.officers[draft.officerIds[0]!]!.name} · ${draft.officerIds.length} 将 · ${plan?.troops} 兵`
              : showOfficerContext && draft.officerId !== undefined
                ? `执行武将：${game.officers[draft.officerId]?.name ?? '—'}`
                : ''}
          </span>
          {draft.targetCityId !== undefined && (
            <strong>目标：{game.cities[draft.targetCityId]?.name ?? '—'}</strong>
          )}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        {draft.awaiting === 'executor' && (
          <ExecutorList game={game} cityId={cityId} draft={draft} onDraft={onDraft} fire={fire} />
        )}
        {draft.awaiting === 'item' && <ItemList cityId={cityId} draft={draft} fire={fire} />}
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
              goldMax={query.commandGoldAvailable(cityId, 'transport')}
              troopsMax={city.reserveTroops}
            />
          ) : (
            <AmountInput draft={draft} fire={fire} max={amountMax} min={amountMin} />
          ))}
        {draft.awaiting === 'trade-args' && (
          <AmountInput
            draft={draft}
            fire={fire}
            max={query.buyMaxFood(cityId)}
            min={0}
            sellMax={city.food}
          />
        )}
        {draft.awaiting === 'provisions' && (
          <AmountInput
            draft={draft}
            fire={fire}
            onDraft={onDraft}
            max={city.food}
            min={1}
            cityId={cityId}
          />
        )}
      </div>
      {draft.awaiting === 'executor' && hint()}
    </>
  )
}

/** 执行人名册只看占用/俘虏状态；资源和体力留到下令时反馈。 */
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
  const { query } = useGameInstance()
  const officers = query
    .officersInCity(cityId)
    .filter(
      (officer) =>
        officer.lordId === game.playerLordId && query.canSelectExecutor(draft.command, officer.id)
    )
  return (
    <OfficerTable
      mode="single"
      game={game}
      officers={officers}
      emptyText="城中无可用武将。"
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
  const { query } = useGameInstance()
  const captives = query.captivesInCity(cityId)
  return (
    <OfficerTable
      mode="single"
      game={game}
      officers={captives}
      emptyText="城中无俘虏。"
      onSelect={(id) => {
        const action = draftToAction(advanceDraft(draft, { slot: 'captive', captiveId: id }))
        if (action) fire(action)
      }}
    />
  )
}

/** 外交列表仅按敌方普通武将/太守/君主身份过滤，真实下令仍由 core 校验。 */
function TargetOfficerList({
  game,
  draft,
  fire,
}: {
  readonly game: GameState
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
}) {
  const { query } = useGameInstance()
  const enemies = Object.values(game.officers).filter(
    (o) =>
      draft.officerId !== undefined &&
      query.isSelectableDiplomacyTarget(draft.command, draft.officerId, o.id)
  )
  return (
    <OfficerTable
      mode="single"
      game={game}
      officers={enemies}
      emptyText="暂无可选目标。"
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
  const { query } = useGameInstance()
  const [picked, setPicked] = useState<readonly number[]>(draft.officerIds ?? [])
  const officers = query.officersInCity(cityId, { onlyAvailable: true })
  const plan = query.campaignPlan(cityId, picked)
  const toggle = (id: number) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <div className="shanhe-campaign-pick">
      <OfficerTable
        mode="multi"
        game={game}
        officers={officers}
        emptyText="城中无可用武将。"
        selectedIds={picked}
        onToggle={toggle}
        onLead={(id) => setPicked([id, ...picked.filter((p) => p !== id)])}
      />
      <footer className="order-advice">
        <b>
          出征 {picked.length} 将 {plan.troops} 兵 · 留守 {plan.remaining} 将 {plan.guardTroops} 兵
        </b>
        <span>
          {picked.length ? `主将 ${game.officers[picked[0]!]!.name}` : '首选为主将'} ·
          主将被击溃即败
        </span>
      </footer>
      <Button
        size="sm"
        disabled={picked.length === 0 || picked.length > plan.limit || !game.cities[cityId]!.food}
        onClick={() =>
          onDraft(advanceDraft(draft, { slot: 'campaign-members', officerIds: picked }))
        }
      >
        {!game.cities[cityId]!.food
          ? '城内无粮，无法出征'
          : picked.length > plan.limit
            ? `最多出征 ${plan.limit} 将`
            : `确定名单（${picked.length}）`}
      </Button>
    </div>
  )
}

/** 道具选择：赏赐=城中已发现道具；没收=执行人持有道具。 */
function ItemList({
  cityId,
  draft,
  fire,
}: {
  readonly cityId: CityId
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
}) {
  const { canDispatch, query } = useGameInstance()
  const items =
    draft.command === 'confiscate' && draft.officerId !== undefined
      ? query.itemsOfOfficer(draft.officerId)
      : query.itemsInCity(cityId).filter((i) => i.discovered)
  if (items.length === 0) return <p className="text-sm text-muted-foreground">无可选道具。</p>
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => {
        const action = draftToAction(advanceDraft(draft, { slot: 'item', itemId: i.id }))
        const check = action ? canDispatch(action) : { ok: false as const }
        return (
          <div key={i.id} className="shanhe-item-choice">
            <Button
              size="sm"
              variant="outline"
              disabled={!check.ok}
              onClick={() => action && fire(action)}
            >
              {i.name}
            </Button>
            <p>{itemEffectText(i)}</p>
            {!check.ok && check.reason && (
              <p className="shanhe-error">{reasonText(check.reason)}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** 交易初值为零，随军粮草优先恢复上次输入，否则使用出征估算。 */
function AmountInput({
  draft,
  fire,
  onDraft,
  max: initialMax,
  cityId,
  min,
  sellMax = 0,
}: {
  readonly draft: Extract<CommandDraft, { kind: 'collect' }>
  readonly fire: (a: Action) => void
  readonly onDraft?: (d: CommandDraft) => void
  readonly max: number
  readonly min: number
  readonly sellMax?: number
  readonly cityId?: CityId
}) {
  const trading = draft.awaiting === 'trade-args'
  const provisions = draft.awaiting === 'provisions'
  const [mode, setMode] = useState<'buy' | 'sell'>('buy')
  const { query } = useGameInstance()
  const [n, setN] = useState(() =>
    trading
      ? '0'
      : String(
          draft.provisions ??
            (cityId !== undefined
              ? query.campaignPlan(cityId, draft.officerIds!).recommended
              : initialMax)
        )
  )
  const max = trading && mode === 'sell' ? sellMax : initialMax
  const clamped = clampAmount(n, min, max)
  const plan = cityId !== undefined ? query.campaignPlan(cityId, draft.officerIds!, clamped) : null
  const input = trading
    ? { slot: 'trade-args' as const, mode, amount: clamped }
    : provisions
      ? { slot: 'provisions' as const, provisions: clamped }
      : { slot: 'amount' as const, amount: clamped }
  const action =
    trading && (clamped < 1 || clamped > max) ? null : draftToAction(advanceDraft(draft, input))
  const amountLabel = draft.command === 'recruit' ? '征兵人数' : '分配兵力'
  const limitLabel = trading
    ? `可${mode === 'buy' ? '买' : '卖'}上限`
    : provisions
      ? '随军粮草上限'
      : '可用上限'
  return (
    <div className={provisions ? 'flex flex-col gap-2' : 'shanhe-amount-form flex flex-col gap-2'}>
      {trading && (
        <div className="flex gap-1">
          {(
            [
              ['buy', '买入'],
              ['sell', '卖出'],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant="outline"
              className="shanhe-mode-option"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      <div className="text-xs text-muted-foreground">
        {limitLabel} <span className="font-medium text-foreground tabular-nums">{max}</span>
        {trading && ` · 每粮${mode === 'buy' ? '买入' : '卖出'} ${query.tradePrices()[mode]} 金`}
      </div>
      {plan && (
        <>
          <div className="text-sm">
            日耗约 {plan.daily} · {plan.days === null ? '当前不耗粮' : `可供约 ${plan.days} 日`} ·
            留城 {plan.left} 粮
          </div>
          <div className="grid grid-cols-4 gap-1">
            {plan.presets.map((p) => (
              <Button key={p.days} size="sm" variant="outline" onClick={() => setN(String(p.food))}>
                {p.days}日
              </Button>
            ))}
            <Button size="sm" variant="outline" onClick={() => setN(String(max))}>
              全部
            </Button>
          </div>
        </>
      )}
      <div className="shanhe-number-row">
        {!provisions && !trading && <span>{amountLabel}</span>}
        <NumberStepper
          aria-label={trading ? '交易数量' : provisions ? '随军粮草' : amountLabel}
          min={min}
          max={max}
          value={n}
          onValueChange={setN}
          {...(trading ? { inputClassName: 'w-28' } : {})}
        />
        {provisions && (
          <Button
            size="sm"
            disabled={!n.trim() || Number(n) !== clamped}
            onClick={() => onDraft?.(advanceDraft(draft, input))}
          >
            {!n.trim() || Number(n) !== clamped ? '请检查粮草' : `确定粮草（${clamped}）`}
          </Button>
        )}
      </div>
      {!provisions && (
        <footer className="shanhe-command-footer">
          <SubmitAction action={action} fire={fire}>
            {trading
              ? mode === 'buy'
                ? '确定买入'
                : '确定卖出'
              : draft.command === 'recruit'
                ? '确定征兵'
                : '确定分配'}
            （{clamped}）
          </SubmitAction>
        </footer>
      )}
    </div>
  )
}

/** 输入字符串在提交时取整数并钳制；min > max 时也保留旧表单的 min 优先行为。 */
function clampAmount(value: string, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.floor(Number(value) || 0)))
}

/** 输送三数（粮/金/兵）：各栏带上限、默认 0；面板直接组装 transport action。 */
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
  const [values, setValues] = useState({ food: '0', gold: '0', troops: '0' })
  const resources = [
    ['food', '粮', foodMax],
    ['gold', '金', goldMax],
    ['troops', '兵', troopsMax],
  ] as const
  const action = draftToAction({
    ...draft,
    food: clampAmount(values.food, 0, foodMax),
    gold: clampAmount(values.gold, 0, goldMax),
    troops: clampAmount(values.troops, 0, troopsMax),
  })
  return (
    <div className="flex flex-col gap-2">
      {resources.map(([key, label, max]) => (
        <div className="shanhe-number-row text-sm" key={key}>
          <span className="w-4">{label}</span>
          <NumberStepper
            aria-label={`${label}输送数量`}
            min={0}
            max={max}
            value={values[key]}
            onValueChange={(value) => setValues((current) => ({ ...current, [key]: value }))}
            inputClassName="w-28"
          />
          <span className="text-xs text-muted-foreground">/ {max}</span>
        </div>
      ))}
      <SubmitAction action={action} fire={fire}>
        输送
      </SubmitAction>
    </div>
  )
}

export function CityDetails({ cityId }: { readonly cityId: CityId }) {
  const game = useCurrentGame()
  const { query } = useGameInstance()
  const [tab, setTab] = useState('city')
  const city = game.cities[cityId]
  if (!city) return null
  const officers = [...query.officersInCity(cityId)]
    .filter((o) => o.lordId !== null && o.lordId === city.lordId)
    .sort((a, b) => a.id - b.id)
  const captives = [...query.captivesInCity(cityId)].sort((a, b) => a.id - b.id)
  const items = query.itemsInCity(cityId).filter((item) => item.discovered)
  const tabs = [
    ['city', '城务', null],
    ['officers', '武将', officers.length],
    ['captives', '俘虏', captives.length],
    ['items', '道具', items.length],
  ] as const
  return (
    <div className="shanhe-city-dossier">
      <dl className="shanhe-city-identity">
        <div>
          <dt>归属</dt>
          <dd>{city.lordId === null ? '空城' : (game.officers[city.lordId]?.name ?? '未知')}</dd>
        </div>
        <div>
          <dt>太守</dt>
          <dd>{query.governorOf(cityId)?.name ?? '无'}</dd>
        </div>
        <div>
          <dt>状态</dt>
          <dd className={city.status === 'normal' ? 'shanhe-status' : 'shanhe-status is-danger'}>
            {STATUS_LABEL[city.status]}
          </dd>
        </div>
      </dl>
      <div className="shanhe-dossier-tabs" role="tablist" aria-label="城池卷宗">
        {tabs.map(([id, label, count]) => (
          <button
            key={id}
            id={`city-${cityId}-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`city-${cityId}-panel`}
            tabIndex={tab === id ? 0 : -1}
            onKeyDown={(event) => {
              const index = tabs.findIndex((t) => t[0] === id)
              const next =
                event.key === 'ArrowRight'
                  ? (index + 1) % tabs.length
                  : event.key === 'ArrowLeft'
                    ? (index + tabs.length - 1) % tabs.length
                    : event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? tabs.length - 1
                        : -1
              const nextTab = tabs[next]
              if (nextTab) {
                event.preventDefault()
                setTab(nextTab[0])
                document.getElementById(`city-${cityId}-tab-${nextTab[0]}`)?.focus()
              }
            }}
            onClick={() => setTab(id)}
          >
            {label}
            {count !== null && <small>{count}</small>}
          </button>
        ))}
      </div>
      <div
        className="shanhe-dossier-content"
        role="tabpanel"
        id={`city-${cityId}-panel`}
        aria-labelledby={`city-${cityId}-tab-${tab}`}
        tabIndex={0}
        key={tab}
      >
        {tab === 'city' && <CityStats city={city} />}
        {tab === 'officers' && (
          <OfficerTable
            mode="readonly"
            game={game}
            officers={officers}
            emptyText="城中无驻守武将。"
          />
        )}
        {tab === 'captives' && (
          <OfficerTable mode="readonly" game={game} officers={captives} emptyText="城中无俘虏。" />
        )}
        {tab === 'items' &&
          (items.length ? (
            <dl className="shanhe-item-ledger">
              {items.map((item) => (
                <div key={item.id}>
                  <dt>{item.name}</dt>
                  <dd>{itemEffectText(item)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="shanhe-empty">城中无已发现道具。</p>
          ))}
      </div>
    </div>
  )
}

/** 数值终结槽保留点击入口，失败由真实派发产生反馈，资源不足不提前禁用。 */
function SubmitAction({
  action,
  fire,
  children,
}: {
  readonly action: Action | null
  readonly fire: (action: Action) => void
  readonly children: ReactNode
}) {
  return (
    <div>
      <Button size="sm" disabled={action === null} onClick={() => action && fire(action)}>
        {children}
      </Button>
    </div>
  )
}
