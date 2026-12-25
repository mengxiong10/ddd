import {
  Container,
  Graphics,
  Rectangle,
  Text,
  type DestroyOptions,
  type FederatedPointerEvent,
} from 'pixi.js'

class AmountField extends Container {
  private readonly cleanup: () => void

  constructor(
    width: number,
    min: number,
    max: number,
    value: number,
    onChange: (n: number) => void,
    jade = false
  ) {
    super()
    const low = Math.ceil(min)
    const high = Math.max(low, Math.floor(max))
    const clamp = (n: number) => Math.max(low, Math.min(high, Math.round(n)))
    let current = clamp(value)
    let focused = false
    let dragging: number | null = null
    const boxWidth = Math.min(76, width * 0.36)
    const boxX = width - boxWidth
    const start = 12
    const end = Math.max(start, boxX - 18)
    const art = new Graphics()
    this.addChild(art)
    const number = new Text({
      text: String(current),
      style: {
        fontFamily: jade ? 'Shanhe, serif' : '"Noto Serif SC", SimSun, serif',
        fontSize: 20,
        fill: jade ? 0xffe29c : 0x493522,
        fontWeight: jade ? '600' : '400',
      },
    })
    number.anchor.set(0.5)
    number.position.set(boxX + boxWidth / 2, 22)
    number.eventMode = 'none'
    this.addChild(number)
    const caret = new Graphics()
    caret.eventMode = 'none'
    this.addChild(caret)
    const input = document.createElement('input')
    input.type = 'text'
    input.inputMode = 'numeric'
    input.setAttribute('aria-label', '数量')
    input.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;'
    document.body.appendChild(input)

    const draw = () => {
      const ratio = high === low ? 0 : (current - low) / (high - low)
      const x = start + (end - start) * ratio
      art.clear()
      if (jade) {
        art.rect(start, 20, end - start, 4).fill({ color: 0xacf4db, alpha: 0.3 })
        if (x > start) art.rect(start, 20, x - start, 4).fill(0xffe29c)
        art
          .poly([x, 12, x + 10, 22, x, 32, x - 10, 22])
          .fill(0xffe29c)
          .stroke({ width: 1, color: 0xc6a364 })
      } else {
        art.roundRect(start, 19, end - start, 6, 3).fill(0xb69b6a)
        if (x > start) art.roundRect(start, 19, x - start, 6, 3).fill(0x8b3828)
        art.circle(x, 22, 10).fill(0xd5ad66).stroke({ color: 0x795334, width: 2 })
        art.circle(x, 22, 5).fill(0x8b3828)
      }
      art.rect(boxX, 3, boxWidth, 38).fill(jade ? { color: 0xacf4db, alpha: 0.12 } : 0xf1e2be)
      if (jade)
        art
          .moveTo(boxX, 41)
          .lineTo(boxX + boxWidth, 41)
          .stroke({ color: 0xdfc689, width: focused ? 2 : 1 })
      else
        art
          .rect(boxX, 3, boxWidth, 38)
          .stroke({ color: focused ? 0x8b3828 : 0xa58b5f, width: focused ? 2 : 1 })
      number.text = focused ? input.value : String(current)
      caret.clear()
      if (focused) {
        const xCaret = Math.min(width - 4, boxX + boxWidth / 2 + number.width / 2 + 2)
        caret.moveTo(xCaret, 12).lineTo(xCaret, 32).stroke({ color: 0x8b3828, width: 1 })
      }
    }
    const setValue = (n: number) => {
      const next = clamp(n)
      if (next !== current) {
        current = next
        onChange(current)
      }
      if (!this.destroyed) draw()
    }
    const slide = (event: FederatedPointerEvent) => {
      const local = this.toLocal(event.global)
      const ratio = end === start ? 0 : Math.max(0, Math.min(1, (local.x - start) / (end - start)))
      setValue(low + ratio * (high - low))
    }
    this.eventMode = 'static'
    this.hitArea = new Rectangle(0, 0, width, 44)
    this.on('pointerdown', (event: FederatedPointerEvent) => {
      const local = this.toLocal(event.global)
      event.stopPropagation()
      if (local.x >= boxX) {
        input.value = String(current)
        input.focus({ preventScroll: true })
        input.select()
      } else {
        input.blur()
        dragging = event.pointerId
        slide(event)
      }
    })
    this.on('globalpointermove', (event: FederatedPointerEvent) => {
      if (dragging === event.pointerId) slide(event)
    })
    const release = (event: FederatedPointerEvent) => {
      if (dragging === event.pointerId) dragging = null
    }
    this.on('pointerup', release).on('pointerupoutside', release).on('pointercancel', release)
    const focus = () => {
      focused = true
      draw()
    }
    const commit = () => {
      if (!focused) return
      const parsed = input.value.trim() === '' ? current : Number(input.value)
      focused = false
      if (Number.isFinite(parsed)) setValue(parsed)
      else draw()
    }
    const edit = () => {
      input.value = input.value.replace(/[^0-9-]/g, '').slice(0, 16)
      const parsed = Number(input.value)
      if (input.value !== '' && input.value !== '-' && Number.isFinite(parsed)) {
        // Keep the typed text until blur so multi-digit entry remains possible.
        if (parsed >= low && parsed <= high) setValue(parsed)
      }
      if (!this.destroyed) draw()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Escape') input.value = String(current)
        input.blur()
      }
    }
    input.addEventListener('focus', focus)
    input.addEventListener('blur', commit)
    input.addEventListener('input', edit)
    input.addEventListener('keydown', key)
    this.cleanup = () => {
      input.removeEventListener('focus', focus)
      input.removeEventListener('blur', commit)
      input.removeEventListener('input', edit)
      input.removeEventListener('keydown', key)
      input.remove()
      dragging = null
    }
    draw()
  }

  override destroy(options?: DestroyOptions) {
    this.cleanup()
    super.destroy(options ?? { children: true })
  }
}

export function amountField(
  width: number,
  min: number,
  max: number,
  value: number,
  onChange: (n: number) => void,
  jade = true
): Container {
  return new AmountField(width, min, max, value, onChange, jade)
}
