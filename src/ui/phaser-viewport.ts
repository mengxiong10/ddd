import Phaser from 'phaser'

const safeAreas = new WeakMap<Phaser.Game, string>()

/** Phaser 4: backing pixels are independent of CSS layout and touch distances. */
export function canvasScale(host: HTMLElement) {
  const density = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
  return {
    mode: Phaser.Scale.NONE,
    width: Math.round(host.clientWidth * density),
    height: Math.round(host.clientHeight * density),
    zoom: 1 / density,
  }
}

export function syncCanvasSize(game: Phaser.Game, host: HTMLElement) {
  const next = canvasScale(host)
  if (!next.width || !next.height) return
  const densityChanged = game.scale.zoom !== next.zoom
  const safeArea = JSON.stringify(gameSafeArea())
  const safeAreaChanged = safeAreas.get(game) !== safeArea
  safeAreas.set(game, safeArea)
  game.scale.zoom = next.zoom
  // resize() leaves the old CSS size untouched when zoom returns to 1.
  Object.assign(game.canvas.style, {
    width: `${host.clientWidth}px`,
    height: `${host.clientHeight}px`,
  })
  if (game.scale.width !== next.width || game.scale.height !== next.height)
    game.scale.resize(next.width, next.height)
  else if (densityChanged || safeAreaChanged) game.scale.refresh()
  game.scale.updateBounds()
}

export function canvasSize(scene: Phaser.Scene) {
  return {
    width: scene.scale.width * scene.scale.zoom,
    height: scene.scale.height * scene.scale.zoom,
  }
}

export function canvasPoint(scene: Phaser.Scene, point: { x: number; y: number }) {
  return { x: point.x * scene.scale.zoom, y: point.y * scene.scale.zoom }
}

export function gameSafeArea() {
  const style = getComputedStyle(document.documentElement)
  const inset = (edge: string) => parseFloat(style.getPropertyValue(`--game-safe-${edge}`)) || 0
  return { left: inset('left'), right: inset('right'), top: inset('top'), bottom: inset('bottom') }
}
