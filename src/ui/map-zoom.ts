export function mapCoverScale(width: number, height: number, mapWidth: number, mapHeight: number) {
  return Math.max(width / mapWidth, height / mapHeight)
}

export function clampMapZoom(zoom: number, cover: number) {
  return Math.min(cover * 2.8, Math.max(cover, zoom))
}

export function wheelZoomFactor(deltaY: number) {
  return Math.exp(-deltaY * 0.001)
}
