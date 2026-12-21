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
  const column = EDGE + width + 24
  // 两列放不下时优先让城池留在两列之间，保持主菜单的位置稳定。
  const split = Math.max(anchor.x, viewport.width - anchor.x) < column + width + GAP
  const direction = split
    ? anchor.x >= viewport.width / 2
      ? 'right'
      : 'left'
    : anchor.x + 24 + width * 2 + GAP <= viewport.width - EDGE
      ? 'right'
      : 'left'
  const desiredX = direction === 'right' ? anchor.x + 24 : anchor.x - 24 - width
  const minX = direction === 'right' ? EDGE : EDGE + width + GAP
  const maxX =
    direction === 'right' ? viewport.width - EDGE - width * 2 - GAP : viewport.width - EDGE - width
  const x = split
    ? direction === 'right'
      ? EDGE
      : viewport.width - EDGE - width
    : Math.max(minX, Math.min(desiredX, maxX))
  const y = Math.max(EDGE, Math.min(anchor.y - 56, viewport.height - EDGE - height))
  return {
    x,
    y,
    width,
    maxHeight: Math.max(0, viewport.height - EDGE - y),
    direction,
    submenuX: split
      ? viewport.width - width - x
      : direction === 'right'
        ? x + width + GAP
        : x - width - GAP,
  }
}

/** 卷宗居中并固定顶部；城池菜单仍独立按城池位置布局。 */
export function cityPanelLayout(
  _anchor: MenuPoint,
  viewport: MenuViewport,
  size: 'compact' | 'wide' = 'compact'
) {
  const width = Math.min(size === 'wide' ? 740 : 380, Math.max(0, viewport.width - EDGE * 2))
  return {
    width,
    x: (viewport.width - width) / 2,
    y: EDGE,
    maxHeight: Math.max(0, viewport.height - EDGE * 2),
  }
}
