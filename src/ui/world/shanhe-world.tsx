import { Portrait } from '../assets/officer-portrait'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { ChevronLeft, ChevronRight, Coins, Wheat } from 'lucide-react'
import { useCurrentGame, useGameInstance, useGameLifecycle } from '../game-context'
import { cityChanges } from '../feedback/situation'
import { useFeedback } from '../feedback/provider'
import { type Action, type CityId } from '../../core'
import { STATUS_LABEL, COMMAND_GROUP_LABEL, COMMAND_LABEL } from '../labels'
import { officerPortrait, SHANHE_ART } from '../assets/registry'
import { reasonText } from '../feedback/messages'
import { PauseDialogs } from '../pause-dialogs'
import { type createShanheMap, type ShanheMapModel } from './shanhe-map'
import { useWorldMap } from './world-map-provider'
import {
  cityMenuLayout,
  cityPanelLayout,
  type MenuPoint,
  type MenuViewport,
} from './city-menu-layout'
import {
  COMMAND_GROUPS,
  startCommand,
  advanceDraft,
  draftToAction,
  isAwaitingTargetCity,
  validTargetCityIds,
  stepBack,
  type CommandDraft,
  type CommandGroup,
  type CommandKind,
} from './command-draft'
import { CommandForm, CityDetails } from './command-form'
import { gameSafeArea } from '../phaser-viewport'
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog'
import { Button } from '../components/ui/button'
import { canSaveGame, reportsFor } from '../../saves'
import { SaveDialog } from '../save-dialog'
import '../components/ui/game-button.css'
import './shanhe-world.css'

const panelLeft = (width: number) =>
  `clamp(12px, calc((100% - ${width}px + var(--game-safe-right) - var(--game-safe-left)) / 2), calc(100% - ${width}px - 12px))`
