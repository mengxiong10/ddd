import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  Castle,
  ChevronLeft,
  ChevronRight,
  Coins,
  Flag,
  Handshake,
  Sprout,
  Swords,
  Users,
  Wheat,
} from 'lucide-react'
import { useCurrentGame, useGameInstance } from '../game-context'
import { useFeedback } from '../feedback/provider'
import { type Action, type CityId } from '../../core'
import { COMMAND_GROUP_LABEL, COMMAND_LABEL } from '../labels'
import { officerPortrait, SHANHE_ART } from '../assets/registry'
import { reasonText } from '../feedback/messages'
import { PauseDialogs } from '../pause-dialogs'
import { createShanheMap, type ShanheMapModel } from './shanhe-map'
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
import { WorldLoading } from './world-loading'
import './shanhe-world.css'

const GROUP_ICONS = { develop: Sprout, military: Swords, personnel: Users, diplomacy: Handshake }
/** 正式经营页：唯一游戏状态来自 SDK 实例，地图只负责表现。 */
export function WorldScreen() {
  const game = useCurrentGame()
  const portrait = officerPortrait(game.playerLordId)
  const { dispatch } = useFeedback()
  const { canDispatch, query } = useGameInstance()
  const host = useRef<HTMLDivElement>(null)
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
  const [details, setDetails] = useState(false)
  const [draft, setDraft] = useState<CommandDraft>({ kind: 'idle' })
  const [scoutedCityId, setScoutedCityId] = useState<CityId | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const city = selectedCityId === null ? null : (game.cities[selectedCityId] ?? null)
  const mine = city?.lordId === game.playerLordId
  const awaitingTarget = isAwaitingTargetCity(draft)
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
  const priorStep = draft.kind === 'collect' ? stepBack(draft) : null
  const previousDraft =
    priorStep?.kind === 'collect' && priorStep.awaiting === 'target-city'
      ? stepBack(priorStep)
      : priorStep
  const stacked = draft.kind === 'collect' && !awaitingTarget && previousDraft?.kind === 'collect'
  const previousWide =
    previousDraft?.kind === 'collect' &&
    ['executor', 'target-officer', 'captive', 'campaign-members', 'item'].includes(
      previousDraft.awaiting
    )
  const previousPanel = cityPanelLayout(anchor, viewport, previousWide ? 'wide' : 'compact')
  const earlierStep = previousDraft?.kind === 'collect' ? stepBack(previousDraft) : null
  const previousStacked =
    earlierStep?.kind === 'collect' &&
    (earlierStep.awaiting !== 'target-city' || stepBack(earlierStep).kind === 'collect')
  const previousOffset = previousStacked && viewport.height > 500 ? 24 : 0
  function closeOverlays() {
    setMenuOpen(false)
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
    if (stacked) back()
    else cancel()
  }
  function fire(action: Action) {
    const result = dispatch(action)
    if (result.ok) {
      if (action.type === 'scout') setScoutedCityId(action.targetCityId)
      setDraft(startCommand(action.type as CommandKind))
      setMenuOpen(false)
    }
  }
  function select(id: CityId, point: MenuPoint) {
    setScoutedCityId(null)
    if (awaitingTarget) {
      if (!targets?.includes(id)) return
      const next = advanceDraft(draft, { slot: 'target-city', targetCityId: id })
      const action = draftToAction(next)
      if (action) fire(action)
      else setDraft(next)
      return
    }
    setSelectedCityId(id)
    setAnchor(point)
    setGroup(null)
    setDetails(false)
    setDraft({ kind: 'idle' })
    setMenuOpen(true)
  }
  // Phaser 只持稳定回调；每次 React 提交后更新当前 model/handlers，避免重建场景。
  const latest = useRef({ model, select, dismiss: dismissMap, dismissAll: cancel })
  useEffect(() => {
    latest.current = { model, select, dismiss: dismissMap, dismissAll: cancel }
    map.current?.update(model)
  })
  useEffect(() => {
    const element = host.current!
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewport({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    const instance = createShanheMap(element, latest.current.model, {
      select: (id, point) => latest.current.select(id, point),
      dismiss: () => latest.current.dismiss(),
      ready: () => setLoaded(true),
      error: () => setLoadFailed(true),
    })
    map.current = instance
    return () => {
      observer.disconnect()
      instance.destroy()
      map.current = null
    }
  }, [])
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      latest.current.dismissAll()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])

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
    left: panel.x,
    top: panel.y + (stacked && viewport.height > 500 ? 24 : 0),
    width: panel.width,
    maxHeight: panel.maxHeight - (stacked && viewport.height > 500 ? 24 : 0),
  }
  const endCheck = canDispatch({ type: 'endMonth' })

  return (
    <main
      className="shanhe-world-screen"
      style={{ '--shanhe-scroll': `url('${SHANHE_ART.scroll}')` } as CSSProperties}
    >
      <header className="shanhe-header">
        <div className="shanhe-title">
          <span className="shanhe-seal">三国</span>
          <strong>山河</strong>
          <small>运筹帷幄 · 逐鹿天下</small>
        </div>
        <time
          className="shanhe-date"
          dateTime={`${String(game.year).padStart(4, '0')}-${String(game.month).padStart(2, '0')}`}
        >
          {game.year} 年 <b>{game.month} 月</b>
        </time>
        <button
          className="shanhe-month"
          aria-label="结束本月"
          disabled={!endCheck.ok}
          title={endCheck.reason ? reasonText(endCheck.reason) : undefined}
          onClick={() => {
            cancel()
            dispatch({ type: 'endMonth' })
          }}
        >
          月末 <ChevronRight size={16} />
        </button>
      </header>
      <section className="shanhe-world" aria-label="经营地图与城池操作">
        <div className="shanhe-canvas" ref={host} />
        {!loaded && <WorldLoading failed={loadFailed} />}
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
                <strong>
                  <Castle size={17} />
                  {city.name}
                </strong>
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
                    {(Object.keys(COMMAND_GROUPS) as CommandGroup[]).map((key) => {
                      const Icon = GROUP_ICONS[key]
                      return (
                        <button
                          key={key}
                          aria-expanded={group === key}
                          aria-controls="shanhe-submenu"
                          className={group === key ? 'is-active' : ''}
                          onClick={() => setGroup(group === key ? null : key)}
                        >
                          <Icon size={17} />
                          <span>{COMMAND_GROUP_LABEL[key]}</span>
                          {layout.direction === 'right' ? (
                            <ChevronRight size={15} />
                          ) : (
                            <ChevronLeft size={15} />
                          )}
                        </button>
                      )
                    })}
                    <button
                      onClick={() => {
                        closeOverlays()
                        setDetails(true)
                      }}
                    >
                      <Flag size={17} />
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
                className="shanhe-paper shanhe-menu"
                aria-label={`${COMMAND_GROUP_LABEL[group]}指令`}
                style={{
                  left: layout.submenuX,
                  top: layout.y,
                  width: layout.width,
                  maxHeight: layout.maxHeight,
                }}
              >
                <div className="shanhe-subheading">
                  {COMMAND_GROUP_LABEL[group]} <small>选择指令</small>
                </div>
                <div className="shanhe-menu-items">
                  {COMMAND_GROUPS[group].map((command) => (
                    <button
                      key={command}
                      aria-label={COMMAND_LABEL[command]}
                      title={COMMAND_LABEL[command]}
                      onClick={() => begin(command)}
                    >
                      <span>{COMMAND_LABEL[command]}</span>
                      <small>›</small>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        {details && city && mine && (
          <FloatingPaper title={`${city.name} · 城务卷宗`} style={formStyle}>
            <CityDetails key={city.id} cityId={city.id} />
          </FloatingPaper>
        )}
        {stacked && previousDraft?.kind === 'collect' && scoutedCityId === null && city && (
          <div className="shanhe-previous-paper" inert>
            <FloatingPaper
              title={`${city.name} · ${COMMAND_LABEL[previousDraft.command]}`}
              style={{
                left: previousPanel.x,
                top: previousPanel.y + previousOffset,
                width: previousPanel.width,
                maxHeight: previousPanel.maxHeight - previousOffset,
              }}
              onBack={back}
            >
              <CommandForm
                cityId={city.id}
                draft={previousDraft}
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
        {awaitingTarget && draft.kind === 'collect' && (
          <div className="shanhe-target shanhe-paper">
            <span>
              <strong>
                {city?.name} · {COMMAND_LABEL[draft.command]}
              </strong>
              为{' '}
              {draft.officerIds
                ? `${draft.officerIds.length} 名出征武将`
                : game.officers[draft.officerId!]?.name}{' '}
              选择目标城（{targets?.length ?? 0} 座）
            </span>
            <button onClick={back}>上一步</button>
            <button onClick={cancel}>取消</button>
          </div>
        )}
        {scoutedCityId !== null && (
          <FloatingPaper
            title={`侦察报告 · ${game.cities[scoutedCityId]?.name ?? ''}`}
            style={formStyle}
          >
            <CityDetails key={scoutedCityId} cityId={scoutedCityId} />
          </FloatingPaper>
        )}
        <div className="shanhe-lord-card" aria-label="君主信息">
          {portrait ? (
            <img src={portrait} alt={game.officers[game.playerLordId]?.name ?? ''} />
          ) : (
            <span className="shanhe-lord-initial">{game.officers[game.playerLordId]?.name[0]}</span>
          )}
          <div>
            <small>主公</small>
            <strong>{game.officers[game.playerLordId]?.name ?? '势力已灭亡'}</strong>
            <span>治下 {query.playerCities().length} 城</span>
          </div>
        </div>
        <div className="shanhe-map-caption" aria-hidden>
          <strong>天下舆图</strong>
          <span>山河入卷 · 志在天下</span>
        </div>
      </section>
      <PauseDialogs />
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
