import { Portrait } from './assets/officer-portrait'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Game } from '../core'
import { listSaves, loadGame, saveGame, type SaveEntry, type SaveError } from '../saves'
import { officerPortrait, SHANHE_ART } from './assets/registry'
import { Dialog, DialogContent, DialogTitle } from './components/ui/dialog'
import { useGameLifecycle } from './game-context'
import { useWorldMap } from './world/world-map-provider'
import './save-dialog.css'

const ERROR_TEXT: Record<SaveError, string> = {
  unavailable: '无法访问或写入本地存档，请检查浏览器存储空间与权限后重试。',
  corrupt: '存档已损坏，无法读取。可在经营页覆盖此位置。',
  incompatible: '存档格式与当前版本不兼容，无法读取。',
  'not-ready': '请在正常经营且消息播放完毕后保存。',
  empty: '此位置暂无存档。',
  changed: '此存档位已在其他页面发生变化，请核对后重新选择。',
}
const SLOT_NAMES = { 1: '存档一', 2: '存档二', 3: '存档三' }
const paperStyle = { '--save-paper': `url('${SHANHE_ART.scroll}')` } as CSSProperties
const displayTime = (value: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))

/** Client-only save UI. Its state contains summaries/confirmation, never a running game copy. */
export function SaveDialog({
  mode,
  game,
  feedbackPending = false,
  onClose,
}: {
  mode: 'save' | 'load'
  game?: Game
  feedbackPending?: boolean
  onClose(): void
}) {
  const lifecycle = useGameLifecycle()
  const worldMap = useWorldMap()
  const loadRequest = useRef(0)
  useEffect(
    () => () => {
      loadRequest.current++
    },
    []
  )
  const [entries, setEntries] = useState(listSaves)
  const [confirm, setConfirm] = useState<SaveEntry | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)
  const title = confirm ? '覆盖存档' : mode === 'save' ? '保存游戏' : '恢复游戏'

  useEffect(() => {
    const refresh = () => {
      setEntries(listSaves())
      setConfirm(null)
      setMessage('')
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  function write(entry: SaveEntry) {
    if (!game) return
    const result = saveGame(entry.slot, game, entry.token, feedbackPending)
    setConfirm(null)
    setEntries(listSaves())
    setError(!result.ok)
    setMessage(result.ok ? `已保存至${SLOT_NAMES[entry.slot]}。` : ERROR_TEXT[result.error])
  }

  async function choose(entry: SaveEntry) {
    setMessage('')
    if (mode === 'save') {
      if (entry.status === 'empty') write(entry)
      else setConfirm(entry)
      return
    }
    const request = ++loadRequest.current
    const result = loadGame(entry.slot)
    if (!result.ok) {
      setEntries(listSaves())
      setError(true)
      setMessage(ERROR_TEXT[result.error])
      return
    }
    const snapshot = result.value.getSnapshot()
    const ready = await worldMap.prepare({
      game: snapshot,
      selectedCityId:
        snapshot.officers[snapshot.playerLordId]?.cityId ??
        result.value.query.playerCities()[0]?.id ??
        null,
      targetCityIds: null,
    })
    if (request !== loadRequest.current) return
    if (ready) lifecycle.loadGame(result.value)
    else {
      setError(true)
      setMessage('地图素材加载失败，请刷新重试。')
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className={`save-paper${mode === 'save' ? ' save-paper--world' : ''}`}
        overlayClassName="save-overlay"
        style={paperStyle}
        aria-describedby="save-description"
      >
        <DialogTitle>{title}</DialogTitle>
        {confirm ? (
          <>
            <p id="save-description" className="save-confirm-text">
              是否覆盖{SLOT_NAMES[confirm.slot]}？<br />
              {confirm.status === 'saved' &&
                `${confirm.lordName} · ${confirm.year}年 ${confirm.month}月`}
              {confirm.status === 'invalid' && '此位置已有无法读取的存档。'}
              <span>原存档将被当前进度替换。</span>
            </p>
            <div className="save-actions">
              <button className="save-button" onClick={() => setConfirm(null)}>
                取消
              </button>
              <button className="save-button save-button--primary" onClick={() => write(confirm)}>
                确认覆盖
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="save-list">
              {entries.map((entry) => {
                const portrait = entry.status === 'saved' ? officerPortrait(entry.lordId) : null
                const disabled =
                  (entry.status === 'invalid' && entry.error === 'unavailable') ||
                  (mode === 'load' && entry.status !== 'saved')
                return (
                  <section
                    className={`save-slot save-slot--${entry.status}`}
                    key={entry.slot}
                    aria-label={SLOT_NAMES[entry.slot]}
                  >
                    <div className="save-portrait" aria-hidden="true">
                      {portrait ? <Portrait portrait={portrait} /> : <span>卷</span>}
                    </div>
                    <div className="save-summary">
                      <div>
                        <strong>{SLOT_NAMES[entry.slot]}</strong>
                        {entry.status === 'saved' ? (
                          <>
                            <b>{entry.lordName}</b>
                            <span>
                              {entry.year}年 {entry.month}月
                            </span>
                          </>
                        ) : (
                          <span>
                            {entry.status === 'empty'
                              ? '暂无存档'
                              : entry.error === 'incompatible'
                                ? '版本不兼容'
                                : entry.error === 'unavailable'
                                  ? '存储不可用'
                                  : '存档损坏'}
                          </span>
                        )}
                      </div>
                      {entry.status === 'saved' && (
                        <time dateTime={entry.savedAt}>保存于 {displayTime(entry.savedAt)}</time>
                      )}
                      {entry.status === 'invalid' && <small>{ERROR_TEXT[entry.error]}</small>}
                    </div>
                    <button
                      className={`save-button${mode === 'save' && entry.status === 'empty' ? ' save-button--primary' : ''}`}
                      disabled={disabled}
                      onClick={() => choose(entry)}
                      aria-label={`${mode === 'load' ? '读取' : entry.status === 'empty' ? '保存到' : '覆盖'}${SLOT_NAMES[entry.slot]}`}
                    >
                      {mode === 'load' ? '读取' : entry.status === 'empty' ? '保存' : '覆盖'}
                    </button>
                  </section>
                )
              })}
            </div>
            <p id="save-description" className="save-hint">
              {mode === 'save' ? '选择一个位置保存当前进度' : '选择存档，续写山河征途'}
            </p>
          </>
        )}
        {message && (
          <p
            role={error ? 'alert' : 'status'}
            className={error ? 'save-result save-result--error' : 'save-result'}
          >
            {message}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function EndGameDialog({ onClose }: { onClose(): void }) {
  const { endGame } = useGameLifecycle()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="save-paper save-paper--world save-paper--confirm"
        overlayClassName="save-overlay"
        style={paperStyle}
        aria-describedby="end-game-description"
      >
        <DialogTitle>结束游戏</DialogTitle>
        <p id="end-game-description" className="save-confirm-text">
          未保存的进度将丢失。
          <br />
          是否结束游戏并返回首页？
        </p>
        <div className="save-actions">
          <button className="save-button" onClick={onClose} autoFocus>
            继续游戏
          </button>
          <button className="save-button save-button--primary" onClick={endGame}>
            结束游戏
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
