import { useCallback, useState } from 'react'
import type { Game } from './core'
import { GameProvider, useGameSnapshot } from './ui/game-context'
import { useFeedback } from './ui/feedback/provider'
import { ForceLandscape } from './ui/layout/force-landscape'
import { Toaster } from './ui/feedback/toaster'
import { NewGameScreen } from './ui/screens/new-game-screen'
import { BattleScreen } from './ui/battle/battle-screen'
import { shouldGateBattle } from './app-routing'
import { WorldScreen } from './ui/world/shanhe-world'
import { WorldMapProvider } from './ui/world/world-map-provider'
import { BattleTransition } from './ui/battle/battle-transition'

/**
 * 组合根（`21-main-flow-ui`）：按 SDK 快照派生当前屏——无 game→开局向导、activeBattle→战斗屏、
 * 否则→大地图屏。ForceLandscape 包裹当前屏 + 经营消息宿主；暂停态/战果 dialog 由对应屏自带。
 *
 * 战斗入场闸门：activeBattle 就位后并不立刻切到战斗屏，而是先把大地图当作背景、暂停推进——
 * 让月末非战斗报告逐条排空（暂停态），排空后挂载 Phaser，由场景播放对阵入场演出，
 * 避免战场地图无过渡突现。enteredSig 记录已入场的战斗签名（含年月），与当前战斗签名不符即重新提示。
 */
export function App({ initialGame = null }: { initialGame?: Game | null }) {
  return (
    <WorldMapProvider>
      <GameProvider initialGame={initialGame}>
        <GameApp />
      </GameProvider>
    </WorldMapProvider>
  )
}

function GameApp() {
  const game = useGameSnapshot()
  const { feedback } = useFeedback()
  const [enteredSig, setEnteredSig] = useState<string | null>(null)
  const [failedSig, setFailedSig] = useState<string | null>(null)
  const [battleAttempt, setBattleAttempt] = useState(0)
  const [onCover, setOnCover] = useState(true)

  const battle = game?.activeBattle ?? null
  // 战斗签名（目标城+攻方主将+年月）整场不变，可区分同月连续的不同战斗与跨月再战；无须离场重置。
  const battleSig =
    battle && game
      ? `${battle.targetCityId}:${battle.attackerCommanderId}:${game.year}:${game.month}`
      : null
  const feedbackPending = feedback.length > 0
  const needIntro = battle !== null && enteredSig !== battleSig
  // 闸门期只覆盖首次入场；已进入战斗后的反馈不得卸载战斗屏。
  const inBattleGate = shouldGateBattle(battle !== null, needIntro && feedbackPending)
  const entered = useCallback(() => setEnteredSig(battleSig), [battleSig])
  const failed = useCallback(() => setFailedSig(battleSig), [battleSig])

  const mountingBattle = battle !== null && !inBattleGate
  const inBattle = mountingBattle && enteredSig === battleSig
  const battleFailed = mountingBattle && failedSig === battleSig

  return (
    <ForceLandscape allowPortrait={!game && onCover}>
      <div className="relative h-full w-full">
        {!game && (
          <div className="animate-screen h-full w-full">
            <NewGameScreen
              onStarted={() => undefined}
              canCancel={false}
              onCancel={() => undefined}
              onCoverChange={setOnCover}
            />
          </div>
        )}
        {game && (
          <div
            className="absolute inset-0"
            style={{ visibility: inBattle ? 'hidden' : 'visible', opacity: inBattle ? 0 : 1 }}
            aria-hidden={inBattle}
            inert={mountingBattle}
          >
            <WorldScreen active={!inBattle} />
          </div>
        )}
        {mountingBattle && !battleFailed && (
          <div
            key={`${battleSig}:${battleAttempt}`}
            className="absolute inset-0"
            style={{ opacity: inBattle ? 1 : 0, pointerEvents: inBattle ? 'auto' : 'none' }}
            aria-hidden={!inBattle}
            inert={!inBattle}
          >
            <BattleScreen onEntered={entered} onFailed={failed} />
          </div>
        )}
        {mountingBattle && !inBattle && game && battle && (
          <BattleTransition
            game={game}
            battle={battle}
            failed={battleFailed}
            onRetry={() => {
              setEnteredSig(null)
              setFailedSig(null)
              setBattleAttempt((attempt) => attempt + 1)
            }}
          />
        )}
        <Toaster enabled={game !== null && !inBattle} />
      </div>
    </ForceLandscape>
  )
}
