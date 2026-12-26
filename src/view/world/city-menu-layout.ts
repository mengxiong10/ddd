/** 坐标使用地图场景的逻辑像素。 */
export interface MenuPoint {
  readonly x: number
  readonly y: number
}
export interface MenuViewport {
  readonly width: number
  readonly height: number
}

const EDGE = 12

/** 分类和指令共用一个面板，切换分类时不移动。优先留出城池位置。 */
export function cityMenuLayout(anchor: MenuPoint, viewport: MenuViewport, owned: boolean) {
  const width = Math.min(owned ? 366 : 216, Math.max(0, viewport.width - EDGE * 2))
  const maxHeight = Math.min(376, Math.max(0, viewport.height - EDGE * 2))
  const row = Math.min(viewport.height < 550 ? 44 : 50, (maxHeight - 64) / 5)
  const height = owned ? row * 5 + 64 : 132
  const right = viewport.width - EDGE - width
  const desired =
    anchor.x + 32 <= right || anchor.x < viewport.width / 2 ? anchor.x + 32 : anchor.x - 32 - width
  return {
    width,
    maxHeight,
    height,
    row,
    x: Math.max(EDGE, Math.min(desired, right)),
    y: Math.max(EDGE, Math.min(anchor.y - 64, viewport.height - EDGE - height)),
  }
}

/** 名册与城池卷宗按安全区固定高度，紧凑表单随内容调整。 */
export function cityPanelLayout(viewport: MenuViewport, wide: boolean) {
  const maxHeight = Math.max(0, viewport.height - EDGE * 2)
  return {
    width: Math.min(wide ? 760 : 530, Math.max(0, viewport.width - EDGE * 2)),
    maxHeight,
    ...(wide ? { height: Math.min(680, maxHeight) } : {}),
  }
}
