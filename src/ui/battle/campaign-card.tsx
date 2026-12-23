import type { ReactNode } from 'react'
import { BATTLE_ART } from '../assets/registry'

/** 出征、速算战果和战场载入共用的军情画面。 */
export function CampaignCard({
  city,
  subtitle,
  artwork,
  children,
}: {
  readonly city: string
  readonly subtitle: string
  readonly artwork?: ReactNode
  readonly children?: ReactNode
}) {
  return (
    <section
      role="status"
      aria-live="polite"
      className="campaign-card flex max-w-[95%] flex-col items-center gap-2 border-2 border-[#b79a5d] bg-[#f0e1bc] px-2 py-3 text-center text-[#354f43] shadow-lg"
      style={{ width: 'min(580px, 92vw, max(180px, calc(150dvh - 195px)))' }}
    >
      <p className="font-display text-2xl font-semibold sm:text-3xl">{city}之战</p>
      {artwork ?? (
        <img src={BATTLE_ART.attackIntro} alt="" className="aspect-[3/2] w-full object-cover" />
      )}
      <p className="text-sm text-[#705b3c]">{subtitle}</p>
      {children}
    </section>
  )
}
