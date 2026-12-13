import { cp, mkdir, rm } from 'node:fs/promises'
import { basename, resolve } from 'node:path'

/** 生产包排除美术生成记录。 */
export async function preparePublic(mode: 'build' | 'dev' | 'test'): Promise<string> {
  if (mode !== 'build') return resolve('public')
  const target = resolve('node_modules/.cache/pwa-public-build')
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  await cp('public', target, {
    recursive: true,
    filter: (file) =>
      !basename(file).endsWith('generation.json') &&
      !['prompts.json', 'remaining.json', 'cao-cao.png'].includes(basename(file)),
  })
  return target
}
