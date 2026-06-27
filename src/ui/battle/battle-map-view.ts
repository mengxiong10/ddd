import { GRID_SIZE } from '../../store/selectors'

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

export interface BattleMapView {
  readonly scale: number
  readonly tx: number
  readonly ty: number
}

/** 地图边界始终覆盖 32×32 viewBox，禁止拖出后露出空白。 */
export function clampBattleView(view: BattleMapView): BattleMapView {
  const minOffset = GRID_SIZE * (1 - view.scale)
  return {
    scale: view.scale,
    tx: clamp(view.tx, minOffset, 0),
    ty: clamp(view.ty, minOffset, 0),
  }
}

/** preserveAspectRatio=meet 的实际地图边长是容器短边，平移换算必须沿用该边长。 */
export function panBattleView(
  view: BattleMapView,
  dx: number,
  dy: number,
  width: number,
  height: number
): BattleMapView {
  const renderedSize = Math.min(width, height)
  if (renderedSize <= 0) return view
  return clampBattleView({
    ...view,
    tx: view.tx + (dx * GRID_SIZE) / renderedSize,
    ty: view.ty + (dy * GRID_SIZE) / renderedSize,
  })
}

/** 以视口中心缩放，避免缩放时地图跳向左上角。 */
export function zoomBattleView(view: BattleMapView, scale: number): BattleMapView {
  const centre = GRID_SIZE / 2
  const ratio = scale / view.scale
  return clampBattleView({
    scale,
    tx: centre - (centre - view.tx) * ratio,
    ty: centre - (centre - view.ty) * ratio,
  })
}
