import { useMemo, useState } from 'react'
import { Crown, Swords, Sparkles, Building2, ArrowLeft, ChevronRight } from 'lucide-react'
import { useGameStore } from '../../store/game-store'
import {
  SCENARIOS,
  lordsForScenario,
  scenarioPreview,
  type ScenarioId,
  type OfficerId,
} from '../../store/selectors'
import { Button } from '../components/ui/button'
import { Screen } from '../components/primitives'
import { factionColor } from '../faction-color'
import { officerPortrait } from '../assets/registry'
import { cn } from '@/lib/utils'
import { ScenarioPreviewMap } from './scenario-preview-map'

type Step = 'cover' | 'scenario' | 'lord'

const SCENARIO_IMAGE: Record<ScenarioId, string> = {
  'period-1': '/1.webp',
  'period-2': '/2.webp',
  'period-3': '/3.webp',
  'period-4': '/4.webp',
}

const pageTitleLine =
  'after:mt-2 after:block after:h-px after:w-28 after:bg-gradient-to-r after:from-gold/70 after:via-gold/30 after:to-transparent'

/** 开局向导共用底图：使用正式水墨底图（public/bg.webp），附暖色罩层保证文字可读。 */
function FlowBackground() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('/bg.webp')" }}
      />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_50%_42%,hsl(40_52%_94%/0.5),hsl(39_44%_87%/0.82)_76%)]"
      />
    </>
  )
}

/** 君主头像：有立绘则取注册表图片，否则回退「姓名首字 + 势力色块」。 */
function LordAvatar({ id, name }: { readonly id: OfficerId; readonly name: string }) {
  const portrait = officerPortrait(id)
  if (portrait)
    return <img src={portrait} alt={name} className="size-10 shrink-0 rounded-md object-cover" />
  return (
    <span
      className="flex size-10 shrink-0 items-center justify-center rounded-md border border-white/25 font-display text-lg font-bold text-primary-foreground shadow-[inset_0_1px_0_hsl(40_40%_100%/0.18)]"
      style={{ backgroundColor: factionColor(id, id) }}
    >
      {name[0]}
    </span>
  )
}

/**
 * 开局向导（`21-main-flow-ui` 打磨）：①封面（产品名 + 印玺 + 开始）②剧本卡片（缩略图 + 割据数）
 * ③君主卡片（头像 + 武/智/城）+ 右侧预览地图。重玩（canCancel）时跳过封面直接进选剧本。
 */
