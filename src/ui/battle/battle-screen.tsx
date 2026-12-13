import { useEffect, useRef, useState } from 'react'
import { useGameInstance } from '../game-context'
import { useFeedback } from '../feedback/provider'
import { createBattleScene } from './battle-scene'

/** React 只挂载 Phaser；全部战斗显示、输入与提示均在场景内。 */
export function BattleScreen({ onEntered }: { readonly onEntered: () => void }) {
  const game = useGameInstance()
  const { dispatch } = useFeedback()
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(onEntered, [onEntered])
  useEffect(() => {
    if (!host.current) return
    try {
      const view = createBattleScene(host.current, game, dispatch, () => setFailed(true))
      return () => view.destroy()
    } catch {
      const timer = window.setTimeout(() => setFailed(true), 0)
      return () => window.clearTimeout(timer)
    }
  }, [game, dispatch])
  return (
    <main
      className="relative h-full w-full overflow-hidden"
      aria-label="水墨战斗"
      style={{ touchAction: 'none', background: '#eee5ce' }}
    >
      <div ref={host} className="absolute inset-0" />
      {failed && (
        <div
          role="alert"
          className="absolute inset-0 grid place-content-center bg-card text-center"
        >
          <p>战场素材加载失败</p>
          <button onClick={() => window.location.reload()}>重新加载</button>
        </div>
      )}
    </main>
  )
}
