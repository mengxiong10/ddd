import type { CityId, GameState } from '../../store/selectors'
import { isPlayerFaction } from '../faction-color'
import { cn } from '@/lib/utils'

const COLS = 12
const ROWS = 9
const LAYER_LEFT = 4
const LAYER_TOP = 14
const LAYER_WIDTH = 72
const LAYER_HEIGHT = 76

function nodePosition(x: number, y: number): { left: string; top: string; sx: number; sy: number } {
  const sx = LAYER_LEFT + ((x + 0.5) / COLS) * LAYER_WIDTH
  const sy = LAYER_TOP + ((y + 0.5) / ROWS) * LAYER_HEIGHT
  return { left: `${sx}%`, top: `${sy}%`, sx, sy }
}

function cityIcon(mine: boolean, empty: boolean): string {
  if (mine) return '/art/world/city-player.png'
  if (empty) return '/art/world/city-empty.png'
  return '/art/world/city-enemy.png'
}

function cityTone(mine: boolean, empty: boolean): { label: string; border: string; inset: string } {
  if (mine)
    return {
      label: 'bg-vermilion/88',
      border: 'hsl(38 68% 72%)',
      inset: 'hsl(8 62% 48%)',
    }
  if (empty)
    return {
      label: 'bg-ink-soft/78',
      border: 'hsl(35 8% 60%)',
      inset: 'hsl(35 8% 62%)',
    }
  return {
    label: 'bg-[#233f5f]/88',
    border: 'hsl(207 34% 65%)',
    inset: 'hsl(207 52% 38%)',
  }
}

function routePath(a: { sx: number; sy: number }, b: { sx: number; sy: number }): string {
  const dx = b.sx - a.sx
  const dy = b.sy - a.sy
  const distance = Math.hypot(dx, dy) || 1
  const bend = Math.min(4.2, Math.max(1.2, distance * 0.12))
  const nx = (-dy / distance) * bend
  const ny = (dx / distance) * bend
  const mx = (a.sx + b.sx) / 2 + nx
  const my = (a.sy + b.sy) / 2 + ny
  return `M ${a.sx} ${a.sy} Q ${mx} ${my} ${b.sx} ${b.sy}`
}

/**
 * 经营大地图（最终视觉打磨）：真实水墨底图铺满全屏，城池/路线作为 UI 图层叠加。
 * 城池仍读取 `City.x/y` 的 12×9 世界网格，不改数据模型；视觉上把该网格投影到底图左中部。
 */
export function WorldMap({
  game,
  selectedCityId,
  highlightCityIds,
  selectableCityIds,
  onSelectCity,
}: {
  readonly game: GameState
  readonly selectedCityId: CityId | null
  readonly highlightCityIds?: readonly CityId[]
  readonly selectableCityIds?: readonly CityId[]
  readonly onSelectCity: (id: CityId) => void
}) {
  const cities = Object.values(game.cities)
  const highlight = new Set(highlightCityIds ?? [])
  const selectable = selectableCityIds ? new Set(selectableCityIds) : null
  const selectedNeighbors = new Set(
    selectedCityId !== null ? (game.adjacency[selectedCityId] ?? []) : []
  )

  return (
    <div className="relative h-full w-full overflow-hidden bg-stone-900 [--city-icon:clamp(1.7rem,min(4.8vw,7.2vh),2.55rem)] [--city-label:clamp(0.6rem,min(1.35vw,2.25vh),0.78rem)]">
      <div
        aria-hidden
        className="absolute inset-0 bg-cover bg-left"
        style={{ backgroundImage: "url('/art/world/map-bg.webp')" }}
      />
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_42%_46%,transparent_0%,transparent_45%,hsl(28_28%_16%/0.16)_100%),linear-gradient(90deg,hsl(40_24%_92%/0.06),hsl(28_26%_16%/0.16))]"
      />
      <div className="absolute inset-0">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          aria-hidden
        >
          {Object.entries(game.adjacency).flatMap(([a, neighbors]) =>
            neighbors.map((b) => {
              const ai = Number(a)
              if (ai >= b) return null
              const ca = game.cities[ai]
              const cb = game.cities[b]
              if (!ca || !cb) return null
              const active =
                selectedCityId !== null &&
                (ai === selectedCityId ||
                  b === selectedCityId ||
                  (selectedNeighbors.has(ai) && selectedNeighbors.has(b)))
              const onSel = ai === selectedCityId || b === selectedCityId
              const aPos = nodePosition(ca.x, ca.y)
              const bPos = nodePosition(cb.x, cb.y)
              const path = routePath(aPos, bPos)
              return (
                <path
                  key={`${ai}-${b}`}
                  d={path}
                  fill="none"
                  stroke={onSel ? 'hsl(42 82% 92%)' : 'hsl(38 70% 82%)'}
                  strokeOpacity={active ? 1 : 0.9}
                  strokeWidth={onSel ? 1 : 0.8}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )
            })
          )}
        </svg>

        {cities.map((c) => {
          const selected = c.id === selectedCityId
          const mine = isPlayerFaction(c.lordId, game.playerLordId)
          const pulse = highlight.has(c.id)
          const disabled = selectable !== null && !selectable.has(c.id)
          const empty = c.lordId === null
          const pos = nodePosition(c.x, c.y)
          const tone = cityTone(mine, empty)
          return (
            <button
              key={c.id}
              onClick={() => onSelectCity(c.id)}
              aria-label={c.name}
              disabled={disabled}
              className={cn(
                'group absolute z-10 flex min-h-12 min-w-12 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center transition-transform duration-150 active:scale-95',
                selected && 'z-30 scale-110',
                pulse && 'z-30 animate-pulse',
                disabled && 'cursor-not-allowed opacity-45 active:scale-100'
              )}
              style={{ left: pos.left, top: pos.top }}
            >
              <span
                className="relative flex items-center justify-center"
                style={{ width: 'var(--city-icon)', height: 'var(--city-icon)' }}
              >
                <span
                  aria-hidden
                  className={cn(
                    'absolute inset-0 rounded-full opacity-0 blur-md transition-opacity',
                    (selected || pulse) && 'opacity-90',
                    mine ? 'bg-gold' : empty ? 'bg-white/70' : 'bg-vermilion'
                  )}
                />
                <img
                  src={cityIcon(mine, empty)}
                  alt=""
                  className="relative size-full object-contain drop-shadow-[0_3px_3px_hsl(28_28%_16%/0.38)]"
                  draggable={false}
                />
              </span>
              <span
                className={cn(
                  'mt-0.5 whitespace-nowrap rounded-[4px] border px-1.5 py-0.5 font-display text-[11px] font-bold leading-none text-white shadow-[0_2px_4px_hsl(28_28%_16%/0.28)] backdrop-blur-[1px]',
                  selected && 'ring-1 ring-gold',
                  tone.label
                )}
                style={{
                  fontSize: 'var(--city-label)',
                  borderColor: tone.border,
                  boxShadow: `0 2px 4px hsl(28 28% 16% / 0.28), inset 3px 0 0 ${tone.inset}`,
                }}
              >
                {c.name}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
