import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8'))
const changes = spawnSync('git', ['status', '--porcelain', '--', '*.ts', '*.vue'], { encoding: 'utf8' }).stdout.trim()

if (!input.stop_hook_active && changes) {
  const result = spawnSync('pnpm', ['typecheck'], { encoding: 'utf8' })
  if (result.status !== 0) {
    process.stderr.write(result.stdout + result.stderr)
    process.exit(2)
  }
}
