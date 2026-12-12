/** 所有坐标均为地图 host 内 CSS 像素；React 与 Phaser 使用同一未旋转容器。 */
export interface MenuPoint {
  readonly x: number
  readonly y: number
}
export interface MenuViewport {
  readonly width: number
  readonly height: number
}

const EDGE = 12
const GAP = 6

/** 为两列一起预留空间，根菜单与子菜单都在安全区内。短屏由菜单内部滚动。 */
export function cityMenuLayout(anchor: MenuPoint, viewport: MenuViewport) {
  const width = Math.min(192, Math.max(0, (viewport.width - EDGE * 2 - GAP) / 2))
  const availableHeight = Math.max(0, viewport.height - EDGE * 2)
  const height = Math.min(356, availableHeight)
  const direction = anchor.x + 24 + width * 2 + GAP <= viewport.width - EDGE ? 'right' : 'left'
  const desiredX = direction === 'right' ? anchor.x + 24 : anchor.x - 24 - width
  const minX = direction === 'right' ? EDGE : EDGE + width + GAP
  const maxX =
    direction === 'right' ? viewport.width - EDGE - width * 2 - GAP : viewport.width - EDGE - width
  const x = Math.max(minX, Math.min(desiredX, maxX))
  const y = Math.max(EDGE, Math.min(anchor.y - 56, viewport.height - EDGE - height))
  return {
    x,
    y,
    width,
    maxHeight: Math.max(0, viewport.height - EDGE - y),
    direction,
    submenuX: direction === 'right' ? x + width + GAP : x - width - GAP,
  }
}

/** 选将/输入浮层保持靠近来源城；宽屏不强制跑到固定右侧。 */
export function cityPanelLayout(
  anchor: MenuPoint,
  viewport: MenuViewport,
  size: 'compact' | 'wide' = 'compact'
) {
  const width = Math.min(size === 'wide' ? 820 : 380, Math.max(0, viewport.width - EDGE * 2))
  const desiredX =
    anchor.x + 24 + width <= viewport.width - EDGE ? anchor.x + 24 : anchor.x - 24 - width
  return {
    width,
    x: Math.max(EDGE, Math.min(desiredX, viewport.width - width - EDGE)),
    y: EDGE,
    maxHeight: Math.max(0, viewport.height - EDGE * 2),
  }
}
