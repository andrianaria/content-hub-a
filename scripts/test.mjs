import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readdirSync, rmSync } from 'node:fs'

const root = fileURLToPath(new URL('../', import.meta.url))
rmSync(new URL('../.cache/tests', import.meta.url), { recursive: true, force: true })
const compiler = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url))
const built = spawnSync(process.execPath, [compiler, '-p', 'tsconfig.tests.json'], { cwd: root, stdio: 'inherit' })
if (built.status !== 0) process.exit(built.status ?? 1)
const files = readdirSync(new URL('../tests/', import.meta.url)).filter((file) => file.endsWith('.test.mjs')).map((file) => 'tests/' + file)
const tested = spawnSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: process.env })
process.exit(tested.status ?? 1)
