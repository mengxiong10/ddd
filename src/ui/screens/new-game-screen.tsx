import { useMemo, useReducer, type CSSProperties } from 'react'
import { ArrowLeft, Check, ChevronRight } from 'lucide-react'
import { useNewGame } from '../game-context'
import { SCENARIOS, lordsForScenario, scenarioPreview } from '../../data/scenarios'
import type { OfficerId } from '../../core'
import { Button } from '../components/ui/button'
import { OPENING_ART, officerPortrait } from '../assets/registry'
import { lordSurname } from '../world/shanhe-map-view'
import { ScenarioPreviewMap } from './scenario-preview-map'
import { openingFlowReducer } from './opening-flow'
import './new-game-screen.css'

function LordEmblem({ id, name }: { readonly id: OfficerId; readonly name: string }) {
  const portrait = officerPortrait(id)
  return portrait ? (
    <img className="opening-lord-avatar" src={portrait} alt="" />
  ) : (
    <span className="opening-lord-emblem" aria-hidden="true">
      {lordSurname(name)}
    </span>
  )
}

/** 开局仅收集选择；确认君主时才装配剧本并创建 SDK 对局实例。 */
export function NewGameScreen({
  onStarted,
  canCancel,
  onCancel,
}: {
  readonly onStarted: () => void
  readonly canCancel: boolean
  readonly onCancel: () => void
}) {
  const newGame = useNewGame()
  const [flow, send] = useReducer(openingFlowReducer, {
    step: canCancel ? 'scenario' : 'cover',
    scenarioId: null,
    lordId: null,
  })
  const { step, scenarioId, lordId } = flow
  const lords = useMemo(() => (scenarioId ? lordsForScenario(scenarioId) : []), [scenarioId])
  const preview = useMemo(() => (scenarioId ? scenarioPreview(scenarioId) : null), [scenarioId])
  const periods = useMemo(
    () =>
      SCENARIOS.map((scenario) => ({
        ...scenario,
        lords: lordsForScenario(scenario.id),
      })),
    []
  )
  const scenario = SCENARIOS.find((s) => s.id === scenarioId)
  const lord = lords.find((candidate) => candidate.id === lordId)
  const portrait = lord ? officerPortrait(lord.id) : null

  return (
    <main
      className={`opening opening--${step}`}
      style={
        {
          '--opening-background': `url("${step === 'cover' ? OPENING_ART.cover : OPENING_ART.background}")`,
          '--opening-scroll': `url("${OPENING_ART.scroll}")`,
        } as CSSProperties
      }
    >
      <div className="opening-frame" aria-hidden="true" />
      {step === 'cover' ? (
        <section className="opening-cover" aria-label="三国·山河首页">
          <div className="opening-cover-titles">
            <h1 className="opening-cover-title">
              三国<span>·</span>山河
            </h1>
            <p className="opening-cover-motto">运筹天下 · 问鼎三国</p>
            <span className="opening-seal" aria-hidden="true">
              山河
            </span>
          </div>
          <div className="opening-cover-start">
            <p>一卷山河 · 万里征途</p>
            <Button size="lg" onClick={() => send({ type: 'open' })}>
              开局征途 <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </section>
      ) : (
        <>
          <header className="opening-header">
            <button className="opening-back" onClick={() => send({ type: 'back' })}>
              <ArrowLeft size={18} aria-hidden="true" />
              {step === 'lord' ? '返回时期' : '返回首页'}
            </button>
            <div className="opening-heading">
              <div className="opening-wordmark" aria-label="三国·山河">
                三国·山河{' '}
                <span className="opening-seal" aria-hidden="true">
                  山河
                </span>
              </div>
              <h1>{step === 'scenario' ? '选择历史时期' : '选择君主'}</h1>
            </div>
            {canCancel && (
              <button className="opening-cancel" onClick={onCancel}>
                取消
              </button>
            )}
          </header>
          {step === 'scenario' ? (
            <section className="opening-periods" aria-label="选择历史时期">
              {periods.map((period, index) => {
                const selected = scenarioId === period.id
                return (
                  <button
                    key={period.id}
                    className={`opening-scroll${selected ? ' is-selected' : ''}`}
                    aria-label={`${period.startYear}年 ${period.name}${selected ? '，再次点击选择君主' : ''}`}
                    aria-pressed={selected}
                    onClick={() =>
                      send({
                        type: 'scenario',
                        scenarioId: period.id,
                        firstLordId: period.lords[0]?.id ?? null,
                      })
                    }
                  >
                    <span className="opening-scroll-inner">
                      <span className="opening-period-number" aria-hidden="true">
                        {['壹', '贰', '叁', '肆'][index]}
                      </span>
                      <span className="opening-period-year">
                        {period.startYear}
                        <small>年</small>
                      </span>
                      <span className="opening-period-name">{period.name}</span>
                      <img
                        className="opening-period-art"
                        src={OPENING_ART.periods[period.id]}
                        alt=""
                      />
                      <span className="opening-period-map">
                        <img
                          className="opening-territory-image"
                          src={OPENING_ART.territories[period.id]}
                          alt={`${period.lords.length}个势力的大致范围示意，浅纸区域为无主地带`}
                        />
                      </span>
                      <span className="opening-period-factions">
                        {period.lords.length} 家诸侯 · 逐鹿天下
                      </span>
                    </span>
                    {selected && (
                      <span className="opening-period-selected" aria-hidden="true">
                        已选
                      </span>
                    )}
                    <span className="opening-scroll-status" aria-hidden="true">
                      {selected ? (
                        <>
                          <Check size={16} />
                          已选定 · 再点进入 ›
                        </>
                      ) : (
                        '点选此卷'
                      )}
                    </span>
                  </button>
                )
              })}
              <p className="opening-period-hint" aria-live="polite">
                {scenarioId
                  ? '再点所选画卷，择一明主，启程山河。'
                  : '四时风云，一卷待启。请点选历史时期。'}
              </p>
            </section>
          ) : lord && preview ? (
            <section className="opening-lords" aria-label={`${scenario?.name}君主选择`}>
              <nav className="opening-lord-roster" aria-label="可选君主">
                <p className="opening-roster-caption">
                  群雄名录 <span>{lords.length} 家</span>
                </p>
                <div className="opening-lord-list">
                  {lords.map((candidate) => (
                    <button
                      key={candidate.id}
                      aria-pressed={candidate.id === lord.id}
                      className={`opening-lord-sign${candidate.id === lord.id ? ' is-selected' : ''}${candidate.name.length > 2 ? ' is-long-name' : ''}`}
                      aria-describedby={
                        candidate.id === lord.id ? 'lord-selection-hint' : undefined
                      }
                      onClick={() => {
                        if (candidate.id !== lord.id) {
                          send({ type: 'lord', lordId: candidate.id })
                          return
                        }
                        if (!scenarioId) return
                        newGame({ scenarioId, playerLordId: candidate.id, seed: Date.now() >>> 0 })
                        onStarted()
                      }}
                    >
                      <LordEmblem id={candidate.id} name={candidate.name} />
                      <span>{candidate.name}</span>
                      {candidate.id === lord.id ? (
                        <Check aria-hidden="true" size={16} />
                      ) : (
                        <ChevronRight aria-hidden="true" size={16} />
                      )}
                    </button>
                  ))}
                </div>
                <p id="lord-selection-hint" className="opening-lord-hint">
                  再点已选君主，即可启程
                </p>
              </nav>
              <div className="opening-lord-stage" key={lord.id}>
                <span className="opening-lord-watermark" aria-hidden="true">
                  {lordSurname(lord.name)}
                </span>
                <img
                  className={`opening-lord-portrait${portrait ? '' : ' is-silhouette'}`}
                  src={portrait ?? OPENING_ART.silhouette}
                  alt=""
                />
                <div className="opening-lord-name">
                  <span className="opening-lord-kicker">乱世群雄</span>
                  <h2>{lord.name}</h2>
                  <span className="opening-seal" aria-hidden="true">
                    主公
                  </span>
                </div>
                <div className="opening-lord-record">
                  <p>
                    {scenario?.startYear}年 · {scenario?.name}
                  </p>
                  <dl>
                    <div>
                      <dt>城池</dt>
                      <dd>{lord.cityCount}</dd>
                    </div>
                    <div>
                      <dt>武将</dt>
                      <dd>{lord.officerCount}</dd>
                    </div>
                  </dl>
                </div>
              </div>
              <div className="opening-lord-domain">
                <div className="opening-domain-title">
                  <span>势力分布</span>
                  <small>
                    {lord.name} · {lord.cityCount} 城
                  </small>
                </div>
                <div className="opening-domain-map">
                  <ScenarioPreviewMap preview={preview} selectedLordId={lord.id} />
                </div>
                <div className="opening-map-legend">
                  <span>
                    <i className="opening-selected-city-swatch" />
                    {lord.name}势力
                  </span>
                  <span>
                    <i />
                    其他城池
                  </span>
                </div>
              </div>
            </section>
          ) : (
            <p className="opening-empty">此时期暂无可选君主，请返回选择其他时期。</p>
          )}
        </>
      )}
    </main>
  )
}
