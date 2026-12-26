import { type OpeningLayout, label } from './art'
import { Graphics } from 'pixi.js'
import { cityIcon } from '../widgets/icon'
import { lordMap } from './lord-map'
import { WORLD_WIDTH, WORLD_HEIGHT, worldCityPosition } from '../world/shanhe-map-view'
import { scenarioPreview, type SCENARIOS, type lordsForScenario } from '../../data/scenarios'

export function drawPreview(
  { root, width, height, pad, header, compact }: OpeningLayout,
  listW: number,
  scenario: (typeof SCENARIOS)[number],
  lord: ReturnType<typeof lordsForScenario>[number] | undefined,
  reduceMotion: MediaQueryList
) {
  const cityEffects: Graphics[] = []
  const mapX = pad + listW + 14,
    mapW = width - pad - mapX,
    titleY = header + 8
  label(root, '势力分布', mapX, titleY, compact ? 18 : 24)
  label(
    root,
    `${scenario.startYear}年 · ${scenario.name}`,
    mapX + mapW - 4,
    titleY + 4,
    11,
    0x705434,
    false,
    false
  ).anchor.x = 1
  root.addChild(
    new Graphics()
      .moveTo(mapX, titleY + 27)
      .lineTo(mapX + mapW, titleY + 27)
      .stroke({ color: 0xa2844e, alpha: 0.45, width: 1 })
  )
  const mapY = titleY + 30,
    mapH = height - mapY - (compact ? 8 : 45),
    scale = Math.min(mapW / WORLD_WIDTH, mapH / WORLD_HEIGHT)
  const left = mapX + (mapW - WORLD_WIDTH * scale) / 2,
    top = mapY + (mapH - WORLD_HEIGHT * scale) / 2
  root.addChild(lordMap(left, top, WORLD_WIDTH * scale, WORLD_HEIGHT * scale))
  const cities = [...scenarioPreview(scenario.id).cities].sort(
    (a, b) => Number(a.lordId === lord?.id) - Number(b.lordId === lord?.id)
  )
  const marker = Math.max(8, Math.min(15, scale * 36))
  const markers = cities.map((c) => {
    const p = worldCityPosition(c.x, c.y)
    const mine = c.lordId === lord?.id
    const radius = mine ? marker : marker * 0.72
    const x = left + p.x * scale
    const y = top + p.y * scale
    cityIcon(root, mine ? 'selected' : 'other', x, y, radius * 2)
    return { c, x, y, mine, radius }
  })
  const labels: { x: number; y: number; width: number; height: number }[] = []
  markers.forEach(({ c, x, y, mine, radius }) => {
    if (mine) {
      const shine = cityIcon(root, 'highlight', x, y, radius * 2)
      shine.alpha = reduceMotion.matches ? 0 : ((1 + Math.sin(performance.now() / 250)) / 2) * 0.65
      cityEffects.push(shine)
      const fontSize = (mapW < 600 ? 10 : 12) * Math.max(0.75, Math.min(1.6, mapW / 600))
      const text = label(root, c.name, x, y + marker, fontSize, 0x802719, true, false)
      text.style.fontWeight = 'bold'
      text.style.stroke = { color: 0xffedc7, width: 3 }
      const tw = text.width,
        th = text.height
      const positions = [
        [x - tw / 2, y + marker + 2],
        [x - tw / 2, y - marker * 1.4 - th - 2],
        [x + marker + 2, y - th / 2],
        [x - marker - tw - 2, y - th / 2],
      ]
      const pos = positions.find(
        ([px, py]) =>
          px! >= mapX &&
          py! >= mapY &&
          px! + tw <= mapX + mapW &&
          py! + th <= mapY + mapH &&
          !markers.some(
            (m) =>
              px! < m.x + m.radius + 1 &&
              px! + tw > m.x - m.radius - 1 &&
              py! < m.y + m.radius + 1 &&
              py! + th > m.y - m.radius * 1.35 - 1
          ) &&
          !labels.some(
            (b) =>
              px! < b.x + b.width + 2 &&
              px! + tw + 2 > b.x &&
              py! < b.y + b.height + 2 &&
              py! + th + 2 > b.y
          )
      )
      if (!pos) {
        text.destroy()
        return
      }
      text.anchor.x = 0
      text.position.set(pos[0]!, pos[1]!)
      labels.push({ x: pos[0]!, y: pos[1]!, width: tw, height: th })
    }
  })
  if (!compact) {
    let legendX = mapX + 10
    for (const [style, name] of [
      ['selected', `${lord?.name ?? ''}势力`],
      ['other', '其他城池'],
    ] as const) {
      cityIcon(root, style, legendX + 7, height - 23, 13)
      const text = label(root, name, legendX + 19, height - 30, 12, 0x705434, false, false)
      legendX += text.width + 39
    }
  }
  return cityEffects
}
