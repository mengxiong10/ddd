import type { Application } from 'pixi.js'

/** Keep the entire application in landscape coordinates, including the cover. */
export function mountViewport(
  app: Application,
  onResize: (width: number, height: number) => void
): () => void {
  const canvas = app.canvas
  const originalStyle = canvas.getAttribute('style')
  const events = app.renderer.events
  const originalMap = events.mapPositionToPoint
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
  document.body.append(probe)
  let rotated = false
  let width = 1
  let height = 1
  let disposed = false
  const resize = () => {
    if (disposed) return
    const screenWidth = window.innerWidth
    const screenHeight = window.innerHeight
    const style = getComputedStyle(probe)
    const inset = (value: string) => Number.parseFloat(value) || 0
    const left = inset(style.paddingLeft)
    const top = inset(style.paddingTop)
    const availableWidth = Math.max(1, screenWidth - left - inset(style.paddingRight))
    const availableHeight = Math.max(1, screenHeight - top - inset(style.paddingBottom))
    const wasRotated = rotated,
      oldWidth = width,
      oldHeight = height
    rotated = screenHeight > screenWidth
    const cssWidth = rotated ? availableHeight : availableWidth
    const cssHeight = rotated ? availableWidth : availableHeight
    // Keep the densest command form usable in short mobile browser windows.
    const scale = Math.min(1, cssWidth / 680, cssHeight / 370)
    width = cssWidth / scale
    height = cssHeight / scale
    // Match backing pixels to the available CSS area at the device pixel ratio.
    const resolution = (window.devicePixelRatio || 1) * scale
    const needsResize =
      oldWidth !== width ||
      oldHeight !== height ||
      rotated !== wasRotated ||
      app.renderer.resolution !== resolution
    if (needsResize) app.renderer.resize(width, height, resolution)
    Object.assign(canvas.style, {
      position: 'fixed',
      display: 'block',
      touchAction: 'none',
      left: `${left + (rotated ? availableWidth : 0)}px`,
      top: `${top}px`,
      width: `${cssWidth}px`,
      height: `${cssHeight}px`,
      transformOrigin: '0 0',
      transform: rotated ? 'rotate(90deg)' : 'none',
    })
    if (needsResize) onResize(width, height)
  }
  events.mapPositionToPoint = (point, x, y) => {
    const rect = canvas.getBoundingClientRect()
    if (rotated) {
      point.x = ((y - rect.top) * width) / rect.height
      point.y = ((rect.right - x) * height) / rect.width
    } else {
      point.x = ((x - rect.left) * width) / rect.width
      point.y = ((y - rect.top) * height) / rect.height
    }
  }
  window.addEventListener('resize', resize)
  window.visualViewport?.addEventListener('resize', resize)
  window.visualViewport?.addEventListener('scroll', resize)
  resize()
  return () => {
    if (disposed) return
    disposed = true
    window.removeEventListener('resize', resize)
    window.visualViewport?.removeEventListener('resize', resize)
    window.visualViewport?.removeEventListener('scroll', resize)
    events.mapPositionToPoint = originalMap
    probe.remove()
    if (originalStyle === null) canvas.removeAttribute('style')
    else canvas.setAttribute('style', originalStyle)
  }
}
