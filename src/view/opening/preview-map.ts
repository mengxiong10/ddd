import { type OpeningLayout, label, createPicture } from './art'
import { Graphics } from 'pixi.js'
import { OPENING_ART } from '../../ui/assets/registry'
import { WORLD_WIDTH, WORLD_HEIGHT, worldCityPosition } from '../../ui/world/shanhe-map-view'
import { scenarioPreview, type SCENARIOS, type lordsForScenario } from '../../data/scenarios'

export function drawPreview(
  { root, width, height, pad, header, compact }: OpeningLayout,
  listW: number,
  scenario: (typeof SCENARIOS)[number],
  lord: ReturnType<typeof lordsForScenario>[number] | undefined,
  picture: ReturnType<typeof createPicture>,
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
  picture(root, OPENING_ART.lordMap, left, top, WORLD_WIDTH * scale, WORLD_HEIGHT * scale)
  const cities = [...scenarioPreview(scenario.id).cities].sort(
    (a, b) => Number(a.lordId === lord?.id) - Number(b.lordId === lord?.id)
  )
  const marker = (mapW < 600 ? 6 : 8) * Math.max(0.75, Math.min(1.6, mapW / 600))
  const labels: { x: number; y: number; width: number; height: number }[] = []
  cities.forEach((c) => {
    const p = worldCityPosition(c.x, c.y),
      x = left + p.x * scale,
      y = top + p.y * scale,
      mine = c.lordId === lord?.id
    const size = mine ? marker : marker * 0.72
    const shape = (g: Graphics) =>
      g
        .moveTo(-size / 2, -size / 2)
        .lineTo(-size / 6, -size / 2)
        .lineTo(-size / 6, -size * 0.8)
        .lineTo(size / 6, -size * 0.8)
        .lineTo(size / 6, -size / 2)
        .lineTo(size / 2, -size / 2)
        .lineTo(size / 2, size / 2)
        .lineTo(-size / 2, size / 2)
        .closePath()
    if (mine) {
      const city = shape(new Graphics()).fill(0x718296).stroke({ color: 0x465c70, width: 0.8 })
      city.position.set(x, y)
      root.addChild(city)
      const shine = shape(new Graphics()).fill(0xfff5d5)
      shine.position.set(x, y)
      shine.alpha = reduceMotion.matches ? 0 : ((1 + Math.sin(performance.now() / 250)) / 2) * 0.65
      root.addChild(shine)
      cityEffects.push(shine)
      const fontSize = (mapW < 600 ? 10 : 12) * Math.max(0.75, Math.min(1.6, mapW / 600))
      const text = label(root, c.name, x, y + marker, fontSize, 0x3e4b52, true, false)
      text.style.fontWeight = '600'
      text.style.stroke = { color: 0xf0e4cb, width: 3 }
      const tw = text.width,
        th = text.height
      const positions = [
        [x - tw / 2, y + marker],
        [x - tw / 2, y - marker - th],
        [x + marker, y - th / 2],
        [x - marker - tw, y - th / 2],
      ]
      const pos =
        positions.find(
          ([px, py]) =>
            px! >= mapX &&
            py! >= mapY &&
            px! + tw <= mapX + mapW &&
            py! + th <= mapY + mapH &&
            !labels.some(
              (b) =>
                px! < b.x + b.width + 2 &&
                px! + tw + 2 > b.x &&
                py! < b.y + b.height + 2 &&
                py! + th + 2 > b.y
            )
        ) ?? positions[0]!
      text.anchor.x = 0
      text.position.set(pos[0]!, pos[1]!)
      labels.push({ x: pos[0]!, y: pos[1]!, width: tw, height: th })
    } else {
      const city = shape(new Graphics())
        .fill({ color: 0xa49f93, alpha: 0.8 })
        .stroke({ color: 0x817d74, width: 0.8 })
      city.position.set(x, y)
      root.addChild(city)
    }
  })
  if (!compact)
    label(
      root,
      `■ ${lord?.name ?? ''}势力       ■ 其他城池`,
      mapX + 10,
      height - 30,
      12,
      0x705434,
      false,
      false
    )
  return cityEffects
}
