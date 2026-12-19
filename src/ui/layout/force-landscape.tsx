import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Maximize, RotateCw } from 'lucide-react'
import './force-landscape.css'

const isPortrait = () => window.innerHeight > window.innerWidth

// 桌面浏览器的设备模拟可能使用移动端 UA 和触摸指针，优先识别桌面平台。
function isMobileDevice() {
  const { platform, userAgent, maxTouchPoints } = navigator
  if (platform === 'MacIntel' && maxTouchPoints > 1 && /Macintosh/.test(userAgent)) return true
  if (/^(Win|Mac|Linux (x86|i[3-6]86)|X11)/i.test(platform)) return false
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)
}

/** 保留页面挂载；由设备真实横屏呈现，全屏涵盖文档内所有 Portal。 */
const FullscreenContext = createContext<() => void>(() => undefined)
export const useRequestGameFullscreen = () => useContext(FullscreenContext)

export function ForceLandscape({
  children,
  allowPortrait = false,
}: {
  readonly children: ReactNode
  readonly allowPortrait?: boolean
}) {
  const [portrait, setPortrait] = useState(isPortrait)
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const mobile = isMobileDevice()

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

  async function enterFullscreen() {
    if (!mobile || pending || document.fullscreenElement || !document.fullscreenEnabled) return
    setPending(true)
    setError('')
    try {
      await document.documentElement.requestFullscreen()
      // 部分浏览器只允许在全屏中锁定方向；失败仍可手动横置。
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (direction: 'landscape') => Promise<void>
      }
      await orientation?.lock?.('landscape').catch(() => undefined)
    } catch {
      setError('全屏切换失败，请重试。也可横置手机继续游玩。')
    } finally {
      setPending(false)
    }
  }

  const fullscreenButton = mobile && document.fullscreenEnabled && !fullscreen && (
    <button
      className="game-fullscreen-button"
      aria-label="全屏游玩"
      title="全屏游玩"
      disabled={pending}
      onClick={() => void enterFullscreen()}
    >
      <Maximize size={20} />
    </button>
  )

  return (
    <FullscreenContext.Provider
      value={() => {
        if (window.matchMedia('(pointer: coarse)').matches) void enterFullscreen()
      }}
    >
      <div className="game-viewport">
        <div
          className="game-viewport-content"
          inert={portrait && !allowPortrait}
          aria-hidden={portrait && !allowPortrait}
        >
          {children}
        </div>
        {(!portrait || allowPortrait) && fullscreenButton}
        {(!portrait || allowPortrait) && error && (
          <p className="game-fullscreen-error" role="status">
            {error}
          </p>
        )}
      </div>
      {portrait &&
        !allowPortrait &&
        createPortal(
          <div className="game-orientation" role="dialog" aria-modal="true" aria-label="请横置手机">
            <RotateCw size={40} aria-hidden="true" />
            <h1>请横置手机</h1>
            <p>横屏展开山河，继续当前页面</p>
            {mobile && document.fullscreenEnabled && <p>点击右侧全屏，获得更大游玩空间</p>}
            {fullscreenButton}
            {error && <p role="status">{error}</p>}
          </div>,
          document.body
        )}
    </FullscreenContext.Provider>
  )
}
