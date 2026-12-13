import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import sharp from 'sharp'

const outputRoot = resolve('public/art-compressed')
const manifestFile = `${outputRoot}/generation.json`
const cityFramesFile = resolve('src/ui/assets/city-frames.json')
const cityKinds = ['player', 'enemy', 'empty'] as const

/** 与浏览器原有 alpha≥80 的裁剪保持一致，只在显式生成素材时扫描。 */
async function cityFrame(source: Buffer, sourceFingerprint: string) {
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  let left = info.width,
    top = info.height,
    right = -1,
    bottom = -1
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * info.channels + info.channels - 1]! < 80) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  if (right < left || bottom < top) throw new Error('City image has no visible pixels')
  return { sourceFingerprint, x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

async function sourceFiles(): Promise<string[]> {
  const portraits = (await readdir('public/art/officers'))
    .filter((name) => /^\d+\.webp$/.test(name))
    .map((name) => `art/officers/${name}`)
  const large = (await readdir('public/art/shanhe'))
    .filter((name) => name.endsWith('.png') && name !== 'cao-cao.png')
    .map((name) => `art/shanhe/${name}`)
  const opening = (await readdir('public/art/opening'))
    .filter((name) => name.endsWith('.webp'))
    .map((name) => `art/opening/${name}`)
  return [...portraits, ...large, ...opening].sort()
}

function isOpeningThumbnail(relative: string): boolean {
  return /^art\/opening\/(period|territory)-[1-4]\.webp$/.test(relative)
}

function fingerprint(source: Buffer, relative: string): string {
  const settings = relative.startsWith('art/officers/')
    ? 'portrait-256-q82'
    : relative.startsWith('art/opening/')
      ? `opening-${isOpeningThumbnail(relative) ? 'width512' : 'original-size'}-q90-prefer-smaller`
      : 'original-size-q90'
  return createHash('sha256')
    .update(source)
    .update(`${settings}-sharp-${sharp.versions.sharp}-v1`)
    .digest('hex')
}

/** 只验证已提交压缩副本是否匹配原图；绝不在构建时编码。 */
export async function checkCompressed(): Promise<void> {
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8')) as Record<string, string>
  const frames = JSON.parse(await readFile(cityFramesFile, 'utf8')) as Record<
    string,
    { sourceFingerprint: string }
  >
  const sources = await sourceFiles()
  if (Object.keys(manifest).length !== sources.length)
    throw new Error('Run pnpm art:compress to refresh image copies')
  for (const relative of sources) {
    const source = await readFile(`public/${relative}`)
    if (manifest[relative] !== fingerprint(source, relative)) {
      throw new Error(`Compressed image is stale: ${relative}. Run pnpm art:compress`)
    }
    const kind = /^art\/shanhe\/city-castle-(player|enemy|empty)\.png$/.exec(relative)?.[1]
    if (kind && frames[kind]?.sourceFingerprint !== manifest[relative]) {
      throw new Error(`City frame is stale: ${relative}. Run pnpm art:compress`)
    }
    await stat(`${outputRoot}/${relative.slice(4).replace(/\.png$/, '.webp')}`)
  }
}

/** 显式运行时生成持久副本；public/art 原图不改。 */
async function compress(): Promise<void> {
  const cache = resolve('node_modules/.cache/art-webp')
  await mkdir(cache, { recursive: true })
  const files = await sourceFiles()
  const manifest: Record<string, string> = {}
  let originalBytes = 0
  let encodedBytes = 0
  const encode = async (relative: string) => {
    const portrait = relative.startsWith('art/officers/')
    const source = await readFile(`public/${relative}`)
    const key = fingerprint(source, relative)
    const cached = `${cache}/${key}.webp`
    try {
      await stat(cached)
    } catch {
      let pipeline = sharp(source)
      if (portrait)
        pipeline = pipeline.resize(256, 256, { fit: 'inside', withoutEnlargement: true })
      if (isOpeningThumbnail(relative))
        pipeline = pipeline.resize({ width: 512, withoutEnlargement: true })
      await pipeline
        .webp({ quality: portrait ? 82 : 90, alphaQuality: 100, effort: 6 })
        .toFile(`${cached}.${process.pid}.tmp`)
      await rename(`${cached}.${process.pid}.tmp`, cached)
    }
    const output = `${outputRoot}/${relative.slice(4).replace(/\.png$/, '.webp')}`
    await mkdir(resolve(output, '..'), { recursive: true })
    const useOriginal =
      relative.startsWith('art/opening/') &&
      !isOpeningThumbnail(relative) &&
      (await stat(cached)).size >= source.length
    await cp(useOriginal ? `public/${relative}` : cached, output)
    manifest[relative] = key
    originalBytes += source.length
    const encodedSize = (await stat(output)).size
    encodedBytes += encodedSize
  }
  for (let i = 0; i < files.length; i += 4) await Promise.all(files.slice(i, i + 4).map(encode))
  await writeFile(
    manifestFile,
    JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 2) + '\n'
  )
  const frames = Object.fromEntries(
    await Promise.all(
      cityKinds.map(async (kind) => {
        const relative = `art/shanhe/city-castle-${kind}.png`
        return [kind, await cityFrame(await readFile(`public/${relative}`), manifest[relative]!)]
      })
    )
  )
  await writeFile(cityFramesFile, JSON.stringify(frames, null, 2) + '\n')
  console.log(
    `[art] ${files.length} persistent copies: ${(originalBytes / 1024 ** 2).toFixed(2)} → ${(encodedBytes / 1024 ** 2).toFixed(2)} MiB`
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await compress()
}
