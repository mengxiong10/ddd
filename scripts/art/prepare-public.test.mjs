import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { preparePublic } from './prepare-public.ts'

test('发布资源哈希随内容变化，保留源文件并排除编辑素材', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'art-hash-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const fixtures = {
    'art/opening/cover.webp': 'first image',
    'art/opening/font.woff2': 'font bytes',
    'art/battle/terrain.json': '{"frames":[]}',
    'art/officers/1.webp': 'source portrait',
    'art/officer-atlases/officers-1.webp': 'atlas bytes',
    'art/officer-atlases/generation.json': '{}',
    'icons/icon-192.png': 'icon bytes',
  }
  for (const [path, bytes] of Object.entries(fixtures)) {
    const file = join(root, 'public', path)
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, bytes)
  }
  const first = await preparePublic('build', root)
  assert.equal(Object.keys(first.assets).length, 4)
  for (const [path, hashed] of Object.entries(first.assets)) {
    assert.match(hashed, /\.[a-f0-9]{12}\.[a-z0-9]+$/)
    assert.equal(await readFile(join(first.directory, hashed), 'utf8'), fixtures[path])
    await assert.rejects(readFile(join(first.directory, path)), { code: 'ENOENT' })
    assert.equal(await readFile(join(root, 'public', path), 'utf8'), fixtures[path])
  }
  assert.equal(await readFile(join(first.directory, 'icons/icon-192.png'), 'utf8'), 'icon bytes')
  await assert.rejects(readdir(join(first.directory, 'art/officers')), { code: 'ENOENT' })
  assert.deepEqual(await readdir(join(first.directory, 'art/officer-atlases')), [
    first.assets['art/officer-atlases/officers-1.webp'].split('/').at(-1),
  ])
  assert.deepEqual((await preparePublic('build', root)).assets, first.assets)
  await writeFile(join(root, 'public/art/opening/cover.webp'), 'changed image')
  const changed = await preparePublic('build', root)
  assert.notEqual(changed.assets['art/opening/cover.webp'], first.assets['art/opening/cover.webp'])
  assert.equal(changed.assets['art/opening/font.woff2'], first.assets['art/opening/font.woff2'])
  await assert.rejects(readFile(join(changed.directory, first.assets['art/opening/cover.webp'])), {
    code: 'ENOENT',
  })
  for (const mode of ['dev', 'test']) {
    assert.deepEqual(await preparePublic(mode, root), {
      directory: join(root, 'public'),
      assets: {},
    })
  }
})
