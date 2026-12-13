import { cp, mkdir, readdir, rm, unlink } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { checkCompressed } from './compress'

/** 构建只校验和复制现有压缩图；开发目录同时暴露原图与压缩图。 */
export async function preparePublic(mode: 'build' | 'dev' | 'test'): Promise<string> {
  if (mode !== 'build') return resolve('public')
  await checkCompressed()
  const target = resolve('node_modules/.cache/pwa-public-build')
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  await cp('public', target, {
    recursive: true,
    filter: (file) =>
      basename(file) !== 'art-compressed' &&
      !basename(file).endsWith('generation.json') &&
      !['prompts.json', 'remaining.json', 'cao-cao.png'].includes(basename(file)),
  })
  await cp('public/art-compressed', `${target}/art`, {
    recursive: true,
    filter: (file) => basename(file) !== 'generation.json',
  })
  for (const name of await readdir('public/art-compressed/shanhe')) {
    await unlink(`${target}/art/shanhe/${name.replace(/\.webp$/, '.png')}`)
  }
  return target
}
