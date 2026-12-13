import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function nextVersion(current, requested) {
  if (!stableVersion.test(current)) throw new Error(`Invalid current version: ${current}`)
  const parts = current.split('.').map(BigInt)
  const index = ['major', 'minor', 'patch'].indexOf(requested)
  let target = requested
  if (index !== -1) {
    parts[index] += 1n
    for (let i = index + 1; i < parts.length; i++) parts[i] = 0n
    target = parts.join('.')
  }
  if (!stableVersion.test(target)) throw new Error('Use patch, minor, major or X.Y.Z')
  const after = target.split('.').map(BigInt)
  const before = current.split('.').map(BigInt)
  const firstDifference = after.findIndex((n, i) => n !== before[i])
  if (firstDifference === -1 || after[firstDifference] < before[firstDifference]) {
    throw new Error(`Version must increase: ${current} → ${target}`)
  }
  return target
}

function release() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const positional = args.filter((arg) => arg !== '--dry-run')
  if (positional.length !== 1)
    throw new Error('Usage: pnpm release <patch|minor|major|X.Y.Z> [--dry-run]')
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  if (git('rev-parse', '--show-prefix')) throw new Error('Run from the repository root')
  git('symbolic-ref', '--quiet', 'HEAD')
  const assertClean = () => {
    if (git('status', '--porcelain')) throw new Error('Commit or stash changes before releasing')
  }
  assertClean()
  const sourceHead = git('rev-parse', 'HEAD')
  const file = readFileSync('package.json', 'utf8')
  const pkg = JSON.parse(file)
  const version = nextVersion(pkg.version, positional[0])
  const tag = `v${version}`
  if (git('tag', '--list', tag) || git('ls-remote', '--tags', 'origin', `refs/tags/${tag}`)) {
    throw new Error(`Tag already exists: ${tag}`)
  }
  const remote = git('ls-remote', '--heads', 'origin', 'refs/heads/release')
  if (remote) {
    git('fetch', '--no-tags', 'origin', 'refs/heads/release:refs/remotes/origin/release')
    git('merge-base', '--is-ancestor', 'refs/remotes/origin/release', 'HEAD')
    const previous = JSON.parse(git('show', 'refs/remotes/origin/release:package.json'))
    nextVersion(previous.version, version)
  }
  console.log(
    `${dryRun ? '[dry-run] ' : ''}${pkg.version} → ${version}; HEAD → origin/release; tag ${tag}`
  )
  const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
  for (const task of ['typecheck', 'lint', 'test', 'test:release', 'build']) {
    execFileSync(pnpm, ['run', task], {
      stdio: 'inherit',
      env: { ...process.env, PAGES_BASE_PATH: '/ddd/', RELEASE_COMMIT: sourceHead },
    })
  }
  assertClean()
  if (git('rev-parse', 'HEAD') !== sourceHead)
    throw new Error('HEAD changed during checks; run release again')
  if (dryRun) {
    console.log('Checks passed. No version, commit, tag or push was created.')
    return
  }
  writeFileSync(
    'package.json',
    file.replace(
      /("version"\s*:\s*")[^"]+(")/,
      (_match, before, after) => `${before}${version}${after}`
    )
  )
  git('add', '--', 'package.json')
  git('commit', '-m', `chore: release ${version}`)
  git('tag', '-a', tag, '-m', `Release ${version}`)
  // Non-fast-forward and races are rejected by Git. Never force-push.
  git('push', '--atomic', 'origin', 'HEAD:refs/heads/release', `refs/tags/${tag}`)
  console.log(`Published ${tag} to release. Check the Pages workflow before announcing success.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    release()
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    console.error(
      'Release stopped. Inspect git status/log and remote refs before retrying; no automatic reset was performed.'
    )
    process.exitCode = 1
  }
}
