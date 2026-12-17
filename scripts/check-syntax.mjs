import { readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const skip = new Set(['node_modules', '.git', 'voice-kws', 'client.src', 'bench', 'previews', '.tools'])
const files = []
;(function walk(dir) {
  for (const n of readdirSync(dir)) {
    if (skip.has(n)) continue
    const p = join(dir, n)
    let st; try { st = statSync(p) } catch { continue }
    if (st.isDirectory()) walk(p)
    else if (/\.(mjs|js)$/.test(n)) files.push(p)
  }
})(root)
let bad = 0
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }) }
  catch (e) { bad++; console.error('SYNTAX FAIL', f, String(e.stderr || e.message).slice(0, 400)) }
}
console.log('syntax check:', files.length, 'files,', bad, 'failed')
process.exit(bad ? 1 : 0)
