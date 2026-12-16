import type { ReadonlyGameState } from '../../core'
import { Portrait } from '../assets/officer-portrait'
import { officerPortrait } from '../assets/registry'

/** 战场载入期间保留经营地图，展示本次交战的城池和主将。 */
export function BattleTransition({
  game,
  battle,
  failed,
  onRetry,
}: {
  readonly game: ReadonlyGameState
  readonly battle: NonNullable<ReadonlyGameState['activeBattle']>
  readonly failed: boolean
  readonly onRetry: () => void
}) {
  const city = game.cities[battle.targetCityId]?.name ?? ''
  const commanderId =
    battle.mode === 'attack' ? battle.attackerCommanderId : battle.defenderCommanderId
  const commander = game.officers[commanderId]
  const portrait = officerPortrait(commanderId)

  return (
    <div
      className="pointer-events-none absolute z-30"
      style={{
        top: 'calc(var(--game-safe-top) + 12px)',
        left: 'calc(var(--game-safe-left) + 12px)',
        right: 'calc(var(--game-safe-right) + 12px)',
      }}
    >
      <section
        role={failed ? 'alert' : 'status'}
        aria-live="polite"
        className="pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-3 border-2 border-[#b79a5d] bg-[#f0e1bc] px-3 py-2 text-[#354f43] shadow-lg"
      >
        {portrait && <Portrait portrait={portrait} className="h-14 w-14 shrink-0" />}
        <div className="min-w-0">
          <p className="font-display text-lg font-semibold">
            {battle.mode === 'attack' ? '我方进攻' : '我方防守'} {city}
          </p>
          <p className="text-sm text-[#705b3c]">
            {commander?.name ?? '主将'} · {failed ? '战场加载失败' : '战场准备中'}
          </p>
        </div>
        {failed && (
          <button
            className="min-h-11 border border-[#b79a5d] bg-[#873c2e] px-3 text-[#f8ecc6]"
            onClick={onRetry}
          >
            重试
          </button>
        )}
      </section>
    </div>
  )
}
