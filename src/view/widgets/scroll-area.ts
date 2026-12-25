import {
  Container,
  Graphics,
  Rectangle,
  type FederatedPointerEvent,
  type FederatedWheelEvent,
} from 'pixi.js'
/** Masked canvas scroll, including touch drag and wheel; a drag never selects a row. */
export function scrollArea(
  parent: Container,
  x: number,
  y: number,
  width: number,
  height: number,
  contentHeight: number,
  initialOffset = 0,
  onScroll?: (offset: number) => void,
  style: 'world' | 'battle' | 'opening' = 'world'
) {
  const view = parent.addChild(new Container())
  view.position.set(x, y)
  const mask = view.addChild(new Graphics().rect(0, 0, width, height).fill(0xffffff))
  const content = view.addChild(new Container())
  content.mask = mask
  view.eventMode = 'static'
  view.hitArea = new Rectangle(0, 0, width, height)
  let offset = 0,
    pointer: number | null = null,
    previous = { x: 0, y: 0 },
    startY = 0,
    moved = 0,
    cancelled = false
  const max = Math.max(0, contentHeight - height)
  const track = view.addChild(new Graphics())
  const battle = style === 'battle'
  const barWidth = battle ? 3 : 4
  const barColor = battle ? 0xdfc689 : 0xd5bd82
  track.eventMode = 'none'
  const update = (next: number) => {
    offset = Math.max(0, Math.min(max, next))
    content.y = -offset
    onScroll?.(offset)
    track.clear()
    if (max > 0 && style !== 'opening') {
      const thumb = Math.min(height, Math.max(battle ? 18 : 24, (height * height) / contentHeight))
      if (!battle)
        track.roundRect(width - 5, 0, barWidth, height, 2).fill({ color: barColor, alpha: 0.12 })
      track
        .roundRect(width - 5, ((height - thumb) * offset) / max, barWidth, thumb, barWidth / 2)
        .fill({ color: barColor, alpha: battle ? 0.7 : 0.6 })
    }
  }
  const wheelTarget = style === 'opening' ? parent : view
  const wheel = (e: FederatedWheelEvent) => {
    e.stopPropagation()
    e.preventDefault()
    update(offset + e.deltaY)
  }
  wheelTarget.on('wheel', wheel)
  // Pixi 8 forwards pointerup but the browser can cancel a touch without emitting it.
  const cancel = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return
    cancelled = true
    pointer = null
  }
  window.addEventListener('pointercancel', cancel, true)
  view.once('destroyed', () => {
    wheelTarget.off('wheel', wheel)
    window.removeEventListener('pointercancel', cancel, true)
  })
  view.on('pointerdowncapture', (e: FederatedPointerEvent) => {
    if (pointer !== null && pointer !== e.pointerId) {
      cancelled = true
      return
    }
    pointer = e.pointerId
    startY = view.toLocal(e.global).y
    previous = { x: e.global.x, y: e.global.y }
    moved = 0
    cancelled = false
  })
  view.on('globalpointermove', (e: FederatedPointerEvent) => {
    if (pointer !== e.pointerId) return
    // toLocal handles the portrait viewport rotation as well as scale.
    const now = view.toLocal(e.global).y
    const before = view.toLocal(previous).y
    moved += Math.hypot(e.global.x - previous.x, e.global.y - previous.y)
    const dragged =
      style === 'world'
        ? moved > 7
        : style === 'battle'
          ? Math.abs(now - startY) > 6
          : Math.abs(now - before) > 1
    if (dragged) cancelled = true
    if (cancelled) update(offset + before - now)
    previous = { x: e.global.x, y: e.global.y }
  })
  const release = (e: FederatedPointerEvent) => {
    if (pointer === e.pointerId) pointer = null
  }
  view.on('pointerupcapture', release).on('pointerupoutside', release)
  view.on('pointercancelcapture', release).on('pointercancel', release)
  // The battle map also listens for pointer events on its root.
  if (style === 'battle') view.on('pointerdown', (e) => e.stopPropagation())
  update(initialOffset)
  return { content, canTap: () => !cancelled }
}
