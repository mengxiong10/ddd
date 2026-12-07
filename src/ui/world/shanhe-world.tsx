import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  Castle,
  ChevronLeft,
  ChevronRight,
  Coins,
  Map,
  Flag,
  Handshake,
  RotateCcw,
  Sprout,
  Swords,
  Users,
  Wheat,
  X,
} from 'lucide-react'
import { useCurrentGame, useGameStore } from '../../store/game-store'
import { playerCities, type Action, type CityId } from '../../store/selectors'
import { COMMAND_GROUP_LABEL, COMMAND_LABEL } from '../labels'
import { SHANHE_ART } from '../assets/registry'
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
import './shanhe-world.css'

const GROUP_ICONS = { develop: Sprout, military: Swords, personnel: Users, diplomacy: Handshake }
/** 正式经营页：唯一游戏状态来自 store，地图只负责表现。 */
export function WorldScreen({ onNewGame }: { readonly onNewGame: () => void }) {
  const game = useCurrentGame()
  const dispatch = useGameStore((state) => state.dispatch)
  const canDispatch = useGameStore((state) => state.canDispatch)
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<ReturnType<typeof createShanheMap> | null>(null)
  const [viewport, setViewport] = useState<MenuViewport>({
    width: window.innerWidth,
    height: window.innerHeight - 104,
  })
  const [selectedCityId, setSelectedCityId] = useState<CityId | null>(
    () =>
      Object.values(game.officers).find((officer) => officer.id === game.playerLordId)?.cityId ??
      playerCities(game)[0]?.id ??
      null
  )
  const [anchor, setAnchor] = useState<MenuPoint>({ x: 160, y: 160 })
  const [menuOpen, setMenuOpen] = useState(false)
  const [group, setGroup] = useState<CommandGroup | null>(null)
  const [details, setDetails] = useState(false)
  const [draft, setDraft] = useState<CommandDraft>({ kind: 'idle' })
  const [scoutedCityId, setScoutedCityId] = useState<CityId | null>(null)
  const [notice, setNotice] = useState('点选城池，即可就近下令')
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
  const panel = cityPanelLayout(anchor, viewport)
  function closeOverlays() {
    setMenuOpen(false)
    setGroup(null)
    setDetails(false)
  }
  function cancel() {
    closeOverlays()
    setDraft({ kind: 'idle' })
  }
  function fire(action: Action) {
    const result = dispatch(action)
    if (result.ok) {
      setNotice(
        `${city?.name ?? ''} · ${COMMAND_LABEL[action.type as CommandKind] ?? '指令'}已下达`
      )
      if (action.type === 'scout') setScoutedCityId(action.targetCityId)
      setDraft(startCommand(action.type as CommandKind))
      setMenuOpen(false)
    } else setNotice(reasonText(result.reason!))
  }
  function select(id: CityId, point: MenuPoint) {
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
  const latest = useRef({ model, select, dismiss: closeOverlays })
  useEffect(() => {
    latest.current = { model, select, dismiss: closeOverlays }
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
      setMenuOpen(false)
      setGroup(null)
      setDetails(false)
      setDraft({ kind: 'idle' })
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
    top: panel.y,
    width: panel.width,
    maxHeight: panel.maxHeight,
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
        <div className="shanhe-date">
          {game.year} 年 <b>{game.month} 月</b>
          <span>
            {game.officers[game.playerLordId]?.name ?? '势力已灭亡'} · {playerCities(game).length}{' '}
            城
          </span>
        </div>
        <button
          className="shanhe-month"
          aria-label="结束本月"
          disabled={!endCheck.ok}
          title={endCheck.reason ? reasonText(endCheck.reason) : undefined}
          onClick={() => {
            cancel()
            dispatch({ type: 'endMonth' })
            setNotice('月度结算 · 山河流转')
          }}
        >
          月末 <ChevronRight size={16} />
        </button>
      </header>
      <section className="shanhe-world" aria-label="经营地图与城池操作">
        <div className="shanhe-canvas" ref={host} />
        {!loaded && (
          <div className="shanhe-loading" role="status">
            {loadFailed ? '地图素材加载失败，请刷新重试。' : '正在展开山河画卷…'}
          </div>
        )}
        <div className="shanhe-map-tools">
          <button aria-label="复位地图" title="复位地图" onClick={() => map.current?.resetView()}>
            <RotateCcw size={17} />
          </button>
          <button aria-label="查看全图" title="查看全图" onClick={() => map.current?.overview()}>
            <Map size={17} />
          </button>
          <span>
            <i /> 己方 <i /> 他方 <i /> 空城
          </span>
        </div>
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
                <button aria-label="关闭菜单" onClick={cancel}>
                  <X size={16} />
                </button>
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
          <FloatingPaper title={`${city.name} · 城务卷宗`} style={formStyle} onClose={cancel}>
            <CityDetails cityId={city.id} />
          </FloatingPaper>
        )}
        {draft.kind === 'collect' && !awaitingTarget && city && (
          <FloatingPaper
            title={`${city.name} · ${COMMAND_LABEL[draft.command]}`}
            style={formStyle}
            onClose={cancel}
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
        <div className="shanhe-lord-card">
          {game.officers[game.playerLordId]?.name === '曹操' ? (
            <img src={SHANHE_ART.caoCaoPortrait} alt="曹操" />
          ) : (
            <span className="shanhe-lord-initial">{game.officers[game.playerLordId]?.name[0]}</span>
          )}
          <div>
            <small>主公</small>
            <strong>{game.officers[game.playerLordId]?.name ?? '势力已灭亡'}</strong>
            <span>治下 {playerCities(game).length} 城</span>
          </div>
        </div>
        <div className="shanhe-map-caption" aria-hidden>
          <strong>天下舆图</strong>
          <span>山河入卷 · 志在天下</span>
        </div>
        <div className="shanhe-notice" role="status">
          {notice}
        </div>
      </section>
      <button className="shanhe-new-game" onClick={onNewGame} disabled={!endCheck.ok}>
        新游戏
      </button>
      {scoutedCityId !== null && (
        <FloatingPaper
          title={`侦察报告 · ${game.cities[scoutedCityId]?.name ?? ''}`}
          style={formStyle}
          onClose={() => setScoutedCityId(null)}
        >
          <CityDetails cityId={scoutedCityId} />
        </FloatingPaper>
      )}
      <PauseDialogs />
    </main>
  )
}

function FloatingPaper({
  title,
  style,
  children,
  onClose,
  onBack,
}: {
  readonly title: string
  readonly style: CSSProperties
  readonly children: ReactNode
  readonly onClose: () => void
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
        <button aria-label="取消指令或关闭详情" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <div className="shanhe-form-body">{children}</div>
    </section>
  )
}
