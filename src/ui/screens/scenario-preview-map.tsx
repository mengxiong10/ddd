import { useEffect, useRef } from 'react'
import type { OfficerId } from '../../core'
import type { ScenarioPreview } from '../../data/scenarios'
import { OPENING_ART } from '../assets/registry'
import { WORLD_WIDTH, WORLD_HEIGHT, worldCityPosition } from '../world/shanhe-map-view'

interface LabelBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** 新绘宣纸底图 + 实时城池；颜色只区分所选势力和其它城池。 */
export function ScenarioPreviewMap({
  preview,
  selectedLordId,
}: {
  readonly preview: ScenarioPreview
  readonly selectedLordId: OfficerId | null
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const selected = preview.cities.filter(
    (city) => city.lordId === selectedLordId && selectedLordId !== null
  )

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    let disposed = false
    let frame = 0
    let lastPaint = 0
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const image = new Image()

    const paint = (time = 0) => {
      if (disposed || !canvas.clientWidth || !canvas.clientHeight) return
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, width, height)
      const scale = Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT)
      const left = (width - WORLD_WIDTH * scale) / 2
      const top = (height - WORLD_HEIGHT * scale) / 2
      if (image.complete && image.naturalWidth) {
        context.drawImage(image, left, top, WORLD_WIDTH * scale, WORLD_HEIGHT * scale)
      }
      const style = getComputedStyle(canvas)
      const selectedColor = style.getPropertyValue('--opening-selected-city').trim()
      const otherColor = style.getPropertyValue('--opening-other-city').trim()
      const labels: LabelBox[] = []
      const fontSize = width < 600 ? 10 : 12
      const marker = width < 600 ? 6 : 8
      context.font = `600 ${fontSize}px ${style.fontFamily}`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      // 先画灰城，再画所选势力，最后统一画城名。
      const cities = [...preview.cities].sort(
        (a, b) =>
          Number(a.lordId === selectedLordId) - Number(b.lordId === selectedLordId) || a.id - b.id
      )
      const nameTags: { name: string; x: number; y: number }[] = []
      for (const city of cities) {
        const mine = selectedLordId !== null && city.lordId === selectedLordId
        const p = worldCityPosition(city.x, city.y)
        const x = left + p.x * scale
        const y = top + p.y * scale
        const size = mine ? marker : marker * 0.72
        context.save()
        const pulse = motion.matches ? 0 : (1 + Math.sin(time / 250)) / 2
        if (mine) {
          context.beginPath()
          context.arc(x, y, size * (1.25 + pulse * 0.55), 0, Math.PI * 2)
          context.fillStyle = '#e4d4a9'
          context.globalAlpha = 0.45 + pulse * 0.3
          context.fill()
        }
        context.globalAlpha = mine ? 1 : 0.8
        context.fillStyle = mine ? selectedColor : otherColor
        context.strokeStyle = mine ? '#465c70' : '#817d74'
        context.lineWidth = 0.8
        context.beginPath()
        context.moveTo(x - size / 2, y - size / 2)
        context.lineTo(x - size / 6, y - size / 2)
        context.lineTo(x - size / 6, y - size * 0.8)
        context.lineTo(x + size / 6, y - size * 0.8)
        context.lineTo(x + size / 6, y - size / 2)
        context.lineTo(x + size / 2, y - size / 2)
        context.lineTo(x + size / 2, y + size / 2)
        context.lineTo(x - size / 2, y + size / 2)
        context.closePath()
        context.fill()
        if (mine && !motion.matches) {
          context.globalAlpha = pulse * 0.65
          context.fillStyle = '#fff5d5'
          context.fill()
          context.globalAlpha = 1
        }
        context.stroke()
        context.restore()
        if (mine) nameTags.push({ name: city.name, x, y })
      }
      for (const { name, x, y } of nameTags) {
        const textWidth = context.measureText(name).width + 6
        const textHeight = fontSize + 4
        const candidates: LabelBox[] = [
          { x: x - textWidth / 2, y: y + marker, width: textWidth, height: textHeight },
          {
            x: x - textWidth / 2,
            y: y - marker - textHeight,
            width: textWidth,
            height: textHeight,
          },
          { x: x + marker, y: y - textHeight / 2, width: textWidth, height: textHeight },
          {
            x: x - marker - textWidth,
            y: y - textHeight / 2,
            width: textWidth,
            height: textHeight,
          },
        ]
        const tag =
          candidates.find(
            (box) =>
              box.x >= 0 &&
              box.y >= 0 &&
              box.x + box.width <= width &&
              box.y + box.height <= height &&
              !labels.some(
                (other) =>
                  box.x < other.x + other.width + 2 &&
                  box.x + box.width + 2 > other.x &&
                  box.y < other.y + other.height + 2 &&
                  box.y + box.height + 2 > other.y
              )
          ) ?? candidates[0]!
        labels.push(tag)
        context.strokeStyle = '#f0e4cb'
        context.lineWidth = 3
        context.strokeText(name, tag.x + tag.width / 2, tag.y + tag.height / 2)
        context.fillStyle = '#3e4b52'
        context.fillText(name, tag.x + tag.width / 2, tag.y + tag.height / 2)
      }
    }
    const tick = (time: number) => {
      if (time - lastPaint >= 50) {
        paint(time)
        lastPaint = time
      }
      frame = requestAnimationFrame(tick)
    }
    const updateMotion = () => {
      cancelAnimationFrame(frame)
      paint()
      if (!motion.matches) frame = requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(() => paint())
    observer.observe(canvas)
    image.onload = () => paint()
    image.onerror = () => paint()
    image.src = OPENING_ART.lordMap
    motion.addEventListener('change', updateMotion)
    updateMotion()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      motion.removeEventListener('change', updateMotion)
      observer.disconnect()
      image.onload = null
      image.onerror = null
    }
  }, [preview, selectedLordId])

  return (
    <canvas
      ref={canvasRef}
      className="opening-preview-map"
      role="img"
      aria-label={`所选君主势力分布预览，${selected.length}城：${selected.map((city) => city.name).join('、')}；其余城池为灰色`}
    />
  )
}
