import type { ReadonlyGameState } from '../../core'
import { Portrait } from '../assets/officer-portrait'
import { officerPortrait } from '../assets/registry'
import { CampaignCard } from './campaign-card'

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
      className="absolute inset-0 z-30 grid place-items-center bg-[#201b14]/45"
      style={{
        paddingTop: 'var(--game-safe-top)',
        paddingBottom: 'var(--game-safe-bottom)',
        paddingLeft: 'var(--game-safe-left)',
        paddingRight: 'var(--game-safe-right)',
      }}
    >
      <CampaignCard
        city={city}
        subtitle={`${battle.mode === 'attack' ? '我方进攻' : '我方防守'} · ${commander?.name ?? '主将'} · ${failed ? '战场加载失败' : '战场准备中'}`}
        artwork={
          battle.mode !== 'attack' && portrait ? (
            <Portrait portrait={portrait} className="h-14 w-14 shrink-0" />
          ) : undefined
        }
      >
        {failed && (
          <button
            className="min-h-11 border border-[#b79a5d] bg-[#873c2e] px-3 text-[#f8ecc6]"
            onClick={onRetry}
          >
            重试
          </button>
        )}
      </CampaignCard>
    </div>
  )
}