export function NewGameScreen({
  onStarted,
  canCancel,
  onCancel,
}: {
  readonly onStarted: () => void
  readonly canCancel: boolean
  readonly onCancel: () => void
}) {
  const newGame = useGameStore((s) => s.newGame)
  const [step, setStep] = useState<Step>(canCancel ? 'scenario' : 'cover')
  const firstScenarioId = SCENARIOS[0]?.id ?? null
  const [scenarioId, setScenarioId] = useState<ScenarioId | null>(firstScenarioId)
  const [lordId, setLordId] = useState<OfficerId | null>(() =>
    firstScenarioId !== null ? (lordsForScenario(firstScenarioId)[0]?.id ?? null) : null
  )

  const lords = useMemo(() => (scenarioId ? lordsForScenario(scenarioId) : []), [scenarioId])
  const preview = useMemo(() => (scenarioId ? scenarioPreview(scenarioId) : null), [scenarioId])
  const scenario = SCENARIOS.find((s) => s.id === scenarioId)

  const start = () => {
    if (!scenarioId || lordId === null) return
    newGame({ scenarioId, playerLordId: lordId, seed: Date.now() >>> 0 })
    onStarted()
  }

  if (step === 'cover') {
    return (
      <Screen className="items-center justify-center px-6 py-5 text-center">
        <FlowBackground />
        <div className="flex max-w-[34rem] flex-col items-center gap-5">
          <div className="flex size-24 items-center justify-center rounded-2xl border border-vermilion-border bg-vermilion text-primary-foreground shadow-[var(--shadow-seal)]">
            <span className="font-display text-3xl font-bold leading-tight drop-shadow-sm">
              三<br />国
            </span>
          </div>
          <div>
            <h1 className="font-display text-5xl font-bold text-ink drop-shadow-sm max-[720px]:text-4xl">
              经营统一
            </h1>
            <div className="mt-3 flex items-center justify-center gap-3 text-base text-ink-soft max-[720px]:text-sm">
              <span className="h-px w-14 bg-gradient-to-l from-gold/60 to-transparent" />
              <p>运筹帷幄 · 招贤纳士 · 逐鹿中原</p>
              <span className="h-px w-14 bg-gradient-to-r from-gold/60 to-transparent" />
            </div>
          </div>
          <Button
            size="lg"
            className="mt-5 h-14 min-w-56 gap-2 rounded-lg border border-vermilion-border bg-vermilion px-9 font-display text-xl shadow-[var(--shadow-vermilion-button)] hover:bg-vermilion/90"
            onClick={() => setStep('scenario')}
          >
            开始新游戏
            <ChevronRight className="size-5" />
          </Button>
        </div>
      </Screen>
    )
  }

  return (
    <Screen className="gap-3 px-6 py-5 max-[760px]:px-4 max-[760px]:py-3">
      <FlowBackground />
      <header className="flex shrink-0 items-start justify-between">
        <div>
          <h1
            className={cn(
              'font-display text-3xl font-bold text-ink max-[760px]:text-2xl',
              pageTitleLine
            )}
          >
            {step === 'scenario' ? '择一乱世' : '择一明主'}
          </h1>
          {step === 'lord' && (
            <p className="mt-3 text-sm text-ink-soft">
              {scenario?.name} · {scenario?.startYear} 年
            </p>
          )}
        </div>
        {canCancel && (
          <Button
            variant="ghost"
            size="sm"
            className="rounded-md text-ink-soft hover:bg-paper-surface-strong"
            onClick={onCancel}
          >
            取消
          </Button>
        )}
      </header>

      {step === 'scenario' && (
        <>
          <div className="grid min-h-0 flex-1 grid-cols-4 content-center gap-5 overflow-y-auto py-3 max-[920px]:gap-3 max-[700px]:grid-cols-2 max-[700px]:content-start">
            {SCENARIOS.map((s) => {
              const active = s.id === scenarioId
              const factions = lordsForScenario(s.id).length
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setScenarioId(s.id)
                    setLordId(lordsForScenario(s.id)[0]?.id ?? null)
                  }}
                  className={cn(
                    'group flex min-h-0 flex-col overflow-hidden rounded-lg border bg-paper-surface p-2.5 text-left shadow-[var(--shadow-paper-card)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-paper-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'border-vermilion shadow-[var(--shadow-paper-selected)]'
                      : 'border-paper-border'
                  )}
                  aria-pressed={active}
                >
                  <div className="aspect-square overflow-hidden rounded-md bg-secondary/50">
                    <img
                      src={SCENARIO_IMAGE[s.id]}
                      alt=""
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      loading="eager"
                    />
                  </div>
                  <div className="px-1 pb-1 pt-3">
                    <div className="font-display text-xl font-semibold text-ink max-[820px]:text-lg">
                      {s.name}
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-sm text-ink-soft max-[820px]:text-xs">
                      <span>{s.startYear} 年</span>
                      <span aria-hidden>·</span>
                      <span className="flex items-center gap-1">
                        <Crown className="size-3" />
                        {factions} 家割据
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
          <footer className="flex shrink-0 justify-end">
            <Button
              disabled={!scenarioId}
              className="h-12 min-w-40 gap-2 rounded-lg border border-vermilion-border bg-vermilion font-display text-lg shadow-[var(--shadow-vermilion-button)] hover:bg-vermilion/90"
              onClick={() => setStep('lord')}
            >
              选择主公
              <ChevronRight className="size-4" />
            </Button>
          </footer>
        </>
      )}

      {step === 'lord' && preview && (
        <>
          <div className="grid min-h-0 flex-1 grid-cols-[15rem_1fr] grid-rows-1 gap-7 overflow-hidden pt-1 max-[820px]:grid-cols-[13rem_1fr] max-[820px]:gap-4">
            <div className="flex min-h-0 flex-col gap-2 overflow-x-hidden overflow-y-auto p-1 pr-2">
              {lords.map((l) => {
                const active = l.id === lordId
                return (
                  <button
                    key={l.id}
                    onClick={() => setLordId(l.id)}
                    className={cn(
                      'relative flex min-h-16 items-center gap-3 rounded-lg border bg-paper-surface px-3 py-2 text-left shadow-[var(--shadow-paper-card)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-paper-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-vermilion bg-paper-surface-strong shadow-[var(--shadow-lord-selected)]'
                        : 'border-paper-border'
                    )}
                    aria-pressed={active}
                  >
                    <LordAvatar id={l.id} name={l.name} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-lg font-semibold text-ink max-[820px]:text-base">
                        {l.name}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs text-ink-soft tabular-nums max-[820px]:gap-2">
                        <span className="flex items-center gap-1">
                          <Swords className="size-3" />
                          {l.force}
                        </span>
                        <span className="flex items-center gap-1">
                          <Sparkles className="size-3" />
                          {l.intelligence}
                        </span>
                        <span className="flex items-center gap-1">
                          <Building2 className="size-3" />
                          {l.cityCount}
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
            <div className="min-h-0 overflow-hidden rounded-lg border border-paper-border bg-paper-surface p-3 shadow-[var(--shadow-paper-panel)]">
              <ScenarioPreviewMap preview={preview} selectedLordId={lordId} />
            </div>
          </div>
          <footer className="flex shrink-0 justify-between">
            <Button
              variant="outline"
              className="h-12 gap-2 rounded-lg border-paper-border bg-paper-surface px-6 text-ink-soft hover:bg-paper-surface-strong"
              onClick={() => setStep('scenario')}
            >
              <ArrowLeft className="size-4" />
              返回选剧本
            </Button>
            <Button
              disabled={lordId === null}
              className="h-12 min-w-40 gap-2 rounded-lg border border-vermilion-border bg-vermilion font-display text-lg shadow-[var(--shadow-vermilion-button)] hover:bg-vermilion/90"
              onClick={start}
            >
              开始游戏
              <ChevronRight className="size-4" />
            </Button>
          </footer>
        </>
      )}
    </Screen>
  )
}
