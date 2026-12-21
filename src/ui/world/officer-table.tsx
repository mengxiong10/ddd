import { Portrait } from '../assets/officer-portrait'
import { useGameInstance } from '../game-context'
import { Check } from 'lucide-react'
import type { GameState, Officer, OfficerId } from '../../core'
import { TROOP_LABEL, itemEffectText } from '../labels'
import { officerPortrait } from '../assets/registry'

type Common = {
  readonly game: GameState
  readonly officers: readonly Officer[]
  readonly emptyText?: string
}
type SingleProps = Common & { readonly mode: 'single'; readonly onSelect: (id: OfficerId) => void }
type MultiProps = Common & {
  readonly mode: 'multi'
  readonly selectedIds: readonly OfficerId[]
  readonly onLead: (id: OfficerId) => void
  readonly onToggle: (id: OfficerId) => void
}
type OfficerTableProps = SingleProps | MultiProps | (Common & { readonly mode: 'readonly' })

/** 一将一行；指令列表仅呈现通过校验的候选，详情名册只读。 */
export function OfficerTable(props: OfficerTableProps) {
  const { query } = useGameInstance()
  const { game, officers } = props
  const local =
    props.mode === 'multi' ||
    (props.mode === 'single' &&
      officers.every((o) => o.cityId === officers[0]?.cityId && o.lordId === game.playerLordId))
  if (!officers.length) return <p className="shanhe-empty">{props.emptyText ?? '暂无可选武将。'}</p>
  return (
    <div className="shanhe-roster" tabIndex={0} aria-label="武将名册">
      <table
        className={`shanhe-officer-table${props.mode === 'multi' ? ' is-multi' : ''}${local ? ' is-local' : ''}`}
        aria-label="武将名册"
      >
        <colgroup>
          <col className="officer-name-col" />
          {props.mode === 'multi' && <col style={{ width: 62 }} />}
          {!local && (
            <>
              <col className="officer-place-col" />
              <col className="officer-place-col" />
            </>
          )}
          <col className="officer-stat-col" />
          <col className="officer-stat-col" />
          <col className="officer-stat-col" />
          <col className="officer-stat-col" />
          <col className="officer-stat-col" />
          <col className="officer-type-col" />
          <col />
        </colgroup>
        <thead>
          <tr>
            {[
              '武将',
              ...(props.mode === 'multi' ? ['主将'] : []),
              ...(!local ? ['归属', '城市'] : []),
              '武',
              '智',
              '体力',
              '忠诚',
              '兵力',
              '兵种',
              '装备',
            ].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {officers.map((o) => {
            const eff = query.effectiveOfficer(o.id)
            const items = query.itemsOfOfficer(o.id)
            const portrait = officerPortrait(o.id)
            const selected = props.mode === 'multi' && props.selectedIds.includes(o.id)
            const selectable = props.mode !== 'readonly'
            const select = () => {
              if (props.mode === 'single') props.onSelect(o.id)
              else if (props.mode === 'multi') props.onToggle(o.id)
            }
            const name = (
              <>
                {props.mode === 'multi' && (
                  <span className="shanhe-pick-mark" aria-hidden>
                    {selected && <Check size={13} />}
                  </span>
                )}
                {portrait ? (
                  <Portrait portrait={portrait} align="bottom" />
                ) : (
                  <span className="shanhe-officer-initial" aria-hidden>
                    {o.name[0]}
                  </span>
                )}
                <span>{o.name}</span>
              </>
            )
            return (
              <tr
                key={o.id}
                data-officer-id={o.id}
                className={`${selectable ? 'is-selectable' : ''} ${selected ? 'is-selected' : ''}`}
                onClick={selectable ? select : undefined}
              >
                <th scope="row">
                  {selectable ? (
                    <button
                      type="button"
                      aria-pressed={props.mode === 'multi' ? selected : undefined}
                      onClick={(event) => {
                        event.stopPropagation()
                        select()
                      }}
                    >
                      {name}
                    </button>
                  ) : (
                    <span className="shanhe-officer-name">{name}</span>
                  )}
                </th>
                {props.mode === 'multi' && (
                  <td className="command-rank">
                    {selected &&
                      (props.selectedIds[0] === o.id ? (
                        <strong>主将</strong>
                      ) : (
                        <button
                          aria-label={`改任${o.name}为主将`}
                          onClick={(e) => {
                            e.stopPropagation()
                            props.onLead(o.id)
                          }}
                        >
                          改任
                        </button>
                      ))}
                  </td>
                )}
                {!local && (
                  <>
                    <td>{o.lordId === null ? '在野' : (game.officers[o.lordId]?.name ?? '—')}</td>
                    <td>{o.cityId === null ? '—' : (game.cities[o.cityId]?.name ?? '—')}</td>
                  </>
                )}
                <td>{eff.force}</td>
                <td>{eff.intelligence}</td>
                <td>{o.stamina}</td>
                <td>{query.officerLoyalty(o.id)}</td>
                <td>{o.troops.toLocaleString()}</td>
                <td>{TROOP_LABEL[query.effectiveTroopType(o.id)]}</td>
                <td
                  title={
                    items.map((item) => `${item.name}：${itemEffectText(item)}`).join('；') ||
                    undefined
                  }
                >
                  {items.map((item) => item.name).join('、') || '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
