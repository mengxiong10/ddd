import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { nextVersion } from './release.mjs'

test('stable versions increase correctly and reject invalid or older targets', () => {
  assert.equal(nextVersion('0.1.9', 'patch'), '0.1.10')
  assert.equal(nextVersion('0.1.9', 'minor'), '0.2.0')
  assert.equal(nextVersion('0.1.9', 'major'), '1.0.0')
  assert.equal(nextVersion('0.1.9', '2.3.4'), '2.3.4')
  for (const value of ['0.1.9', '0.1.8', '0.0.99', '01.2.3', 'v1.2.3', '1.2.3-beta', 'oops']) {
    assert.throws(() => nextVersion('0.1.9', value))
  }
})

test('release publishes current code and matching tag; dry-run and failures preserve version', () => {
  const folder = mkdtempSync(join(tmpdir(), 'ddd-release-'))
  const repo = join(folder, 'source')
  const remote = join(folder, 'remote.git')
  const bin = join(folder, 'bin')
  mkdirSync(repo)
  mkdirSync(bin)
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Release test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Release test',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  }
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: repo,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  const run = (...args) =>
    spawnSync(process.execPath, ['release.mjs', ...args], { cwd: repo, env, encoding: 'utf8' })
  try {
    execFileSync('git', ['init', '--bare', remote], { stdio: 'ignore' })
    git('init', '-b', 'main')
    git('remote', 'add', 'origin', remote)
    writeFileSync(join(repo, 'package.json'), '{"version":"0.1.0"}\n')
    copyFileSync(resolve('scripts/release.mjs'), join(repo, 'release.mjs'))
    // Exercise Git/version behavior without recursively executing this repository's checks.
    writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\nexit "${RELEASE_TEST_EXIT:-0}"\n')
    chmodSync(join(bin, 'pnpm'), 0o755)
    git('add', '.')
    git('commit', '-m', 'initial game')
    const initial = git('rev-parse', 'HEAD')
    let result = run('minor', '--dry-run')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(git('rev-parse', 'HEAD'), initial)
    assert.equal(git('tag'), '')
    assert.equal(git('ls-remote', '--heads', 'origin'), '')
    env.RELEASE_TEST_EXIT = '1'
    result = run('minor')
    assert.notEqual(result.status, 0)
    assert.equal(JSON.parse(readFileSync(join(repo, 'package.json'))).version, '0.1.0')
    assert.equal(git('rev-parse', 'HEAD'), initial)
    delete env.RELEASE_TEST_EXIT
    result = run('minor')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(JSON.parse(readFileSync(join(repo, 'package.json'))).version, '0.2.0')
    assert.equal(git('rev-parse', 'v0.2.0^{}'), git('rev-parse', 'HEAD'))
    assert.equal(
      git('ls-remote', '--heads', 'origin', 'release').split(/\s/)[0],
      git('rev-parse', 'HEAD')
    )
    assert.equal(git('symbolic-ref', '--short', 'HEAD'), 'main')
    result = run('0.1.1')
    assert.notEqual(result.status, 0)
    writeFileSync(join(repo, 'uncommitted.txt'), 'keep my work')
    result = run('patch')
    assert.notEqual(result.status, 0)
    assert.equal(readFileSync(join(repo, 'uncommitted.txt'), 'utf8'), 'keep my work')
    rmSync(join(repo, 'uncommitted.txt'))
    git('checkout', '-b', 'another-session')
    git('commit', '--allow-empty', '-m', 'new remote release')
    git('push', 'origin', 'HEAD:release')
    git('checkout', 'main')
    result = run('patch')
    assert.notEqual(result.status, 0)
    assert.equal(JSON.parse(readFileSync(join(repo, 'package.json'))).version, '0.2.0')
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
