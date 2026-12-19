import { access, readFile } from 'node:fs/promises'
import sharp from 'sharp'

// 校验当前唯一运行素材，不再依赖已删除的场景源图。
const sizes = {
  'shanhe/china-map-detailed.webp': [1672, 941],
  'shanhe/scroll.webp': [512, 768],
  'shanhe/cities.webp': [1024, 256],
  'opening/cover.webp': [1672, 941],
  'opening/lord-map.webp': [1024, 577],
  'opening/selection-background.webp': [1672, 941],
  'opening/scroll.webp': [444, 887],
  'battle/forest-tileset.webp': [384, 128],
  'battle/attack-intro.webp': [960, 640],
  'battle/units.webp': [768, 512],
  'battle/river-tileset-47.webp': [1024, 768],
  'battle/mountain-tileset-10.webp': [640, 256],
}
for (let id = 1; id <= 4; id++) {
  sizes[`opening/period-${id}.webp`] = [512, 683]
  sizes[`opening/territory-${id}.webp`] = [512, 341]
}
for (const kind of ['plain', 'grass', 'city', 'camp', 'village'])
  sizes[`battle/${kind}.webp`] = [128, 128]
for (const [file, [width, height]] of Object.entries(sizes)) {
  const info = await sharp(`public/art/${file}`).metadata()
  if (info.width !== width || info.height !== height)
    throw new Error(`Unexpected dimensions: ${file}, expected ${width}×${height}`)
}
for (const file of [
  'opening/calligraphy.woff2',
  'opening/OFL.txt',
  'shanhe/button-frame.svg',
  'shanhe/panel-frame.svg',
  'shanhe/command-frame.svg',
  'shanhe/menu-cloud.svg',
  'shanhe/ui-serif.woff2',
  'shanhe/ui-serif-OFL.txt',
  'battle/river-tileset-47.json',
  'battle/mountain-tileset-10.json',
])
  await access(`public/art/${file}`)
const frames = JSON.parse(await readFile('src/ui/assets/city-frames.json', 'utf8'))
const occupied = []
for (const kind of ['player', 'enemy', 'empty']) {
  const f = frames[kind]
  if (
    !f ||
    ![f.x, f.y, f.width, f.height].every(Number.isInteger) ||
    f.width !== 320 ||
    f.height !== 240 ||
    f.x < 0 ||
    f.y < 0 ||
    f.x + f.width > 1024 ||
    f.y + f.height > 256
  )
    throw new Error(`Invalid city frame: ${kind}`)
  if (
    occupied.some(
      (other) =>
        f.x < other.x + other.width &&
        f.x + f.width > other.x &&
        f.y < other.y + other.height &&
        f.y + f.height > other.y
    )
  )
    throw new Error(`Overlapping city frame: ${kind}`)
  occupied.push(f)
}
console.log(`Scene assets valid (${Object.keys(sizes).length} images)`)
