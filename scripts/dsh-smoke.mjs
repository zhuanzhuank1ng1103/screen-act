// DSH 版本加载冒烟（CI 用）：
// 用指定版本的 @deepseek-ai/dsh CLI 在临时 DSH_HOME + 全新 profile 里装本仓库的 screen-act，
// 起 web profile，确认 /screen-act/sessions 路由 200（插件真的 load 了）且 /screen-act/selfcheck 有响应。
//
// 用法：node scripts/dsh-smoke.mjs [dshVersion]
//       默认 dshVersion = process.env.DSH_SMOKE_VERSION || '0.3.0-rc.4'
// 退出码 0 = 通过。

import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawn } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const version = process.argv[2] || process.env.DSH_SMOKE_VERSION || '0.3.0-rc.4'
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const bundleName = pkg.name
const base = mkdtempSync(join(tmpdir(), 'dsh-smoke-'))
const home = join(base, 'home')
const profile = 'smoke'

function run(cmd, args, opts = {}) {
  const r = execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts })
  return r
}

function npm(args) {
  // Windows 上 npm 是 npm.cmd，需要 shell
  return execFileSync('npm', args, { cwd: base, stdio: ['ignore', 'inherit', 'inherit'], shell: true })
}

async function main() {
  mkdirSync(home, { recursive: true })
  writeFileSync(join(base, 'package.json'), JSON.stringify({ name: 'dsh-smoke-install', private: true }))
  console.log('[smoke] installing @deepseek-ai/dsh@' + version + ' ...')
  npm(['install', '@deepseek-ai/dsh@' + version, '--no-audit', '--no-fund'])
  const bin = join(base, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  const env = { ...process.env, DSH_HOME: home }
  delete env.SCREEN_ACT_REQUIRE_OCR_MODEL

  console.log('[smoke] creating temp web profile ...')
  run(process.execPath, [bin, '--profile', profile, '--from-default-profile', 'web', '--help'], { env })
  const profDir = join(home, 'profiles', profile)
  // pnpm 11 默认不跑依赖的 build 脚本；onnxruntime-node 需要
  appendFileSync(join(profDir, 'pnpm-workspace.yaml'), '\nallowBuilds:\n  onnxruntime-node: true\n')

  console.log('[smoke] adding screen-act from repo (' + root + ') ...')
  run(process.execPath, [bin, 'plugin', '--profile', profile, 'add', root], { env })

  console.log('[smoke] dump-config check ...')
  const dump = execFileSync(process.execPath, [bin, '--profile', profile, '--dump-config'], { env, encoding: 'utf8' }).toString()
  if (!dump.includes(bundleName)) throw new Error('dump-config 里没有 ' + bundleName)
  if (/incompatible-version|skipping profile bundle/i.test(dump)) throw new Error('dump-config 出现不兼容提示')

  // 起 web profile
  const port = 50000 + Math.floor(Math.random() * 9000)
  console.log('[smoke] starting web profile on port ' + port + ' ...')
  const child = spawn(process.execPath, [bin, '--profile', profile, '--port', String(port), '--no-open'], { env })
  let out = ''
  let err = ''
  child.stdout.on('data', (d) => { out += String(d) })
  child.stderr.on('data', (d) => { err += String(d) })

  const deadline = Date.now() + 120000
  let url = ''
  while (Date.now() < deadline) {
    const m = /dsh web:\s*(http:\/\/\S+)/.exec(out)
    if (m) { url = m[1]; break }
    if (child.exitCode !== null) throw new Error('web profile exited early: ' + err.slice(-1000))
    await new Promise((r) => setTimeout(r, 500))
  }
  if (!url) throw new Error('timeout waiting for dsh web URL; stderr tail: ' + err.slice(-1000))

  // token URL → set-cookie
  const landing = await fetch(url, { redirect: 'manual' })
  const setCookies = typeof landing.headers.getSetCookie === 'function' ? landing.headers.getSetCookie() : []
  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ')
  if (!cookie) throw new Error('no cookie from token URL (status ' + landing.status + ')')

  const baseUrl = 'http://127.0.0.1:' + port
  // 路由可能比 dsh web: URL 晚挂上（插件 apply 异步），轮询最多 60 秒
  let sRes, sText = ''
  const waitStart = Date.now()
  for (;;) {
    sRes = await fetch(baseUrl + '/screen-act/sessions', { headers: { cookie } })
    sText = await sRes.text()
    if (sRes.status === 200) break
    if (Date.now() - waitStart > 60000) {
      console.log('[smoke] sessions route still ' + sRes.status + ' after 60s')
      console.log('[smoke] web stdout tail:\n' + out.slice(-2000))
      console.log('[smoke] web stderr tail:\n' + err.slice(-2000))
      throw new Error('screen-act route not OK (HTTP ' + sRes.status + ')')
    }
    await new Promise((r) => setTimeout(r, 1000))
  }
  console.log('[smoke] /screen-act/sessions -> ' + sRes.status + ' ' + sText.slice(0, 200))
  if (!JSON.parse(sText).ok) throw new Error('screen-act route returned not ok')

  const cRes = await fetch(baseUrl + '/screen-act/selfcheck', { headers: { cookie } })
  const cText = await cRes.text()
  let report = null
  try { report = JSON.parse(cText) } catch { }
  console.log('[smoke] /screen-act/selfcheck -> HTTP ' + cRes.status + ' summary: ' + (report?.summary || cText.slice(0, 200)))
  if (cRes.status !== 200 || !report || !Array.isArray(report.checks)) throw new Error('selfcheck route not responding properly')
  const byStatus = {}
  for (const c of report.checks) byStatus[c.status] = (byStatus[c.status] || 0) + 1
  console.log('[smoke] selfcheck checks: ' + JSON.stringify(byStatus))

  console.log('[smoke] PASS: DSH ' + version + ' loads screen-act ' + ' (checks: ' + report.checks.map((c) => c.id + ':' + c.status).join(', ') + ')')
  return child
}

let childRef = null
try {
  childRef = await main()
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(childRef.pid), '/T', '/F'], { stdio: 'ignore' })
    else childRef.kill('SIGKILL')
  } catch {
    // Windows runner 上子进程可能已经自己退出：收尾的 taskkill 失败不能推翻已经 PASS 的 smoke。
    try { childRef.kill() } catch { }
  }
  await new Promise((r) => setTimeout(r, 500))
  try { rmSync(base, { recursive: true, force: true }) } catch { }
  process.exit(0)
} catch (e) {
  console.error('[smoke] FAIL: ' + (e && e.stack || e))
  if (childRef) { try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(childRef.pid), '/T', '/F'], { stdio: 'ignore' }); else childRef.kill('SIGKILL') } catch { } }
  process.exit(1)
}
