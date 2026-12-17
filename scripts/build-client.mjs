import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 把 client.src/ 的部件按文件名顺序拼回根目录 client.js（DSH 的 client 入口）。
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'client.src')
const parts = readdirSync(dir).filter((n) => n.endsWith('.js')).sort()
const out = parts.map((n) => readFileSync(join(dir, n), 'utf8').replace(/\r\n/g, '\n')).join('\n')
writeFileSync(join(root, 'client.js'), out)
console.log('client.js built from', parts.length, 'parts,', out.length, 'chars')
