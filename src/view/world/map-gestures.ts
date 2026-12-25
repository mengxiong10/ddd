import type { Container, FederatedPointerEvent } from 'pixi.js'
import { wheelZoomFactor } from '../../ui/map-zoom'
import type { Point } from './map-geometry'
export function bindMapGestures(
  root: Container,
  world: Container,
  zoom: () => number,
  changeZoom: (value: number, anchor?: Point) => void,
  clamp: () => void,
  onBlank: () => void,
  onTap: (point: Point) => void
) {
  const pointers = new Map<number, Point>()
  let down: Point = { x: 0, y: 0 },
    moved = false,
    pinch = 0
  const local = (e: FederatedPointerEvent) => root.toLocal(e.global)
  root.on('pointerdown', (e: FederatedPointerEvent) => {
    const p = local(e)
    pointers.set(e.pointerId, { x: p.x, y: p.y })
    down = { x: p.x, y: p.y }
    if (pointers.size > 1) {
      moved = true
      const [a, b] = [...pointers.values()]
      pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y)
      onBlank()
    } else {
      moved = false
      pinch = 0
    }
  })
  root.on('globalpointermove', (e: FederatedPointerEvent) => {
    const previous = pointers.get(e.pointerId)
    if (!previous) return
    const p = local(e)
    pointers.set(e.pointerId, { x: p.x, y: p.y })
    if (pointers.size > 1) {
      const [a, b] = [...pointers.values()],
        distance = Math.hypot(a!.x - b!.x, a!.y - b!.y)
      moved = true
      if (pinch > 0)
        changeZoom((zoom() * distance) / pinch, { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 })
      pinch = distance
      return
    }
    if (!moved && Math.hypot(p.x - down.x, p.y - down.y) > 8) {
      moved = true
      onBlank()
    }
    if (moved) {
      world.x += p.x - previous.x
      world.y += p.y - previous.y
      clamp()
    }
  })
  const up = (e: FederatedPointerEvent) => {
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    if (pointers.size) {
      const remaining = [...pointers.values()][0]!
      down = { ...remaining }
      moved = true
      pinch = 0
      return
    }
    if (moved || e.type === 'pointerupoutside' || e.type === 'pointercancel') return
    onTap(local(e))
  }
  root.on('pointerup', up).on('pointerupoutside', up).on('pointercancel', up)
  root.on('wheel', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onBlank()
    changeZoom(zoom() * wheelZoomFactor(e.deltaY))
  })
  return {
    clear() {
      pointers.clear()
      moved = false
      pinch = 0
    },
  }
}
