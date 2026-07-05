import { useState, type ReactElement, type ReactNode } from 'react'
import { CalendarDays, Castle, Crown, Users } from 'lucide-react'
import { useCurrentGame, useGameStore } from '../../store/game-store'
import { playerCities, playerOfficers, type CityId } from '../../store/selectors'
import { isPlayerFaction } from '../faction-color'
import { WorldMap } from '../world/world-map'
import { CityPanel, ScoutedCityDialog } from '../world/city-panel'
import {
  advanceDraft,
  draftToAction,
  isAwaitingTargetCity,
  startCommand,
  validCompletedTargetCityIds,
  type CommandDraft,
} from '../world/command-draft'
import { PauseDialogs } from '../pause-dialogs'
import { Button } from '../components/ui/button'
import { Screen } from '../components/primitives'
import { reasonText } from '../feedback/messages'
import { cn } from '@/lib/utils'

/**
 * 经营大地图屏（`21-main-flow-ui`）：全屏地图 + 最小悬浮状态条 + 右侧悬浮选中城面板。
 * 本地状态仅「选中城」「命令草稿」；命令优先收集，目标城由地图点选回填。
 */
export function WorldScreen({ onNewGame: _onNewGame }: { readonly onNewGame: () => void }) {
  const game = useCurrentGame()
  const dispatch = useGameStore((s) => s.dispatch)
  const canDispatch = useGameStore((s) => s.canDispatch)
  const cities = playerCities(game)

  const [selectedCityId, setSelectedCityId] = useState<CityId | null>(() => cities[0]?.id ?? null)
  const [scoutedCityId, setScoutedCityId] = useState<CityId | null>(null)
  const [draft, setDraft] = useState<CommandDraft>({ kind: 'pick-command' })
  const scoutTargetCityIds =
    draft.kind === 'collect' && draft.command === 'scout' && isAwaitingTargetCity(draft)
      ? validCompletedTargetCityIds(
          draft,
          Object.values(game.cities).map((city) => city.id),
          canDispatch
        )
      : undefined

  const selectCityForView = (id: CityId) => {
    setSelectedCityId(id)
    const mine = isPlayerFaction(game.cities[id]?.lordId ?? null, game.playerLordId)
    setDraft(mine ? { kind: 'pick-command' } : { kind: 'idle' })
  }

  const onSelectCity = (id: CityId) => {
    if (draft.kind === 'collect' && isAwaitingTargetCity(draft)) {
      if (draft.command === 'scout' && !scoutTargetCityIds?.includes(id)) return
      const d = advanceDraft(draft, { slot: 'target-city', targetCityId: id })
      const action = draftToAction(d)
      if (action) {
        const result = dispatch(action)
        if (result.ok && action.type === 'scout') setScoutedCityId(action.targetCityId)
        setDraft(startCommand(draft.command)) // 粘住复用（scout/move）
      } else {
        setDraft(d) // transport/campaign：继续收集
      }
      return
    }
    selectCityForView(id)
  }

  const lord = game.officers[game.playerLordId]
  const officerCount = playerOfficers(game).length
  const endMonthCheck = canDispatch({ type: 'endMonth' })
  const highlight =
    draft.kind === 'collect' && isAwaitingTargetCity(draft) && selectedCityId !== null
      ? (scoutTargetCityIds ?? game.adjacency[selectedCityId] ?? [])
      : undefined

  return (
    <Screen className="bg-ink">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <WorldMap
          game={game}
          selectedCityId={selectedCityId}
          {...(highlight ? { highlightCityIds: highlight } : {})}
          {...(scoutTargetCityIds ? { selectableCityIds: scoutTargetCityIds } : {})}
          onSelectCity={onSelectCity}
        />

        <FloatingHud className="left-1/2 top-2 -translate-x-1/2">
          <HudItem icon={<CalendarDays />} value={`${game.year} 年 ${game.month} 月`} />
          <HudItem icon={<Castle />} value={cities.length.toString()} title="城池" />
          <HudItem icon={<Users />} value={officerCount.toString()} title="武将" />
          <HudItem icon={<Crown />} value={lord?.name ?? '无君主'} title="君主" />
        </FloatingHud>

        <div
          className="absolute right-3 top-2 z-40"
          style={{ paddingRight: 'env(safe-area-inset-right)' }}
        >
          <Button
            size="sm"
            className="bg-vermilion shadow-[var(--shadow-vermilion-button)]"
            disabled={!endMonthCheck.ok}
            title={
              !endMonthCheck.ok && endMonthCheck.reason ? reasonText(endMonthCheck.reason) : ''
            }
            onClick={() => dispatch({ type: 'endMonth' })}
          >
            结束策略
          </Button>
        </div>

        <aside
          className="absolute bottom-3 right-3 top-14 z-30 w-[min(22rem,34vw)] min-w-72 overflow-y-auto rounded-md border border-paper-border/80 bg-paper-surface-strong/86 p-2.5 shadow-[var(--shadow-float)] backdrop-blur-md"
          style={{ marginRight: 'env(safe-area-inset-right)' }}
        >
          {selectedCityId !== null ? (
            <CityPanel
              cityId={selectedCityId}
              draft={draft}
              onDraft={setDraft}
              onSelectCity={selectCityForView}
            />
          ) : (
            <p className="text-sm text-muted-foreground">点选一座城查看详情。</p>
          )}
        </aside>

        <div
          className="absolute bottom-3 left-3 z-20 rounded-md border border-paper-border/70 bg-paper-surface-strong/75 px-3 py-2 text-xs text-ink shadow-[var(--shadow-card)] backdrop-blur"
          style={{ marginLeft: 'env(safe-area-inset-left)' }}
        >
          <span className="font-display font-bold">{lord?.name ?? '无君主'}</span>
          <span className="mx-2 text-muted-foreground">|</span>
          <span>我方城池</span>
          <span className="ml-2 inline-block size-2 rounded-full bg-vermilion align-middle" />
        </div>
      </div>

      <PauseDialogs />
      <ScoutedCityDialog cityId={scoutedCityId} onClose={() => setScoutedCityId(null)} />
    </Screen>
  )
}

function FloatingHud({
  children,
  className,
}: {
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <div
      className={cn(
        'absolute z-30 flex max-w-[28rem] items-center gap-3 rounded-md border border-paper-border/70 bg-paper-surface-strong/82 px-3 py-1.5 text-ink shadow-[var(--shadow-float)] backdrop-blur-md',
        className
      )}
      style={{ paddingTop: 'max(0.375rem, env(safe-area-inset-top))' }}
    >
      {children}
    </div>
  )
}

function HudItem({
  icon,
  value,
  title,
}: {
  readonly icon: ReactElement
  readonly value: string
  readonly title?: string
}) {
  return (
    <span className="flex items-center gap-1 whitespace-nowrap text-xs tabular-nums" title={title}>
      <span className="text-ink-soft [&_svg]:size-4">{icon}</span>
      <span className="font-display font-semibold">{value}</span>
    </span>
  )
}
