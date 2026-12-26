import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'

const source = resolve('public/art/officers')
const output = resolve('public/art/officer-atlases')
const manifestFile = resolve('src/view/assets/officer-atlases.json')
const settings = { size: 2048, tile: 256, quality: 82, alphaQuality: 100, effort: 6 }
const hash = (data) => createHash('sha256').update(data).digest('hex')
const json = (data) => JSON.stringify(data, null, 2) + '\n'
const files = (await readdir(source)).filter((name) => /^\d+\.webp$/.test(name))
const ids = files.map((name) => Number(name.slice(0, -5))).sort((a, b) => a - b)
if (
  !ids.length ||
  new Set(ids).size !== ids.length ||
  ids.some((id) => !Number.isSafeInteger(id) || id < 1 || !files.includes(`${id}.webp`))
) {
  throw new Error('Portrait filenames must be canonical positive integer IDs, e.g. 1.webp')
}
const inputs = {}
const sources = {}
for (const id of ids) {
  inputs[id] = await readFile(resolve(source, `${id}.webp`))
  sources[id] = hash(inputs[id])
}
if (process.argv.includes('--check')) {
  try {
    const record = JSON.parse(await readFile(resolve(output, 'generation.json'), 'utf8'))
    if (json(record.settings) !== json(settings) || json(record.sources) !== json(sources)) {
      throw new Error('Portrait sources or encoding settings changed')
    }
    if (hash(await readFile(manifestFile)) !== record.indexHash)
      throw new Error('Changed portrait index')
    for (const [name, expected] of Object.entries(record.outputs)) {
      if (hash(await readFile(resolve(output, name))) !== expected)
        throw new Error(`Changed ${name}`)
    }
    const actual = (await readdir(output)).sort()
    const expected = [...Object.keys(record.outputs), 'generation.json'].sort()
    if (json(actual) !== json(expected)) throw new Error('Unexpected atlas files')
    console.log(`Portrait atlases up to date (${ids.length} portraits)`)
  } catch (error) {
    throw new Error('Portrait atlases missing or stale. Run pnpm art:portraits', { cause: error })
  }
} else {
  const { size, tile } = settings
  const columns = size / tile
  const perPage = columns ** 2
  const staging = `${output}.tmp`
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging, { recursive: true })
  const index = { size, tile, portraits: {} }
  const outputs = {}
  let sourceBytes = 0
  let atlasBytes = 0
  let absoluteError = 0
  let colorSamples = 0
  for (let start = 0; start < ids.length; start += perPage) {
    const pageIds = ids.slice(start, start + perPage)
    const page = start / perPage + 1
    const name = `officers-${page}.webp`
    const pixels = Buffer.alloc(size * size * 4)
    for (const [frame, id] of pageIds.entries()) {
      const input = inputs[id]
      const { data, info } = await sharp(input)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      if (info.width !== tile || info.height !== tile)
        throw new Error(`Officer ${id} must be ${tile}×${tile}`)
      sourceBytes += input.length
      const x = (frame % columns) * tile
      const y = Math.floor(frame / columns) * tile
      for (let row = 0; row < tile; row++) {
        data.copy(pixels, ((y + row) * size + x) * 4, row * tile * 4, (row + 1) * tile * 4)
      }
      index.portraits[id] = { page, frame }
    }
    const packed = await sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
      .webp({
        quality: settings.quality,
        alphaQuality: settings.alphaQuality,
        effort: settings.effort,
        smartSubsample: true,
      })
      .toBuffer()
    const decoded = await sharp(packed).ensureAlpha().raw().toBuffer()
    for (let pixel = 0; pixel < pixels.length; pixel += 4) {
      if (pixels[pixel + 3] !== decoded[pixel + 3]) throw new Error(`Alpha changed in ${name}`)
      // Measure visible color error; zero-alpha RGB is irrelevant.
      const weight = pixels[pixel + 3] / 255
      for (let channel = 0; channel < 3; channel++) {
        absoluteError += Math.abs(pixels[pixel + channel] - decoded[pixel + channel]) * weight
        colorSamples += weight
      }
    }
    await writeFile(resolve(staging, name), packed)
    outputs[name] = hash(packed)
    atlasBytes += packed.length
    console.log(
      `${name}: ${pageIds.length} portraits, ${(packed.length / 1024 ** 2).toFixed(2)} MiB; alpha verified`
    )
  }
  const manifest = json(index)
  await writeFile(
    resolve(staging, 'generation.json'),
    json({ settings, sources, outputs, indexHash: hash(manifest) })
  )
  await rm(output, { recursive: true, force: true })
  await rename(staging, output)
  await mkdir(resolve('src/view/assets'), { recursive: true })
  await writeFile(manifestFile, manifest)
  console.log(
    `Total: ${(sourceBytes / 1024 ** 2).toFixed(2)} → ${(atlasBytes / 1024 ** 2).toFixed(2)} MiB; visible RGB mean error ${(absoluteError / colorSamples).toFixed(2)}/255`
  )
}
