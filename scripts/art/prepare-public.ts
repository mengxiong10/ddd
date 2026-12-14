import { createHash } from 'node:crypto'
import { cp, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'

/** CSS 保留源码路径，由 Vite 接着处理部署 base。 */
export function rewriteArtCss(css: string, assets: Readonly<Record<string, string>>): string {
  return css.replace(/url\(\s*(['"]?)\/(art\/[^'"\s)]+)\1\s*\)/g, (_, quote, path: string) => {
    const hashed = assets[path]
    if (!hashed) throw new Error(`Missing published art asset: ${path}`)
    return `url(${quote}/${hashed}${quote})`
  })
}

/** 排除编辑素材并生成内容哈希路径；只复制文件，不编码图片。 */
export async function preparePublic(
  mode: 'build' | 'dev' | 'test',
  root = process.cwd()
): Promise<{ directory: string; assets: Record<string, string> }> {
  const source = resolve(root, 'public')
  const assets: Record<string, string> = {}
  if (mode !== 'build') return { directory: source, assets }
  const target = resolve(root, 'node_modules/.cache/pwa-public-build')
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  await cp(source, target, {
    recursive: true,
    filter: (file) =>
      resolve(file) !== resolve(source, 'art/officers') &&
      resolve(file) !== resolve(source, 'art/officer-atlases.tmp') &&
      !basename(file).endsWith('generation.json') &&
      !['prompts.json', 'remaining.json', 'cao-cao.png'].includes(basename(file)),
  })
  async function hashDirectory(directory: string): Promise<void> {
    for (const entry of await readdir(resolve(target, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`
      if (entry.isDirectory()) {
        await hashDirectory(path)
      } else if (entry.isFile()) {
        const bytes = await readFile(resolve(target, path))
        const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12)
        const extension = extname(path)
        const hashed = `${path.slice(0, path.length - extension.length)}.${hash}${extension}`
        await rename(resolve(target, path), resolve(target, hashed))
        assets[path] = hashed
      }
    }
  }
  await hashDirectory('art')
  return { directory: target, assets }
}
