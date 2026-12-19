import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 把 client.src/ 的部件按文件名顺序拼回根目录 client.js（DSH 的 client 入口）。
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'client.src')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const parts = readdirSync(dir).filter((n) => n.endsWith('.js')).sort()
let out = parts.map((n) => readFileSync(join(dir, n), 'utf8').replace(/\r\n/g, '\n')).join('\n')
// DSH 的 client-modules 用 package 名核对 __ModuleLoader__.load 的注册 id。
// 本地 link 插件叫 @local/screen-act，npm 包叫 dsh-screen-act：构建时按当前 package.json 的 name 改写。
if (pkg.name && pkg.name !== '@local/screen-act') {
  out = out.replaceAll("'@local/screen-act'", "'" + pkg.name + "'")
}
writeFileSync(join(root, 'client.js'), out)
console.log('client.js built from', parts.length, 'parts,', out.length, 'chars', pkg.name ? 'for ' + pkg.name : '')
