import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const resourceId = '1797688520187360205'
const archiveScript = `
import os, sys, zipfile
root, destination = sys.argv[1:]
with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED) as archive:
    for directory, _, files in os.walk(root):
        for name in files:
            path = os.path.join(directory, name)
            archive.write(path, os.path.relpath(path, root))
`

let temporaryDirectory
try {
  execFileSync('hsk-cli', ['--version'], { stdio: 'inherit' })
  execFileSync('python3', ['--version'], { stdio: 'inherit' })
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  execFileSync('pnpm', ['run', 'build'], {
    stdio: 'inherit',
    env: { ...process.env, PAGES_BASE_PATH: '/', RELEASE_COMMIT: commit },
  })
  temporaryDirectory = mkdtempSync(join(tmpdir(), 'ddd-hsk-'))
  const archive = join(temporaryDirectory, 'dist.zip')
  execFileSync('python3', ['-c', archiveScript, resolve('dist'), archive], { stdio: 'inherit' })
  execFileSync(
    'hsk-cli',
    [
      'file-hosting',
      'update',
      archive,
      '--resource-id',
      resourceId,
      '--yes',
      '--entry-file',
      'index.html',
      '--format',
      'json',
    ],
    { cwd: temporaryDirectory, stdio: 'inherit' }
  )
} catch (error) {
  console.error(`花生壳发布失败：${error.message}`)
  process.exitCode = 1
} finally {
  if (temporaryDirectory) rmSync(temporaryDirectory, { recursive: true, force: true })
}
