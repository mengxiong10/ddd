import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Maximize, Minimize, RotateCw } from 'lucide-react'
import './force-landscape.css'

const isPortrait = () => window.innerHeight > window.innerWidth

/** 保留页面挂载；由设备真实横屏呈现，全屏涵盖文档内所有 Portal。 */
export function ForceLandscape({ children }: { readonly children: ReactNode }) {
  const [portrait, setPortrait] = useState(isPortrait)
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onResize = () => setPortrait(isPortrait())
    const onFullscreen = () => {
      setFullscreen(!!document.fullscreenElement)
      setError('')
    }
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [])

  async function toggleFullscreen() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      if (document.fullscreenElement) {
        screen.orientation?.unlock()
        await document.exitFullscreen()
      } else {
        await document.documentElement.requestFullscreen()
        // 部分浏览器只允许在全屏中锁定方向；失败仍可手动横置。
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (direction: 'landscape') => Promise<void>
        }
        await orientation?.lock?.('landscape').catch(() => undefined)
      }
    } catch {
      setError('全屏切换失败，请重试。也可横置手机继续游玩。')
    } finally {
      setPending(false)
    }
  }

  const fullscreenButton = document.fullscreenEnabled && (
    <button
      className="game-fullscreen-button"
      aria-label={fullscreen ? '退出全屏' : '全屏游玩'}
      title={fullscreen ? '退出全屏' : '全屏游玩'}
      disabled={pending}
      onClick={() => void toggleFullscreen()}
    >
      {fullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
    </button>
  )

  return (
    <>
      <div className="game-viewport">
        <div className="game-viewport-content" inert={portrait} aria-hidden={portrait}>
          {children}
        </div>
        {!portrait && fullscreenButton}
        {!portrait && error && (
          <p className="game-fullscreen-error" role="status">
            {error}
          </p>
        )}
      </div>
      {portrait &&
        createPortal(
          <div className="game-orientation" role="dialog" aria-modal="true" aria-label="请横置手机">
            <RotateCw size={40} aria-hidden="true" />
            <h1>请横置手机</h1>
            <p>横屏展开山河，继续当前页面</p>
            {document.fullscreenEnabled && <p>点击右侧全屏，获得更大游玩空间</p>}
            {fullscreenButton}
            {error && <p role="status">{error}</p>}
          </div>,
          document.body
        )}
    </>
  )
}
