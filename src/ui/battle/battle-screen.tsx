import { useEffect, useRef } from 'react'
import { useGameInstance } from '../game-context'
import { useFeedback } from '../feedback/provider'
import { createBattleScene } from './battle-scene'

/** React 只挂载 Phaser；全部战斗显示、输入与提示均在场景内。 */
export function BattleScreen({
  onEntered,
  onFailed,
}: {
  readonly onEntered: () => void
  readonly onFailed: () => void
}) {
  const game = useGameInstance()
  const { dispatch } = useFeedback()
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!host.current) return
    let active = true
    let failed = false
    const fail = () => {
      if (!active || failed) return
      failed = true
      onFailed()
    }
    try {
      const view = createBattleScene(host.current, game, dispatch, fail, () => {
        if (active && !failed) onEntered()
      })
      return () => {
        active = false
        view.destroy()
      }
    } catch {
      const timer = window.setTimeout(fail, 0)
      return () => {
        active = false
        window.clearTimeout(timer)
      }
    }
  }, [game, dispatch, onEntered, onFailed])
  return (
    <main
      className="relative h-full w-full overflow-hidden"
      aria-label="水墨战斗"
      style={{ touchAction: 'none', background: '#eee5ce' }}
    >
      <div ref={host} className="absolute inset-0" />
    </main>
  )
}
