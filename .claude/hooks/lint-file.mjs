import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8'))
const file = input.tool_input?.file_path ?? ''

if (/\.(ts|mts|mjs|js|vue)$/.test(file) && !file.includes('/node_modules/')) {
  const result = spawnSync('pnpm', ['exec', 'eslint', '--fix', '--no-warn-ignored', file], { encoding: 'utf8' })
  if (result.status !== 0) {
    process.stderr.write(result.stdout + result.stderr)
    process.exit(2)
  }
}