/** 正式经营页：唯一游戏状态来自 SDK 实例，地图只负责表现。 */
export function WorldScreen({ active = true }: { readonly active?: boolean }) {
  const worldMap = useWorldMap()
  const game = useCurrentGame()
  const portrait = officerPortrait(game.playerLordId)
  const { dispatch, feedback } = useFeedback()
  const sdk = useGameInstance()
  const { endGame } = useGameLifecycle()
  const { canDispatch, query } = sdk
  const latestReport = reportsFor(sdk)[0]
  const [seenReport, setSeenReport] = useState(latestReport)
  function showReports() {
    cancel()
    setSeenReport(latestReport)
    setSessionDialog('reports')
  }
  const [monthMenu, setMonthMenu] = useState(false)
  const [sessionDialog, setSessionDialog] = useState<'save' | 'reports' | 'cities' | null>(null)
  const saveReady = canSaveGame(game, feedback.length > 0)
  const host = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const map = useRef<ReturnType<typeof createShanheMap> | null>(null)
  const [viewport, setViewport] = useState<MenuViewport>({
    width: window.innerWidth,
    height: window.innerHeight - 104,
  })
  const [selectedCityId, setSelectedCityId] = useState<CityId | null>(
    () =>
      Object.values(game.officers).find((officer) => officer.id === game.playerLordId)?.cityId ??
      query.playerCities()[0]?.id ??
      null
  )
  const [anchor, setAnchor] = useState<MenuPoint>({ x: 160, y: 160 })
  const [menuOpen, setMenuOpen] = useState(false)
  const [group, setGroup] = useState<CommandGroup | null>(null)
  const menuPointerType = useRef<string>('')
  const [details, setDetails] = useState(false)
  const [draft, setDraft] = useState<CommandDraft>({ kind: 'idle' })
  const [scoutedCityId, setScoutedCityId] = useState<CityId | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const city = selectedCityId === null ? null : (game.cities[selectedCityId] ?? null)
  const mine = city?.lordId === game.playerLordId
  const awaitingTarget = isAwaitingTargetCity(draft)
  const expedition =
    draft.kind === 'collect' && draft.command === 'campaign' && draft.awaiting === 'target-city'
      ? draft
      : null
  function reselect() {
    if (!expedition) return
    const { targetCityId: _id, ...next } = expedition
    setDraft(next)
  }
  const confirmation = expedition ? draftToAction(expedition) : null
  const summary =
    expedition && city
      ? `${expedition.officerIds!.length} 将 · ${query.campaignPlan(city.id, expedition.officerIds!).troops} 兵 · ${expedition.provisions} 粮`
      : ''
  const targetSpeakerId =
    draft.kind === 'collect' && draft.command !== 'scout'
      ? (draft.officerId ?? draft.officerIds?.[0] ?? game.playerLordId)
      : game.playerLordId
  const targetPortrait = officerPortrait(targetSpeakerId)
  const targets = useMemo(
    () =>
      awaitingTarget
        ? validTargetCityIds(
            draft,
            Object.values(game.cities).map((city) => city.id),
            canDispatch
          )
        : null,
    [awaitingTarget, draft, canDispatch, game]
  )
  const model = useMemo<ShanheMapModel>(
    () => ({ game, selectedCityId, targetCityIds: targets }),
    [game, selectedCityId, targets]
  )
  const layout = cityMenuLayout(anchor, viewport)
  const widePanel =
    details ||
    scoutedCityId !== null ||
    (draft.kind === 'collect' &&
      ['executor', 'target-officer', 'captive', 'campaign-members', 'item'].includes(
        draft.awaiting
      ))
  const panel = cityPanelLayout(anchor, viewport, widePanel ? 'wide' : 'compact')
  const campaignPreviousDraft =
    draft.kind === 'collect' && draft.command === 'campaign' && draft.awaiting === 'provisions'
      ? stepBack(draft)
      : null
  const campaignPreviousPanel = cityPanelLayout(anchor, viewport, 'wide')
  const campaignOffset = campaignPreviousDraft && viewport.height > 500 ? 24 : 0
  function closeOverlays() {
    setMenuOpen(false)
    setMonthMenu(false)
    setGroup(null)
    setDetails(false)
  }
  function cancel() {
    closeOverlays()
    setDraft({ kind: 'idle' })
    setScoutedCityId(null)
  }
  function dismissMap() {
    if (awaitingTarget) closeOverlays()
    else cancel()
  }
  function dismissPaper() {
    if (draft.kind === 'collect' && stepBack(draft).kind === 'collect') back()
    else cancel()
  }
  function fire(action: Action) {
    const result = dispatch(action)
    if (result.ok) {
      if (action.type === 'scout') setScoutedCityId(action.targetCityId)
      setDraft(
        action.type === 'campaign' ? { kind: 'idle' } : startCommand(action.type as CommandKind)
      )
      setMenuOpen(false)
    }
  }
  function select(id: CityId, point: MenuPoint) {
    if (!active || (sessionDialog && sessionDialog !== 'cities') || confirmation) return
    setScoutedCityId(null)
    if (awaitingTarget) {
      if (!targets?.includes(id)) return
      const next = advanceDraft(draft, { slot: 'target-city', targetCityId: id })
      const action = draftToAction(next)
      if (action && action.type !== 'campaign') fire(action)
      else setDraft(next)
      return
    }
    setMonthMenu(false)
    setSelectedCityId(id)
    const safe = gameSafeArea()
    setAnchor({ x: point.x - safe.left, y: point.y - safe.top })
    setGroup(null)
    setDetails(false)
    setDraft({ kind: 'idle' })
    setMenuOpen(true)
  }
  // Phaser 只持稳定回调；每次 React 提交后更新当前 model/handlers，避免重建场景。
  const latest = useRef({ model, select, dismiss: dismissMap, dismissAll: cancel })
  useLayoutEffect(() => {
    latest.current = { model, select, dismiss: dismissMap, dismissAll: cancel }
    map.current?.update(model)
  })
  useLayoutEffect(() => {
    const element = host.current!
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewport({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(controls.current!)
    const instance = worldMap.attach(element, latest.current.model, {
      select: (id, point) => latest.current.select(id, point),
      dismiss: () => latest.current.dismiss(),
      error: () => setLoadFailed(true),
    })
    map.current = instance
    return () => {
      observer.disconnect()
      worldMap.release(instance)
      map.current = null
    }
  }, [worldMap])
  useLayoutEffect(() => {
    map.current?.setActive(active)
  }, [active])
  const head = feedback[0]?.payload
  useLayoutEffect(() => {
    if (
      !active ||
      head?.kind !== 'issued' ||
      head.action.type !== 'campaign' ||
      selectedCityId === null
    )
      return
    return map.current?.march(selectedCityId, head.action.targetCityId)
  }, [head, active, selectedCityId])
  // 等战报收起再升旗。初次进入和读档沿用当前归属。
  const lastFlags = useRef(game)
  useLayoutEffect(() => {
    if (!active || head || lastFlags.current === game) return
    const changes = cityChanges(lastFlags.current, game)
    lastFlags.current = game
    if (changes.length) map.current?.changeFlags(changes)
  }, [active, head, game])
  useEffect(() => {
    if (!active) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || document.querySelector('[role=dialog][data-state=open]')) return
      latest.current.dismissAll()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [active])

  function begin(command: CommandKind) {
    closeOverlays()
    setDraft(startCommand(command))
  }
  function back() {
    const next = stepBack(draft)
    setDraft(next)
    if (next.kind === 'pick-command') setMenuOpen(true)
  }
  const formStyle: CSSProperties = {
    left: panelLeft(panel.width),
    top: panel.y + campaignOffset,
    width: panel.width,
    maxHeight: panel.maxHeight - campaignOffset,
  }
  const endCheck = canDispatch({ type: 'endMonth' })

  return (
    <main
      className={`shanhe-world-screen${awaitingTarget ? ' shanhe-selecting-target' : ''}`}
      style={
        {
          '--shanhe-scroll': `url('${SHANHE_ART.scroll}')`,
          '--shanhe-landscape': `url('${SHANHE_ART.landscape}')`,
        } as CSSProperties
      }
    >
      <header className="shanhe-header">
        <div className="shanhe-title">
          <span className="shanhe-seal" aria-label="三国">
            <span>三</span>
            <span>国</span>
          </span>
          <strong>山河</strong>
        </div>
        {!awaitingTarget && (
          <time
            className="shanhe-date"
            dateTime={`${String(game.year).padStart(4, '0')}-${String(game.month).padStart(2, '0')}`}
            aria-label={`${game.year}年${game.month}月`}
          >
            <span className="shanhe-date-part">
              <b>{game.year}</b>
              <span>年</span>
            </span>
            <span className="shanhe-date-divider" aria-hidden="true">
              ·
            </span>
            <span className="shanhe-date-part">
              <b>{game.month}</b>
              <span>月</span>
            </span>
          </time>
        )}
        <div className="shanhe-month-actions">
          {latestReport &&
            latestReport !== seenReport &&
            !monthMenu &&
            !menuOpen &&
            !details &&
            draft.kind === 'idle' &&
            !feedback.length && (
              <button className="monthly-seal" onClick={showReports}>
                军报
              </button>
            )}
          {monthMenu && (
            <div
              id="shanhe-month-menu"
              className="shanhe-month-menu"
              role="group"
              aria-label="月末选项"
            >
              <button className="shanhe-month-option" onClick={showReports}>
                军报
              </button>
              <button
                className="shanhe-month-option"
                disabled={!saveReady || sessionDialog !== null}
                onClick={() => {
                  cancel()
                  setSessionDialog('save')
                }}
              >
                保存游戏
              </button>
              <button
                className="shanhe-month-option"
                disabled={!saveReady || sessionDialog !== null}
                onClick={() => {
                  cancel()
                  endGame()
                }}
              >
                结束游戏
              </button>
            </div>
          )}
          <div className="shanhe-month" role="group" aria-label="月末操作">
            <button
              className="shanhe-month-advance"
              aria-label="结束本月"
              disabled={!endCheck.ok || sessionDialog !== null}
              title={endCheck.reason ? reasonText(endCheck.reason) : undefined}
              onClick={() => {
                cancel()
                dispatch({ type: 'endMonth' })
              }}
            >
              月末
            </button>
            <button
              className="shanhe-month-toggle"
              aria-label="月末菜单"
              aria-expanded={monthMenu}
              aria-controls="shanhe-month-menu"
              disabled={sessionDialog !== null}
              onClick={() => {
                const next = !monthMenu
                cancel()
                setMonthMenu(next)
              }}
            >
              <svg
                className="shanhe-month-ellipsis"
                width="24"
                height="12"
                viewBox="0 0 24 12"
                aria-hidden="true"
              >
                <circle cx="4" cy="6" r="2" />
                <circle cx="12" cy="6" r="2" />
                <circle cx="20" cy="6" r="2" />
              </svg>
            </button>
          </div>
        </div>
      </header>
      {awaitingTarget && (
        <div className="shanhe-target" role="group" aria-label="选择目标城">
          <div className="shanhe-target-speaker" role="status">
            {targetPortrait ? (
              <Portrait portrait={targetPortrait} />
            ) : (
              <span className="shanhe-message-monogram" aria-hidden="true">
                {game.officers[targetSpeakerId]?.name[0]}
              </span>
            )}
            <span>
              <strong>{game.officers[targetSpeakerId]?.name}</strong> ·{' '}
              {draft.kind === 'collect' && draft.command === 'campaign'
                ? `${targets?.length ? '选择目标' : '无相邻目标'} · ${summary}`
                : `${draft.kind === 'collect' ? COMMAND_LABEL[draft.command] : ''}：选择目标城`}
            </span>
          </div>
          <button onClick={back}>上一步</button>
          <button onClick={cancel}>取消</button>
        </div>
      )}
      <section className="shanhe-world" aria-label="经营地图与城池操作">
        <div className="shanhe-canvas" ref={host} />
        <div className="shanhe-world-controls" ref={controls}>
          {loadFailed && (
            <div
              className="fixed inset-0 z-50 grid place-items-center bg-[#ded6b6] px-6 text-center font-display text-xl text-[#354f43]"
              role="alert"
            >
              地图素材加载失败，请刷新重试。
            </div>
          )}
          {(details || scoutedCityId !== null || (draft.kind === 'collect' && !awaitingTarget)) && (
            <div className="shanhe-paper-backdrop" onClick={dismissPaper} />
          )}
          {menuOpen && city && (
            <>
              <section
                className="shanhe-paper shanhe-menu"
                aria-label={`${city.name}指令菜单`}
                style={{
                  left: layout.x,
                  top: layout.y,
                  width: layout.width,
                  maxHeight: layout.maxHeight,
                }}
                onContextMenu={(event) => event.preventDefault()}
              >
                <div className="shanhe-menu-heading">
                  <strong>{city.name}</strong>
                  {mine && city.status !== 'normal' && (
                    <b className="text-sm text-[#992f22]">{STATUS_LABEL[city.status]}</b>
                  )}
                </div>
                {mine ? (
                  <>
                    <div className="shanhe-resources">
                      <span>
                        <Coins size={13} />
                        {city.gold}
                      </span>
                      <span>
                        <Wheat size={13} />
                        {city.food}
                      </span>
                      <span>备兵 {city.reserveTroops}</span>
                    </div>
                    <div className="shanhe-menu-items">
                      {(Object.keys(COMMAND_GROUPS) as CommandGroup[]).map((key) => (
                        <button
                          key={key}
                          aria-expanded={group === key}
                          aria-controls="shanhe-submenu"
                          className={group === key ? 'is-active' : ''}
                          onPointerEnter={(event) => {
                            if (event.pointerType === 'mouse') setGroup(key)
                          }}
                          onPointerDown={(event) => {
                            menuPointerType.current = event.pointerType
                          }}
                          onClick={(event) => {
                            if (event.detail > 0 && menuPointerType.current === 'mouse')
                              setGroup(key)
                            else setGroup(group === key ? null : key)
                          }}
                        >
                          <span>{COMMAND_GROUP_LABEL[key]}</span>
                          {layout.direction === 'right' ? (
                            <ChevronRight size={15} />
                          ) : (
                            <ChevronLeft size={15} />
                          )}
                        </button>
                      ))}
                      <button
                        onClick={() => {
                          closeOverlays()
                          setDetails(true)
                        }}
                      >
                        <span>城池详情</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="shanhe-unknown">
                    归属：
                    {city.lordId === null ? '空城' : (game.officers[city.lordId]?.name ?? '未知')}
                    <p>内部情报未公开，请从己方城派将侦察。</p>
                  </div>
                )}
              </section>
              {mine && group && (
                <section
                  id="shanhe-submenu"
                  className="shanhe-paper shanhe-menu shanhe-command-menu"
                  aria-label={`${COMMAND_GROUP_LABEL[group]}指令`}
                  style={{
                    left: layout.submenuX,
                    top: layout.y,
                    width: layout.width,
                    maxHeight: layout.maxHeight,
                  }}
                >
                  <div className="shanhe-subheading">{COMMAND_GROUP_LABEL[group]}</div>
                  <div className="shanhe-menu-items">
                    {COMMAND_GROUPS[group].map((command) => (
                      <button
                        key={command}
                        aria-label={COMMAND_LABEL[command]}
                        title={COMMAND_LABEL[command]}
                        onClick={() => begin(command)}
                      >
                        <span>{COMMAND_LABEL[command]}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
          {details && city && mine && (
            <FloatingPaper
              title={`${city.name} · 城务卷宗`}
              style={formStyle}
              onBack={() => {
                setDetails(false)
                setMenuOpen(true)
              }}
            >
              <CityDetails key={city.id} cityId={city.id} />
            </FloatingPaper>
          )}
          {campaignPreviousDraft?.kind === 'collect' && scoutedCityId === null && city && (
            <div className="shanhe-previous-paper" inert>
              <FloatingPaper
                title={`${city.name} · ${COMMAND_LABEL[campaignPreviousDraft.command]}`}
                style={{
                  left: panelLeft(campaignPreviousPanel.width),
                  top: campaignPreviousPanel.y,
                  width: campaignPreviousPanel.width,
                  maxHeight: campaignPreviousPanel.maxHeight,
                }}
                onBack={back}
              >
                <CommandForm
                  cityId={city.id}
                  draft={campaignPreviousDraft}
                  onDraft={setDraft}
                  onFire={fire}
                />
              </FloatingPaper>
            </div>
          )}
          {draft.kind === 'collect' && !awaitingTarget && scoutedCityId === null && city && (
            <FloatingPaper
              title={`${city.name} · ${COMMAND_LABEL[draft.command]}`}
              style={formStyle}
              onBack={back}
            >
              <CommandForm
                key={`${draft.command}:${draft.awaiting}:${draft.officerId ?? ''}`}
                cityId={city.id}
                draft={draft}
                onDraft={setDraft}
                onFire={fire}
              />
            </FloatingPaper>
          )}
          {scoutedCityId !== null && (
            <FloatingPaper
              title={`侦察报告 · ${game.cities[scoutedCityId]?.name ?? ''}`}
              onBack={cancel}
              style={formStyle}
            >
              <CityDetails key={scoutedCityId} cityId={scoutedCityId} />
            </FloatingPaper>
          )}
          <div className="shanhe-lord-card" aria-label="君主信息">
            {portrait ? (
              <Portrait
                portrait={portrait}
                alt={game.officers[game.playerLordId]?.name ?? ''}
                align="bottom"
              />
            ) : (
              <span className="shanhe-lord-initial">
                {game.officers[game.playerLordId]?.name[0]}
              </span>
            )}
            <div>
              <small>主公</small>
              <strong>{game.officers[game.playerLordId]?.name ?? '势力已灭亡'}</strong>
              <span>治下 {query.playerCities().length} 城 ›</span>
            </div>
            {!awaitingTarget && (
              <button
                aria-label="巡视城池"
                className="inspect-cities"
                onClick={() => {
                  cancel()
                  setSessionDialog('cities')
                }}
              />
            )}
          </div>
        </div>
      </section>
      {active && <PauseDialogs />}
      {active && sessionDialog === 'cities' && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setSessionDialog(null)
          }}
        >
          <DialogContent
            className="shanhe-council"
            overlayClassName="shanhe-council-overlay"
            aria-describedby={undefined}
          >
            <DialogTitle>巡视城池</DialogTitle>
            <div className="shanhe-council-list">
              {query.playerCities().map((c) => {
                const count = query.defendingOfficers(c.id).length
                const harvest = query.income('agriculture', c.agriculture),
                  tax = query.income('commerce', c.commerce)
                return (
                  <button
                    key={c.id}
                    className="patrol-city"
                    onClick={() => {
                      const point = map.current?.locate(c.id)
                      setSessionDialog(null)
                      if (point) select(c.id, point)
                    }}
                  >
                    <strong>{c.name}</strong>
                    <b className="text-[#953d2b]">
                      {c.status !== 'normal' ? STATUS_LABEL[c.status] : ''}
                    </b>
                    <span className={count ? 'text-[#265649]' : 'opacity-60'}>
                      {count ? count + ' 将空闲' : '无空闲'}
                    </span>
                    <span>
                      {tax.month}月收税 {tax.amount}
                    </span>
                    <span>
                      {harvest.month}月收粮 {harvest.amount}
                    </span>
                    ›
                  </button>
                )
              })}
            </div>
            <div className="flex justify-between items-center text-xs text-[#705b3c]">
              按当前开发度预计
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSessionDialog(null)
                  map.current?.overview()
                }}
              >
                全图
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {active && sessionDialog === 'reports' && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setSessionDialog(null)
          }}
        >
          <DialogContent
            className="shanhe-council"
            overlayClassName="shanhe-council-overlay"
            aria-describedby={undefined}
          >
            <DialogTitle>军报</DialogTitle>
            <div className="min-h-0 overflow-y-auto text-sm">
              {reportsFor(sdk).length === 0
                ? '暂无军情。'
                : reportsFor(sdk).map((entry, i) => (
                    <p
                      key={i}
                      data-quarter={entry.split('\n')[0]?.endsWith(' · 季度战果') || undefined}
                      className="whitespace-pre-line py-3 border-b border-[#ad905b66] leading-relaxed first-line:font-bold first-line:text-[#354f43]"
                    >
                      {entry}
                    </p>
                  ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
      {active && confirmation?.type === 'campaign' && expedition && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) reselect()
          }}
        >
          <DialogContent
            className="shanhe-council"
            overlayClassName="shanhe-council-overlay"
            aria-describedby={undefined}
            showClose={false}
          >
            <DialogTitle>
              {city?.name} → {game.cities[confirmation.targetCityId]?.name}
            </DialogTitle>
            <p>
              主将 {game.officers[targetSpeakerId]?.name} · {summary}
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={reselect}>
                重选目标
              </Button>
              <Button onClick={() => fire(confirmation)}>确认出征</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {active && sessionDialog === 'save' && (
        <SaveDialog
          mode="save"
          game={sdk}
          feedbackPending={feedback.length > 0}
          onClose={() => setSessionDialog(null)}
        />
      )}
    </main>
  )
}

function FloatingPaper({
  title,
  style,
  children,
  onBack,
}: {
  readonly title: string
  readonly style: CSSProperties
  readonly children: ReactNode
  readonly onBack?: () => void
}) {
  return (
    <section className="shanhe-paper shanhe-form" role="dialog" aria-label={title} style={style}>
      <header>
        {onBack && (
          <button aria-label="上一步" onClick={onBack}>
            <ChevronLeft size={19} />
          </button>
        )}
        <h2>{title}</h2>
      </header>
      <div className="shanhe-form-body">{children}</div>
    </section>
  )
}
