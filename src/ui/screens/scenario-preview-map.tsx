import type { OfficerId, ScenarioPreview } from '../../store/selectors'
import { factionColor } from '../faction-color'

const X_STEP = 20
const Y_STEP = 16
const CITY_SIZE = 5.2
const LABEL_FONT_SIZE = 3.35
const LABEL_GAP = 1.2
const SELECTED_SIZE = 7.2

interface Box {
  readonly id?: number
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
}

function unionBox(boxes: readonly Box[]): Box {
  return {
    x1: Math.min(...boxes.map((b) => b.x1)),
    y1: Math.min(...boxes.map((b) => b.y1)),
    x2: Math.max(...boxes.map((b) => b.x2)),
    y2: Math.max(...boxes.map((b) => b.y2)),
  }
}

/**
 * 选君主预览地图（`21-main-flow-ui`）：极简只读 SVG——城池 <rect> 正方形 + 邻接 <line>，
 * 唯一目的=看清势力范围。与经营大地图不共用、刻意简单。选中君主辖城脉冲高亮。
 */
export function ScenarioPreviewMap({
  preview,
  selectedLordId,
}: {
  readonly preview: ScenarioPreview
  readonly selectedLordId: OfficerId | null
}) {
  const minX = Math.min(...preview.cities.map((c) => c.x))
  const minY = Math.min(...preview.cities.map((c) => c.y))
  const cx = (x: number) => (x - minX) * X_STEP
  const cy = (y: number) => (y - minY) * Y_STEP
  const byId = new Map(preview.cities.map((c) => [c.id, c]))
  const base = selectedLordId ?? -1
  const labelY = (y: number) => cy(y) + CITY_SIZE / 2 + LABEL_GAP + LABEL_FONT_SIZE / 2
  const labelBox = (c: (typeof preview.cities)[number]): Box => {
    const textWidth = Array.from(c.name).length * LABEL_FONT_SIZE
    const x = cx(c.x)
    const y = labelY(c.y)
    return {
      x1: x - textWidth / 2,
      y1: y - LABEL_FONT_SIZE / 2,
      x2: x + textWidth / 2,
      y2: y + LABEL_FONT_SIZE / 2,
    }
  }
  const cityRects: Box[] = preview.cities.map((c) => ({
    id: c.id,
    x1: cx(c.x) - SELECTED_SIZE / 2,
    y1: cy(c.y) - SELECTED_SIZE / 2,
    x2: cx(c.x) + SELECTED_SIZE / 2,
    y2: cy(c.y) + SELECTED_SIZE / 2,
  }))
  const labelRects = preview.cities.map(labelBox)
  const view = unionBox([...cityRects, ...labelRects])

  return (
    <svg
      viewBox={`${view.x1} ${view.y1} ${view.x2 - view.x1} ${view.y2 - view.y1}`}
      className="h-full w-full"
      role="img"
      aria-label="势力分布预览"
    >
      <g stroke="var(--color-map-line)" strokeOpacity={0.42} strokeWidth={0.42}>
        {preview.adjacency.map(([a, b]) => {
          const ca = byId.get(a)
          const cb = byId.get(b)
          if (!ca || !cb || a >= b) return null
          return <line key={`${a}-${b}`} x1={cx(ca.x)} y1={cy(ca.y)} x2={cx(cb.x)} y2={cy(cb.y)} />
        })}
      </g>
      {preview.cities.map((c) => {
        const selected = c.lordId !== null && c.lordId === selectedLordId
        const size = CITY_SIZE
        const x = cx(c.x) - size / 2
        const y = cy(c.y) - size / 2
        return (
          <g key={c.id}>
            <rect
              x={x}
              y={y}
              width={size}
              height={size}
              rx={1.4}
              fill={factionColor(c.lordId, base)}
              stroke={selected ? 'var(--color-paper-surface-strong)' : 'var(--color-map-label)'}
              strokeOpacity={selected ? 1 : 0.32}
              strokeWidth={selected ? 0.9 : 0.36}
            />
            <text
              x={cx(c.x)}
              y={labelY(c.y)}
              fontSize={LABEL_FONT_SIZE}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="var(--color-map-label)"
              fillOpacity={0.82}
              // stroke="var(--color-paper-surface)"
              // strokeWidth={1.8}
              paintOrder="stroke"
            >
              {c.name}
            </text>
          </g>
        )
      })}
      <g pointerEvents="none">
        {preview.cities.map((c) => {
          const selected = c.lordId !== null && c.lordId === selectedLordId
          if (!selected) return null
          return (
            <rect
              key={c.id}
              x={cx(c.x) - SELECTED_SIZE / 2}
              y={cy(c.y) - SELECTED_SIZE / 2}
              width={SELECTED_SIZE}
              height={SELECTED_SIZE}
              rx={1.7}
              fill="var(--color-vermilion)"
              fillOpacity={0.08}
              stroke="var(--color-vermilion)"
              strokeOpacity={0.78}
              strokeWidth={0.9}
              className="animate-pulse"
            />
          )
        })}
      </g>
    </svg>
  )
}
