#!/usr/bin/env node
/**
 * Fail the release if the npm tarball is not the developer's local plugin.
 *
 * The local DSH plugin copy is the source of truth for day-to-day work. This script
 * compares every file that `npm pack` would publish with the same path under the
 * local plugin directory. Only these intentional local-vs-public differences are
 * normalised: package.json name/private/scripts, the @local module name in
 * cordis.patch.yml and client.js (DSH loads the client by the package name),
 * and the repo-only LICENSE file.
 *
 * Usage:
 *   node scripts/verify-release-match.mjs
 *   node scripts/verify-release-match.mjs --tarball path/to/dsh-screen-act-X.Y.Z.tgz
 *   SCREEN_ACT_LOCAL_DIR=/path/to/plugins/screen-act node scripts/verify-release-match.mjs
 *
 * `prepublishOnly` runs this automatically after build + tests, so `npm publish`
 * cannot upload a stale local version.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const flagValue = (name, fallback = null) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}
const asJson = argv.includes('--json')
const localRoot = path.resolve(
  flagValue('--local', process.env.SCREEN_ACT_LOCAL_DIR || path.join(repoRoot, '..', '..', 'plugins', 'screen-act')),
)

if (!fs.existsSync(path.join(localRoot, 'package.json'))) {
  if (argv.includes('--require-local')) {
    console.error(`verify-release-match: local plugin not found: ${localRoot}`)
    console.error('Pass --local <dir> or SCREEN_ACT_LOCAL_DIR=<dir>.')
    process.exit(1)
  }
  console.warn(`verify-release-match: skipped (local plugin not found: ${localRoot})`)
  process.exit(0)
}

function parsePax(buf) {
  const out = {}
  let i = 0
  while (i < buf.length) {
    let sp = i
    while (sp < buf.length && buf[sp] !== 0x20) sp++
    const len = Number(buf.toString('ascii', i, sp))
    if (!Number.isFinite(len) || len <= 0 || i + len > buf.length) break
    const rec = buf.toString('utf8', sp + 1, i + len - 1)
    const eq = rec.indexOf('=')
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1)
    i += len
  }
  return out
}

function readTarball(file) {
  let tar
  try {
    tar = zlib.gunzipSync(fs.readFileSync(file))
  } catch (error) {
    throw new Error(`cannot read npm tarball ${file}: ${error.message}`)
  }
  const files = new Map()
  let off = 0
  let pax = {}
  let gnuLong = null
  while (off + 512 <= tar.length) {
    const h = tar.subarray(off, off + 512)
    if (h.every((b) => b === 0)) break
    const name = h.toString('utf8', 0, 100).replace(/\0.*$/s, '')
    const prefix = h.toString('utf8', 345, 500).replace(/\0.*$/s, '')
    let full = prefix ? prefix + '/' + name : name
    const sizeText = h.toString('ascii', 124, 136).replace(/\0/g, '').trim()
    const size = sizeText ? parseInt(sizeText, 8) : 0
    if (!Number.isFinite(size) || size < 0) throw new Error('invalid tar header at ' + off)
    const type = String.fromCharCode(h[156] || 48)
    const data = tar.subarray(off + 512, off + 512 + size)
    if (type === 'x') {
      Object.assign(pax, parsePax(data))
    } else if (type === 'L') {
      gnuLong = data.toString('utf8').replace(/\0+$/s, '')
    } else if (type === '0' || type === '\0' || type === '7') {
      if (pax.path) full = pax.path
      if (gnuLong) full = gnuLong
      files.set(full.replace(/\\/g, '/'), data)
      pax = {}
      gnuLong = null
    }
    off += 512 + Math.ceil(size / 512) * 512
  }
  if (!files.has('package/package.json')) throw new Error('tarball has no package/package.json')
  // PAX headers are per-file; reset any stale override between members.
  const rel = new Map()
  for (const [name, data] of files) rel.set(name.replace(/^package\//, ''), data)
  return rel
}

function packRepo() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-act-verify-'))
  const args = ['pack', '--json', '--ignore-scripts', '--pack-destination', tmp]
  const r = process.platform === 'win32'
    ? spawnSync(`npm.cmd pack --json --ignore-scripts --pack-destination "${tmp}"`, { cwd: repoRoot, encoding: 'utf8', shell: true })
    : spawnSync('npm', args, { cwd: repoRoot, encoding: 'utf8' })
  if (r.status !== 0) {
    fs.rmSync(tmp, { recursive: true, force: true })
    throw new Error(`npm pack failed (${r.status}): ${(r.stderr || r.stdout || '').slice(0, 1000)}`)
  }
  try {
    const start = r.stdout.indexOf('[')
    const arr = JSON.parse(r.stdout.slice(start))
    if (!arr[0]?.filename) throw new Error('npm pack --json returned no filename')
    return { file: path.join(tmp, arr[0].filename), tmp }
  } catch (error) {
    fs.rmSync(tmp, { recursive: true, force: true })
    throw error
  }
}

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}'
  return JSON.stringify(value)
}

let tmp = null
let tarball = flagValue('--tarball')
try {
  if (!tarball) {
    const packed = packRepo()
    tarball = packed.file
    tmp = packed.tmp
  }
  const tarFiles = readTarball(tarball)
  const tarPkg = JSON.parse(tarFiles.get('package.json').toString('utf8'))
  const localPkg = JSON.parse(fs.readFileSync(path.join(localRoot, 'package.json'), 'utf8'))
  const repoPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
  const problems = []

  if (tarPkg.version !== localPkg.version) {
    problems.push(`版本号不一致：本地 ${localPkg.version} ≠ npm 包 ${tarPkg.version}（先改本地/仓库/页脚版本号）`)
  }
  if (repoPkg.version !== tarPkg.version) {
    problems.push(`仓库 package.json ${repoPkg.version} ≠ npm 包 ${tarPkg.version}`)
  }

  // package.json: name/private/scripts intentionally differ between the dev plugin
  // and the public package. Everything else must match.
  const normalisePkg = (p) => {
    const o = { ...p }
    delete o.name
    delete o.private
    delete o.scripts
    return o
  }
  const a = stable(normalisePkg(localPkg))
  const b = stable(normalisePkg(tarPkg))
  if (a !== b) {
    const keys = [...new Set([...Object.keys(localPkg), ...Object.keys(tarPkg)])]
      .filter((k) => !['name', 'private', 'scripts'].includes(k) && stable(localPkg[k]) !== stable(tarPkg[k]))
    problems.push('package.json 不一致（忽略 name/private/scripts）: ' + (keys.join(', ') || '序列化差异'))
  }

  let compared = 0
  let intentionallyLocal = 0
  let repoOnly = 0
  const missing = []
  const diffs = []
  for (const [rel, data] of [...tarFiles].sort((x, y) => x[0].localeCompare(y[0]))) {
    if (rel === 'package.json') continue
    const lp = path.join(localRoot, rel)
    if (!fs.existsSync(lp)) {
      if (rel === 'LICENSE') { repoOnly++; continue }
      missing.push(rel)
      continue
    }
    let lb = fs.readFileSync(lp)
    let tb = data
    if (rel === 'cordis.patch.yml') {
      lb = Buffer.from(lb.toString('utf8').replace(/@local\/screen-act/g, 'dsh-screen-act').replace(/\r\n/g, '\n'))
      tb = Buffer.from(tb.toString('utf8').replace(/\r\n/g, '\n'))
      intentionallyLocal++
    }
    if (rel === 'client.js') {
      // DSH client-modules 用 package 名核对 __ModuleLoader__.load 的 id：
      // 本地 link 包是 @local/screen-act，npm 包是 dsh-screen-act（repo build-client 已改写）。
      lb = Buffer.from(lb.toString('utf8').replace(/@local\/screen-act/g, 'dsh-screen-act').replace(/\r\n/g, '\n'))
      tb = Buffer.from(tb.toString('utf8').replace(/\r\n/g, '\n'))
      intentionallyLocal++
    }
    compared++
    if (!lb.equals(tb)) diffs.push(rel)
  }

  for (const d of diffs.slice(0, 30)) problems.push('内容不同: ' + d)
  if (diffs.length > 30) problems.push(`…还有 ${diffs.length - 30} 个内容不同的文件`)
  for (const m of missing.slice(0, 30)) problems.push('npm 包有、本地缺: ' + m)
  if (missing.length > 30) problems.push(`…还有 ${missing.length - 30} 个本地缺的文件`)

  const summary = {
    ok: problems.length === 0,
    local: localRoot,
    tarball,
    version: tarPkg.version,
    packageFiles: tarFiles.size,
    compared,
    repoOnlyLicense: repoOnly,
    intentionalLocalNormalisation: intentionallyLocal,
    different: diffs,
    missingInLocal: missing,
    problems,
  }
  if (asJson) console.log(JSON.stringify(summary, null, 2))
  else {
    console.log(`verify-release-match: ${tarPkg.name}@${tarPkg.version} · ${tarFiles.size} npm files`)
    console.log(`local: ${localRoot}`)
    console.log(`compared: ${compared} files (licence repo-only=${repoOnly}, module name normalised=${intentionallyLocal})`)
    if (summary.ok) console.log('OK — npm 包内容与本地一致（只忽略本地包名/private/scripts、cordis 与 client.js 的 @local 模块名、repo-only LICENSE）。')
    else {
      console.error('FAIL — 发布包不是本机版本：')
      for (const p of problems) console.error('  - ' + p)
    }
  }
  process.exitCode = summary.ok ? 0 : 1
} catch (error) {
  console.error('verify-release-match:', error.message)
  process.exitCode = 1
} finally {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
}
