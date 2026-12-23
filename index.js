// screen-act · local-first desktop presence, aesthetics and stability batch
/**
 * screen-act · Host 插件
 *
 * 只做「识屏」：screen_look 把 CUA 窗口截图交给本地 RapidOCR，
 * 返回每行文字和它中心点的截图像素坐标。点击/输入仍由官方 CUA 的
 * cua_run_code 完成，本插件不截屏、不发送任何输入、不联网。
 */
import { look, lookDelta, lookTargets, lookMarks, cropImage, gridImage, elementsInShot, close, warmOcrModels, ocrModelBytes, preloadOcrEngine } from './lib/ocr.mjs'
import { readElements } from './lib/uia.mjs'
import { analyzeShotForBlank, captureGdiFallback, captureGdiWindow } from './lib/gdi-capture.mjs'
import { createProgressGuard } from './lib/progress-guard.mjs'
import { startOverlay, stopOverlay, sendOverlay, overlayStatus, shotToScreen, checkRuntimeDeps, setOverlayLastError } from './lib/overlay.mjs'
import { zipStore } from './lib/diag-zip.mjs'
import { recordVoice, playWav } from './lib/voice.mjs'
import { createInterruptGate } from './lib/interrupt-gate.mjs'
import { statusPhraseForEvent, createStatusPhraseGate } from './lib/status-phrases.mjs'
import { createCuriousLead } from './lib/curious-lead.mjs'
import * as takeoverTrace from './lib/takeover-trace.mjs'
import { classifyError } from './lib/error-classify.mjs'
import { PHASE, PHASE_TO_LOOK, PHASE_TTL, phaseForAct, screenActionOutcome, phaseBubbleText, safeTaskLabel, lookShouldCoexist, createPhaseController } from './lib/task-phase.mjs'
import { voiceToggleIntent, canSpeakNow, canAutoSpeakAfterTurn, canStartCapture, wakeThresholdOf, VOICE_WAKE_THRESHOLDS } from './lib/voice-state.mjs'
import { voiceSpeakableText } from './lib/voice-speak-text.mjs'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { existsSync, readdirSync, readFileSync, statSync, mkdirSync, writeFileSync, rmSync, renameSync, appendFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { homedir, release, tmpdir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import z from '@deepseek-ai/schemastery'

export const inject = ['tools']
// 现代代际形象：V1 经典三只升级后也走这一套，共享情绪、眨眼、richMood + 招牌动作。
const MODERN_COMPANION_SHAPES = new Set(['blob', 'star', 'cloud', 'cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth', 'doll_red', 'doll_gray', 'doll_plum'])
// V3 的 sleepy / curious / shy 三个扩展表情；V2 已补齐八表情，现在全现代代际共用。

// ---- v0.60/0.61：语音唤醒栈（45MB）按需下载：清单、SHA-256 校验、重试、解压兜底、状态 ----
const VOICE_KWS_BUNDLED_DIR = join(dirname(fileURLToPath(import.meta.url)), 'voice-kws')
const VOICE_KWS_ASSET = {
  version: '1',
  bytes: 22680321,
  sha256: '845e60d4bf17c285536a7600abba047ca349d538dec27acbb2b9a99407ce567d',
  url: 'https://github.com/zhuanzhuank1ng1103/screen-act/releases/download/voice-kws-v1/voice-kws-v1.zip',
}
function voiceKwsAssetUrl() { return String(process.env.SCREEN_ACT_VOICE_KWS_URL || '').trim() || VOICE_KWS_ASSET.url }
let voiceKwsModulesCache = null
let voiceKwsDownloadPromise = null
let voiceKwsDownloadPct = -1
let voiceKwsStarting = false
let voiceKwsLastError = ''

function voiceKwsLocalDir() {
  const userDir = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'screen-act', 'voice-kws')
  for (const d of [VOICE_KWS_BUNDLED_DIR, process.env.SCREEN_ACT_VOICE_KWS_DIR || '', userDir]) {
    if (d && existsSync(join(d, 'engine.mjs'))) return d
  }
  return ''
}

function voiceKwsInstalledVersion(dir) {
  try { return String(JSON.parse(readFileSync(join(dir, 'voice-kws.json'), 'utf8')).version || '') } catch { return '' }
}

function voiceKwsState() {
  const dir = voiceKwsLocalDir()
  return {
    installed: Boolean(dir),
    dir: dir || '',
    bundled: dir === VOICE_KWS_BUNDLED_DIR,
    version: dir ? voiceKwsInstalledVersion(dir) : '',
    downloading: Boolean(voiceKwsDownloadPromise),
    percent: voiceKwsDownloadPct,
    lastError: voiceKwsLastError,
    asset: { version: VOICE_KWS_ASSET.version, bytes: VOICE_KWS_ASSET.bytes, sha256: VOICE_KWS_ASSET.sha256 },
    url: voiceKwsAssetUrl(),
    wake: { keyword: voiceKwsKeyword || '', ready: voiceKwsReady, error: voiceWakeLastError || '', aec: voiceKwsAec },
    voice: {
      state: lastVoiceUiState, lastTiming: voiceLastTiming || null, lastText: voiceLastText || '',
      selection: (() => {
        try {
          const s = screenHostCtx?.get?.('speechToText')?.snapshot?.()?.selection
          return s ? { mode: String(s.mode || ''), providerId: String(s.providerId || ''), language: String(s.language || '') } : null
        } catch { return null }
      })(),
    },
  }
}

async function checkVoiceKeyword(text) {
  const k = String(text ?? '').trim()
  if (!k) return { ok: false, error: '唤醒词不能为空' }
  const compact = k.replace(/\s+/g, '')
  if (Array.from(compact).length < 2) return { ok: false, error: '太短了，至少 2 个字（建议 3–4 个）' }
  if (Array.from(compact).length > 12) return { ok: false, error: '太长了，建议 2–6 个音节' }
  const common = new Set(['你好', '好的', '嗯', '喂', '嗨', 'hello', 'hi', 'ok', 'okay', '停下', '退出'])
  if (common.has(compact.toLowerCase())) return { ok: false, error: '这个词平时太常说了，容易误唤醒；换一个 3 个字以上的吧' }
  const dir = voiceKwsLocalDir()
  if (!dir) return { ok: false, error: '语音组件未找到，请重新安装或更新 screen-act' }
  try {
    const mod = await import(pathToFileURL(join(dir, 'keywords.mjs')).href)
    const ctx = mod.contextFromFiles(join(dir, 'model'))
    mod.tokenizeKeyword(k, ctx, 'wake')
    return { ok: true, keyword: k }
  } catch (error) {
    return { ok: false, error: '这个唤醒词读不出来：' + String(error?.message || error).slice(0, 100) }
  }
}

function voiceKwsArchiveProblem(buf) {
  if (buf.length !== VOICE_KWS_ASSET.bytes) return '大小不对（' + buf.length + '，应为 ' + VOICE_KWS_ASSET.bytes + '）'
  const h = createHash('sha256').update(buf).digest('hex')
  if (h !== VOICE_KWS_ASSET.sha256) return 'SHA-256 校验不对'
  return ''
}

async function loadVoiceKwsModules() {
  const dir = voiceKwsLocalDir()
  if (!dir) throw new Error('voice-kws 未安装：启用语音会自动下载，或设 SCREEN_ACT_VOICE_KWS_DIR')
  if (voiceKwsModulesCache && voiceKwsModulesCache.dir === dir) return voiceKwsModulesCache
  // Windows：voice-kws 的 sherpa-onnx 自带 onnxruntime.dll，若先于 RapidOCR 的 onnxruntime-node 加载，
  // 后者会报 “The operating system cannot run %1.”（已实测）。所以在导入语音组件前先确保 OCR 引擎初始化。
  // globalThis 缓存：OCR 已热身时这里只是 await 一个已完成的 Promise。
  try { await preloadOcrEngine() } catch { }
  const [eng, vad] = await Promise.all([
    import(pathToFileURL(join(dir, 'engine.mjs')).href),
    import(pathToFileURL(join(dir, 'vad-record.mjs')).href),
  ])
  voiceKwsModulesCache = { dir, startKeywordEngine: eng.startKeywordEngine, recordWithSilero: vad.recordWithSilero }
  return voiceKwsModulesCache
}

function runVoiceProcess(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true })
    let err = ''
    if (p.stderr) p.stderr.on('data', (d) => { if (err.length < 4000) err += String(d) })
    p.on('error', reject)
    p.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(cmd + ' 失败（code ' + code + '）：' + err.slice(0, 200).trim()))
    })
  })
}

async function extractVoiceZip(zip, dest) {
  try {
    await runVoiceProcess('tar', ['-xf', zip, '-C', dest])
    return
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  // Windows 10 1803 之前没有 bsdtar：用 .NET ZipFile。
  // 不要用 Expand-Archive：从 Node spawn 的 powershell 可能加载不了那个模块（0.60 实测）。
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'"
  const ps = 'Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory(' + q(zip) + ',' + q(dest) + ')'
  await runVoiceProcess('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps])
}

async function ensureVoiceKws(opts = {}) {
  if (!opts.force) {
    const have = voiceKwsLocalDir()
    if (have) return have
  }
  if (voiceKwsDownloadPromise) return voiceKwsDownloadPromise
  voiceKwsDownloadPromise = (async () => {
    const baseDir = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'screen-act')
    const dest = join(baseDir, 'voice-kws')
    const tmpDir = join(baseDir, 'voice-kws.tmp-' + process.pid)
    const zip = join(tmpdir(), 'screen-act-voice-kws-' + process.pid + '.zip')
    let lastErr = null
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        voiceKwsLastError = ''
        voiceKwsDownloadPct = -1
        try { sendOverlay('STATUS spin|' + (attempt > 1 ? '语音组件下载失败，正在重试…' : '首次使用语音：正在下载语音组件…')) } catch { }
        let res
        try { res = await fetch(voiceKwsAssetUrl(), { redirect: 'follow' }) } catch (error) { throw new Error('联网失败：' + String(error?.message || error).slice(0, 120)) }
        if (!res.ok || !res.body) throw new Error('下载失败 HTTP ' + res.status)
        const reader = res.body.getReader()
        const chunks = []
        let got = 0
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          chunks.push(Buffer.from(value))
          got += value.length
          const pct = Math.min(99, Math.round(got / VOICE_KWS_ASSET.bytes * 100))
          if (pct !== voiceKwsDownloadPct) { voiceKwsDownloadPct = pct; try { sendOverlay('STATUS spin|正在下载语音组件… ' + pct + '%') } catch { } }
        }
        const buf = Buffer.concat(chunks)
        const problem = voiceKwsArchiveProblem(buf)
        if (problem) throw new Error(problem)
        await writeFile(zip, buf)
        rmSync(tmpDir, { recursive: true, force: true })
        mkdirSync(tmpDir, { recursive: true })
        await extractVoiceZip(zip, tmpDir)
        if (!existsSync(join(tmpDir, 'engine.mjs'))) throw new Error('解压完找不到 engine.mjs')
        rmSync(dest, { recursive: true, force: true })
        mkdirSync(baseDir, { recursive: true })
        renameSync(tmpDir, dest)
        try { await unlink(zip) } catch { }
        voiceKwsModulesCache = null
        voiceKwsLastError = ''
        voiceKwsDownloadPct = -1
        try { sendOverlay('STATUS ok|语音组件已就绪') } catch { }
        return dest
      } catch (error) {
        lastErr = error
        try { await unlink(zip) } catch { }
        try { rmSync(tmpDir, { recursive: true, force: true }) } catch { }
        if (attempt < 2) { try { sendOverlay('STATUS spin|语音组件下载失败，重试…') } catch { } }
      }
    }
    voiceKwsLastError = String(lastErr?.message || lastErr).slice(0, 300)
    noteError('voiceKwsDownload', lastErr)
    try { sendOverlay('STATUS warn|语音组件下载失败：' + voiceKwsLastError.slice(0, 60)) } catch { }
    throw lastErr
  })().finally(() => { voiceKwsDownloadPromise = null })
  return voiceKwsDownloadPromise
}


const PLUGIN_VERSION = (() => { try { return String(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version || '') } catch { return '' } })()
const recentErrors = []
function noteError(where, error) {
  try {
    const cls = classifyError(error)
    recentErrors.push({ at: new Date().toISOString(), where, message: String((error && error.message) || error).slice(0, 500), category: cls.kind, hint: cls.hint })
    if (recentErrors.length > 25) recentErrors.shift()
  } catch { }
}

// DSH 原生 Config：这些字段都是 volatile（改了立即生效，不重载插件）。
// 默认值就是 v0.18.3 的行为，不打开设置页时观感完全不变。
export const Config = z.object({
  autoStart: z.boolean().default(true).volatile(),
  showCompanion: z.boolean().default(true).volatile(),
  // 默认隐藏于截图/远程画面；需要远程操控时可在 设置→小伙伴设置 打开。
  showInCapture: z.boolean().default(false).volatile(),
  // auto = 跟随 DSH 的 ui-theme；light = 白色悬浮会话框；dark = 深色悬浮会话框。
  drawerTheme: z.union(['auto', 'light', 'dark']).default('auto').volatile(),
  // 悬浮会话框顶部显示的短名：默认「主会话」。2–6 个字；完整会话名在悬浮会话框标题悬停时可见。
  drawerLabel: z.string().default('主会话').volatile(),
  // 全局热键：留空（空字符串）= 关闭该热键。默认停止用当前空闲的 Ctrl+Alt+S。
  hotkeysEnabled: z.boolean().default(true).volatile(),
  hotkeyInput: z.string().default('Ctrl+Alt+Space').volatile(),
  hotkeyVoice: z.string().default('Ctrl+Alt+V').volatile(),
  hotkeyStop: z.string().default('Ctrl+Alt+S').volatile(),
  autoStatus: z.boolean().default(true).volatile(),
  // v0.34 行为开关（默认全开；可在 设置 → 小伙伴设置 → 界面与显示 里关掉）
  fullscreenYield: z.boolean().default(true).volatile(),
  topmostReassert: z.boolean().default(true).volatile(),
  takeoverGuard: z.boolean().default(true).volatile(),
  yieldWaitMs: z.number().default(5000).volatile(),
  trayStatus: z.boolean().default(false).volatile(),
  lookGlow: z.boolean().default(true).volatile(),
  lookFeedback: z.union(['both', 'glow', 'bubble']).default('both').volatile(),
  feedbackDensity: z.union(['quiet', 'normal', 'detailed']).default('normal').volatile(),
  narrateBubbles: z.boolean().default(false).volatile(),
  bubbleMaterial: z.string().default('cloud').volatile(),
  bubbleOpacity: z.number().default(100).volatile(),
  lookGlowTheme: z.string().default('classic').volatile(),
  // v0.49 状态光效光效调节：厚度 slimming→超厚；速度；强度
  lookGlowWidth: z.string().default('thick').volatile(),
  lookGlowSpeed: z.string().default('calm').volatile(),
  lookGlowStrength: z.string().default('standard').volatile(),
  glow: z.union(['off', 'soft', 'strong']).default('soft').volatile(),
  // 圆团配色：original = 初代色（初代绿绿团 / v2 奶白，保留）。本体、各表情和光晕一起变色，眼睛/泪滴不变。
  companionColor: z.union(['original', 'ocean', 'lavender', 'peach', 'amber', 'sakura', 'cloud', 'mint', 'butter', 'cocoa', 'custom']).default('original').volatile(),
  companionCustomColor: z.string().default('#67CDB4').volatile(),
  companionShape: z.union(['blob', 'star', 'cloud', 'cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth', 'doll_red', 'doll_gray', 'doll_plum']).default('doll_red').volatile(),
  // 小伙伴整体大小：1.2–2.4 倍（120% = 默认 96×1.2 px），设置页输入框用。
  companionScale: z.number().default(1.2).volatile(),
  reduceMotion: z.boolean().default(false).volatile(),
  moodRichness: z.union(['standard', 'quiet']).default('standard').volatile(),
  fontSize: z.union(['standard', 'large']).default('standard').volatile(),
  // 「重置位置」按钮用的一次性令牌：值变了 → host 给 overlay 发 RESET_POSITION
  resetPositionToken: z.string().default('').volatile(),
  // 桌面圆团/输入条/状态只跟随这一个会话。留空 = 尚未接入；首次调用 screen_look/screen_hud 会自动接入。
  // 设置页的「接入的会话」下拉通过 DSH 原生 configForms 写这个字段。
  ownerSessionId: z.string().default('').volatile(),
  // 语音：默认不占麦克风；按 Ctrl+Alt+V 才开录。语音发起的这一轮回复会朗读（可关）。
  voiceEnabled: z.boolean().default(true).volatile(),
  voiceAutoSpeak: z.boolean().default(true).volatile(),
  // 说完后静音多久自动结束这句（慢的人可选 2.5 秒；绝不缩短默认 1.5 秒）
  voiceEndSilenceMs: z.union([1000, 1500, 2500]).default(1500).volatile(),
  // 回答结束后自动进入「下一句」窗口（20 秒）；默认关，用户自己开
  voiceContinuous: z.boolean().default(false).volatile(),
  // button = 点悬浮会话框里的语音键；realtime = 本地流式 KWS 等唤醒词（默认“小伙伴”）
  voiceMode: z.union(['button', 'realtime']).default('button').volatile(),
  voiceWake: z.boolean().default(false).volatile(),
  voiceInterruptKeyword: z.string().default('小伙伴').volatile(),
  // 唤醒词 KWS 阈值：strict 0.35 / standard 0.25 / high 0.15（默认，更灵敏） / max 0.08
  voiceWakeSensitivity: z.union(['strict', 'standard', 'high', 'max']).default('high').volatile(),
})

// apply() 时保存 host ctx：只有极少数「OCR 不可靠」的调用才会用它把截图作为图像块交给模型（DSH 原生识图）。
let screenHostCtx = null
let overlayRecentSteers = []
let autoStateTimer = null
let autoStateLastKey = ''
const statusPhraseGate = createStatusPhraseGate()
let lastStatusPhrase = ''
let autoStateInFlight = false
let screenConfig = null
let lastOverlayConfigKey = ''
let lastResetToken = ''
let ownerSession = ''            // 唯一的接入会话（owner）；持久化在 Config.ownerSessionId
let ownerAgent = null            // 最近一次以 owner 身份调用工具时的 Agent（只用于自检时看该 agent 的工具范围）
let lastCuaCheck = null          // { sessionId, hasCua, at } — 最近一次会话内自检确认的 cua_run_code 可用性（供设置页 HTTP 自检）
let ownerClaimInFlight = null
let ownerWatchTimer = null
let ownerValidity = true
let ownerTitle = ''
let chatPushTimer = null
let chatPushBusy = false
let drawerPushTimer = null
let lastDrawerJson = ''
// P4: per-session turn trace (metadata only; never typed values). Reset only when THAT session starts
// a new turn, so switching 接入会话 back to a previous test session still shows its last turn.
let turnTraces = new Map()
let turnTraceSeq = 0
// diagnostics: recent phase transitions (metadata only, no typed values)
let taskPhaseHistory = []
let lastTaskPhaseInfo = null
let lastNoChangeGuardAt = 0
function resetTurnTrace(sessionId = ownerSession) {
  const key = String(sessionId || '')
  if (!key) return
  turnTraces.set(key, [])
  turnTraceSeq = 0
  lastDrawerJson = ''
}
function recordTurnTrace(phase, args, outcome, sessionId = ownerSession) {
  try {
    const key = String(sessionId || '')
    if (!key) return
    const shown = phase
    const text = phaseBubbleText(shown, args || {}, outcome || null)
    if (!text) return
    const list = turnTraces.get(key) || []
    const before = list.length
    list.push({
      id: ++turnTraceSeq, seq: turnTraceSeq, phase: shown, act: String(args?.act || ''), text,
      windowNameSafe: safeTaskLabel(args?.window, 24), targetNameSafe: safeTaskLabel(args?.name || args?.automationId, 24),
      ok: outcome?.ok !== false, errorKind: String(outcome?.error || ''), ms: null,
      ...(outcome?.uiChanged === true || outcome?.uiChanged === false ? { uiChanged: outcome.uiChanged } : {}),
    })
    if (list.length > 20) list.splice(0, list.length - 20)
    turnTraces.set(key, list)
    while (turnTraces.size > 8) { const oldest = turnTraces.keys().next().value; if (oldest === key) break; turnTraces.delete(oldest) }
    lastDrawerJson = ''
    try { pushDrawerState() } catch { }
    try {
      if (before === 19 && list.length === 20) sendOverlay('TOAST 已经走到第 20 步啦，要不要先停下来看看这一页？')
      const recent = list.slice(-3)
      const same = recent.length === 3 && recent.every((e) => e.ok === true && e.uiChanged === false && e.act === 'invoke' && e.windowNameSafe === recent[0].windowNameSafe && e.targetNameSafe === recent[0].targetNameSafe)
      if (same && Date.now() - lastNoChangeGuardAt > 10000) {
        lastNoChangeGuardAt = Date.now()
        sendOverlay('TOAST 界面好像没有变化，要不要换个方法试试？')
      }
    } catch { }
  } catch { }
}
// P5: candidate/target outline on the overlay. Purely visual; click-through; short TTL.
function sendTaskHighlight(outcome) {
  try {
    const cands = Array.isArray(outcome?.candidateRects) ? outcome.candidateRects : []
    const hit = Array.isArray(outcome?.hitRect) ? [outcome.hitRect] : []
    const rects = cands.length ? cands : hit
    if (!rects.length || !overlayStatus().running) return
    const body = rects.slice(0, 8).map((r) => r.map((n) => Math.round(Number(n))).join(',')).join(';')
    const ttl = cands.length ? 1200 : 350
    sendOverlay(`HILITE ${ttl} ${body}`)
    ownHighlightUntil = Math.max(ownHighlightUntil, Date.now() + ttl)
    syncLookDual()
    if (ownHighlightTimer) clearTimeout(ownHighlightTimer)
    ownHighlightTimer = setTimeout(() => {
      ownHighlightTimer = null
      if (Date.now() >= ownHighlightUntil) ownHighlightUntil = 0
      syncLookDual()
    }, ttl + 80)
    try { ownHighlightTimer.unref?.() } catch { }
  } catch { }
}
let lastDrawerBgSent = ''
let transcript = { owner: '', items: [], seq: 0, loading: false, pending: [], loadedOnce: false, rev: 0 }
let streamFollow = { owner: '', text: '', running: false, abort: null, gen: 0 }
let agentStreamText = ''
let agentStreamOwner = ''
let drawerSessions = []
let drawerSessionsAt = 0
let permissionOptions = []
let permissionCurrent = ''
let permissionSyncedAt = 0
let waitingGlowShown = false
let lastGratefulAt = 0
// —— V2+ 的 moodDirector：基础表情只有一个出口，带可选 TTL ——
// 过程态 thinking 由 turn/start、turn/end 管；happy/surprised/grateful 是瞬间情绪，到点回 neutral（待机）。
let moodDirectorTimer = null
let moodDirectorGen = 0
let curiousLead = null
let pendingGratefulAt = 0
let autoIdleSince = 0
let autoSleepySent = false
function setCompanionMood(mood, ttlMs = 0) {
  try {
    // 任何别的心情指令都先取消「好奇 → 思考」的待切定时器；旧定时器不能在
    // turn/end 或手动 mood 之后，再把小人翻回 thinking。
    if (curiousLead) curiousLead.cancelPending()
    if (!MODERN_COMPANION_SHAPES.has(readUiConfig().companionShape)) return false
    if (moodDirectorTimer) { clearTimeout(moodDirectorTimer); moodDirectorTimer = null }
    const gen = ++moodDirectorGen
    const ok = sendOverlay('MOOD ' + mood)
    if (ttlMs > 0) {
      moodDirectorTimer = setTimeout(() => {
        if (gen !== moodDirectorGen) return
        moodDirectorTimer = null
        try { setCompanionMood('neutral') } catch { }
      }, ttlMs)
    }
    return ok
  } catch { return false }
}
curiousLead = createCuriousLead({ setMood: (mood) => setCompanionMood(mood) })
let permissionCatalogAt = 0
let questionGate = null
let approvalGate = null
let cuaAuthNotices = new Map()
// P15：审批/提问刚答完的宽限（ms 时间戳）。用鼠标点「允许」后紧接着的输入不算接管。
let lastUserDecisionAt = 0
let drawerQueue = []
let drawerQueueKey = ''
const chatAttachmentCache = new Map()
const sentChatAssets = new Set()
let chatSharpPromise = null

import { TOOL_DESCRIPTION } from './lib/descriptions.mjs'

const TOOL = {
  name: 'screen_look',
  description: TOOL_DESCRIPTION,
  // G7（0.63.5）：只在 screen_look 可见时显示的系统指引——把“读字先 screen_look”变成默认工作法。
  guidance: {
    section: 'screen-act: look-first',
    order: 'TOOL_COMPUTER_USE',
    text: '【观察顺序】先 getAccessibilityTree（UIA，快、0 token）。树里有文字/文件名/控件名就直接用；UIA 树没有或不够（canvas/图片/自绘/终端）再用 screen_look（本地 OCR，0 token，带坐标）。【screen_look 用法】在 cua_run_code 里 const shot = await win.getScreenshot()，等它返回后，下一回合直接调用 screen_look 工具：screen_look({shot: shot.path, key: win.windowId, targets:[...]})。注意：screen_look 不能在 cua_run_code 的代码沙箱里调用（ReferenceError），它是独立工具。targets+window 会先试 UIA（全命中直接返回），否则 OCR。不要只 inspect 整屏图。【少回合】一个 cua_run_code 程序里尽量把 读→判→做→确认 串完（getAccessibilityTree → setValue/click → getAccessibilityTree）；不要每做一步就回模型。一次回复可有多条操作。click+typeText 没生效时改试 win.setValue(ref, 文字)。【图像预算】能用 UIA elements 的别截图；要截图只取 region/crop 小块，别反复整屏 inspect。【不要过度验证】screen_look 的 OCR 行就是结果——读到目标就直接回答（最多一次必要确认）；不要滚动/刷新/像素分析。',
  },
  parameters: {
    type: 'object',
    properties: {
      shot: {
        type: 'string',
        description: 'CUA 窗口截图的路径（cua_run_code 里 window.getScreenshot() 返回对象的 path）。',
      },
      key: {
        type: 'string',
        description: '可选（建议传）：同一窗口的稳定标识，比如 win.windowId。传入后与上次同 key 的画面做差分：没变一句话，变了只读变化区。',
      },
      full: {
        type: 'boolean',
        description: '可选：true 强制整屏重读，忽略该 key 的上次画面。',
      },
      query: {
        type: 'string',
        description: '可选：只返回包含这段文字的行（忽略大小写）。',
      },
      targets: {
        type: 'array',
        items: { type: 'string' },
        maxItems: 24,
        description: '可选（省 token 的定位模式）：要定位的文字列表，只返回它们的中心点坐标；未命中的给最接近候选。给了 targets 就不吐整屏文字，也不走差分。',
      },
      marks: {
        type: 'boolean',
        description: '可选：true 时把候选文字框编号画到截图上，返回标注图路径和编号清单；你 inspect 标注图后说「点 #7」，再按清单里 #7 的坐标点击。配合 targets 只标注目标文字。',
      },
      expect: {
        type: 'array',
        items: { type: 'string' },
        maxItems: 24,
        description: '可选（操作后确认）：这些文字现在应该出现在屏上。返回 ✔/✘ 和「出现了 / 在屏上 / 没出现」。配合 key 能区分「刚出现」和「本来就在」。',
      },
      expectGone: {
        type: 'array',
        items: { type: 'string' },
        maxItems: 24,
        description: '可选（操作后确认）：这些文字现在应该消失。返回 ✔/✘ 和「已消失 / 还在（没消失）」。',
      },
      crop: {
        type: 'array',
        items: { type: 'number' },
        minItems: 4,
        maxItems: 4,
        description: '可选（看图模式）：[x, y, w, h]，把这块切出来存成 PNG 并返回路径，供你 inspect 看图标/图片/图表。不给就切整屏。',
      },
      zoom: {
        type: 'number',
        description: '可选：放大倍数（默认 crop 时 2，region 识别时可设 2–4 改善小字识别）。坐标会自动换算回原截图空间。',
      },
      grid: {
        type: 'boolean',
        description: '可选（取景）：true 时把截图切成带编号的格子（A1、B2…）并画在图上，返回标注图与每格矩形；你按图选定格子后，把该格矩形传给 crop 就能放大看清。',
      },
      cols: { type: 'number', description: '可选，grid 的列数（2–8，默认 4）。' },
      rows: { type: 'number', description: '可选，grid 的行数（2–8，默认 3）。' },
      elements: {
        type: 'boolean',
        description: '可选（控件模式）：true 时用系统 UIA 枚举窗口里的可交互控件（按钮/输入框/标签页/勾选框…），返回名字 + 矩形（已换算成截图像素）。需要同时给 window。',
      },
      window: {
        type: 'string',
        description: '可选：窗口标题的一部分（例如 "DeepSeek Harness"）。elements 模式用它定位窗口；CUA 截图空白时也用它找本地 GDI 兜底重截的目标（没给则用前台窗）。',
      },
      types: {
        type: 'string',
        description: '可选：elements 模式要枚举的控件类型，逗号分隔（默认 Button,CheckBox,ComboBox,TabItem,MenuItem,Hyperlink,Edit,ListItem）。',
      },
      region: {
        type: 'array',
        items: { type: 'number' },
        minItems: 4,
        maxItems: 4,
        description: '可选：[x, y, width, height]（截图像素），只 OCR 这一块。返回坐标仍是整张截图坐标。不走差分。',
      },
      maxLines: {
        type: 'number',
        description: '可选：最多返回多少行（默认 200）。',
      },
      minConfidence: {
        type: 'number',
        description: '可选：丢弃置信度低于该值的行（默认 0.5）。',
      },
    },
    required: ['shot'],
    additionalProperties: false,
  },
  output: {
    schema: {},
    render: (_args, value) => {
      const blocks = [{ type: 'text', text: String(value?.text ?? value) }]
      if (value?.nativeVision?.used && value?.nativeVision?.image) {
        blocks.push({ type: 'image', attachment: value.nativeVision.image })
      }
      return blocks
    },
  },
  timeoutMs: 180_000,
  isConcurrencySafe: () => false,
  async execute(args, exec) {
    const callerId = exec?.agent?.id ? String(exec.agent.id) : ''
    if (callerId && !ownerSession) await claimOwnerIfNeeded(callerId)
    if (callerId && ownerSession === callerId) ownerAgent = exec.agent
    // v0.20.0 起：screen_look 期间亮状态光效；v0.33.1 起分色：本地 OCR=薄荷绿，原生看图=樱花粉（原黄色）。
    // TTL 防止插件异常退出后边光留在屏幕上；普通 OCR 结束时立刻关，原生回退由 withLookGlow 续亮 5s。
    const result = await withLookGlow(() => TOOL.executeRaw(args, exec))
    if (callerId && ownerSession && callerId !== ownerSession && result && typeof result === 'object' && typeof result.text === 'string') {
      result.text += '\n（screen-act 的圆团接入的是另一个会话；本次本地 OCR 仍然可用，没有改动接入关系。）'
    }
    return result
  },
  async executeRaw(args, exec) {
    let shot = args?.shot
    if (typeof shot !== 'string' || shot.trim() === '') throw new Error('screen_look: shot 必须是非空字符串（CUA 截图的 path）')
    if (args?.maxLines !== undefined && (!Number.isFinite(args.maxLines) || args.maxLines < 1)) {
      throw new Error('screen_look: maxLines 必须是正数')
    }
    const agentId = String(exec?.agent?.id ?? 'global')
    const stateKey = typeof args?.key === 'string' && args.key.trim() !== ''
      ? `${agentId}::${args.key.trim()}`
      : undefined
    if (args?.elements === true) {
      const uia = await readElements({ window: args?.window, maxElements: args?.maxElements ?? 120, types: args?.types })
      if (!uia.ok) {
        return { mode: 'elements', ok: false, text: `UIA 没成功：${uia.error ?? '未知原因'}${Array.isArray(uia.windows) ? `\n当前窗口：${uia.windows.join(' / ')}` : ''}` }
      }
      const conv = await elementsInShot(shot, uia)
      const want = Array.isArray(args?.targets) && args.targets.length > 0 ? args.targets : null
      let list = conv.elements
      if (want) {
        const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '')
        list = list.filter((e) => want.some((t) => norm(e.name).includes(norm(t))))
      }
      const body = list.map((e) => `[${e.type}] ${e.name} (${e.x},${e.y},${e.w},${e.h})${e.enabled ? '' : ' 不可用'}`)
      const head = `${conv.width}×${conv.height} · ${list.length}/${uia.total} 个控件 · UIA ${uia.elapsedMs}ms · 坐标为中心点=(x+w/2, y+h/2)/截图像素`
      return {
        mode: 'elements',
        ok: true,
        width: conv.width,
        height: conv.height,
        window: uia.window,
        total: uia.total,
        truncated: uia.truncated,
        elements: list.map((e) => ({ ...e, cx: Math.round(e.x + e.w / 2), cy: Math.round(e.y + e.h / 2) })),
        text: body.length > 0 ? `${head}\n${body.join('\n')}` : `${head}\n（没有匹配的控件）${uia.total === 0 ? '\n↪ 这个窗口的 UIA 没给出控件（有的应用如 QQ 不暴露 UIA）——可改用官方 CUA 的 accessibility tree，或用 screen_look 的 OCR。' : ''}`,
      }
    }
    if (args?.grid === true) {
      const g = await gridImage(shot, { cols: args?.cols, rows: args?.rows })
      const list = g.cells.map((c) => `${c.id} [${c.x}, ${c.y}, ${c.w}, ${c.h}]`).join('\n')
      return {
        mode: 'grid',
        width: g.width,
        height: g.height,
        annotatedPath: g.path,
        cells: g.cells,
        text: `${g.width}×${g.height} · ${g.cols}×${g.rows} 网格 · 标注图：${g.path}\n` +
          `把要看清的那一格矩形传给 crop（可加 zoom:3）：\n${list}`,
      }
    }
    if (Array.isArray(args?.crop)) {
      const c = await cropImage(shot, { region: Array.isArray(args?.crop) ? args.crop : undefined, zoom: args?.zoom })
      return {
        mode: 'crop',
        width: c.sourceWidth,
        height: c.sourceHeight,
        imagePath: c.path,
        cropWidth: c.width,
        cropHeight: c.height,
        zoom: c.zoom,
        region: c.region,
        text: `已切图：${c.width}×${c.height}（原图 ${c.sourceWidth}×${c.sourceHeight}，区域 [${c.region.join(', ')}]，放大 ${c.zoom}×）\n路径：${c.path}\n用 inspect 看这张图。`,
      }
    }
    // v0.33：CUA 截图整张空白/透明 → 本地 GDI 重截一次再 OCR。
    // 放在 elements/grid/crop 早退之后，只补“读屏文字”这条路；不会改变 CUA 截图本身。
    let gdiFallback = null
    try {
      const blankProbe = await analyzeShotForBlank(shot)
      if (blankProbe.blank) {
        gdiFallback = await captureGdiFallback({ titleLike: typeof args?.window === 'string' ? args.window : '', shot })
        if (gdiFallback?.used && gdiFallback.path) shot = gdiFallback.path
      }
    } catch (error) { gdiFallback = { used: false, error: String(error?.message ?? error).slice(0, 200) } }
    const finalize = async (result) => {
      if (!result || typeof result !== 'object') return result
      let r = await finalizeScreenLookResult(result, { ...args, shot }, exec)
      if (gdiFallback) {
        const gf = { used: gdiFallback.used === true }
        if (gdiFallback.method) gf.method = gdiFallback.method
        if (gdiFallback.title) gf.title = String(gdiFallback.title)
        if (Array.isArray(gdiFallback.windowRect)) gf.windowRect = gdiFallback.windowRect.map(Number)
        if (gdiFallback.error) gf.error = String(gdiFallback.error)
        r = { ...r, gdiFallback: gf }
        if (gdiFallback.used) {
          r.text += `\n↪ 这张 CUA 截图是空白的；已自动用本地 GDI 重截「${String(gdiFallback.title || '').slice(0, 60)}」再 OCR（方法：${gdiFallback.method}，窗口矩形 ${(gdiFallback.windowRect || []).join(',')}）。坐标基于这张 GDI 图；点之前确认它的坐标与 CUA 当前截图一致。`
        } else {
          r.text += `\n↪ CUA 截图是空白的，本地 GDI 兜底没成功：${String(gdiFallback.error || 'unknown')}。`
        }
      }
      return r
    }
    if (args?.marks === true) {
      return finalize(await lookMarks(shot, {
        targets: Array.isArray(args?.targets) ? args.targets : undefined,
        region: args?.region,
        minConfidence: args?.minConfidence ?? 0.5,
        signal: exec?.signal,
      }))
    }
    if (Array.isArray(args?.targets) && args.targets.length > 0) {
      // S4（v2）：targets + window → 先试 UIA（有名字的控件，~350ms）；全部 target 都被控件名包含式命中才用；
      // 否则回退原来的 OCR targets（比如 target 是屏幕正文文字而不是控件名）。
      if (typeof args?.window === 'string' && args.window.trim() && args.region === undefined && args.elements !== true) {
        try {
          const uia = await readElements({ window: args.window, maxElements: args.maxElements ?? 120, types: args.types })
          if (uia.ok) {
            const conv = await elementsInShot(shot, uia)
            const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '')
            const hit = conv.elements.filter((e) => args.targets.some((t) => norm(e.name).includes(norm(t))))
            const allFound = args.targets.every((t) => conv.elements.some((e) => norm(e.name).includes(norm(t))))
            if (allFound && hit.length) {
              const body = hit.map((e) => `[${e.type}] ${e.name} (${e.x},${e.y},${e.w},${e.h})${e.enabled ? '' : ' 不可用'}`)
              const head = `${conv.width}×${conv.height} · UIA ${uia.elapsedMs}ms · targets 全命中 · 坐标为中心点=(x+w/2, y+h/2)/截图像素（UIA-first）`
              return finalize({
                mode: 'targets',
                then: 'uia',
                width: conv.width,
                height: conv.height,
                elapsedMs: uia.elapsedMs,
                window: uia.window,
                total: uia.total,
                count: args.targets.length,
                missing: [],
                elements: hit.map((e) => ({ ...e, cx: Math.round(e.x + e.w / 2), cy: Math.round(e.y + e.h / 2) })),
                text: `${head}\n${body.join('\n')}`,
              })
            }
          }
        } catch { }
      }
      return finalize(await lookTargets(shot, {
        targets: args.targets,
        stateKey,
        region: args.region,
        maxLines: args.maxLines ?? 200,
        minConfidence: args.minConfidence ?? 0.5,
        signal: exec?.signal,
      }))
    }
    return finalize(await lookDelta(shot, {
      stateKey,
      full: args?.full === true,
      region: args?.region,
      zoom: args?.zoom,
      query: args?.query,
      expect: Array.isArray(args?.expect) ? args.expect : undefined,
      expectGone: Array.isArray(args?.expectGone) ? args.expectGone : undefined,
      maxLines: args?.maxLines ?? 200,
      minConfidence: args?.minConfidence ?? 0.5,
      signal: exec?.signal,
    }))
  },
}

const LOOK_GLOW_TTL_MS = 15000
const NATIVE_GLOW_TTL_MS = 5000
const READ_IMAGE_GLOW_TTL_MS = 2400
let lastLookFeedbackAt = 0
let cuaNativeGlowUntil = 0
let cuaNativeGlowTimer = null
function cuaNativeGlowActive() { return cuaExecInFlight > 0 || Date.now() < cuaNativeGlowUntil }
// own-loop reuse of the inner-ring rule: while our own target/candidate highlight is shown, the
// phase halo retreats to the inner ring so the two visuals never fight near the screen edge.
let ownHighlightUntil = 0
let ownHighlightTimer = null
function lookShouldYield() { return lookShouldCoexist(cuaNativeGlowActive(), ownHighlightUntil) }
function syncLookDual() { try { sendOverlay('LOOKDUAL ' + (lookShouldYield() ? '1' : '0')) } catch { } }
function noteCuaNativeGlow(ms) {
  cuaNativeGlowUntil = Math.max(cuaNativeGlowUntil, Date.now() + ms)
  syncLookDual()
  if (cuaNativeGlowTimer) clearTimeout(cuaNativeGlowTimer)
  cuaNativeGlowTimer = setTimeout(() => {
    cuaNativeGlowTimer = null
    if (Date.now() >= cuaNativeGlowUntil) { cuaNativeGlowUntil = 0; syncLookDual() }
  }, Math.max(1, cuaNativeGlowUntil - Date.now()) + 60)
  try { cuaNativeGlowTimer.unref?.() } catch { }
}
function sendLookCommand(mode, ms) {
  const dual = lookShouldYield() ? ' DUAL' : ''
  return sendOverlay(`LOOK ${mode} ${Math.max(0, Math.round(Number(ms) || 0))}${dual}`)
}
async function withLookGlow(run) {
  const ui = readUiConfig()
  const feedback = ui.lookFeedback
  const glowOn = ui.lookGlow === true && feedback !== 'bubble'
  const bubbleOn = feedback !== 'glow' || !ui.lookGlow
  const lit = glowOn ? sendLookCommand('OCR', LOOK_GLOW_TTL_MS) : false
  if (bubbleOn) { lastLookFeedbackAt = Date.now(); try { sendOverlay('TOAST 在看了…') } catch { } }
  let result
  try { result = await run() }
  catch (error) {
    if (lit) sendLookCommand('OCR', 0)
    if (bubbleOn) { lastLookFeedbackAt = Date.now(); try { sendOverlay('TOAST 这次没看清') } catch { } }
    throw error
  }
  if (lit) {
    // v0.33.1 分色：本地 OCR=薄荷绿；OCR 不可靠 → 原生看图 = 樱花粉（续亮 5s，不立刻清）。
    if (result && typeof result === 'object' && result.nativeVision?.used) {
      sendLookCommand('NATIVE', NATIVE_GLOW_TTL_MS)
    } else {
      sendLookCommand('OCR', 0)
    }
  }
  if (bubbleOn) {
    lastLookFeedbackAt = Date.now()
    try { sendOverlay('TOAST ' + (result && typeof result === 'object' && result.nativeVision?.used ? '看完了 · 用了原生视觉' : '看完了')) } catch { }
  }
  return result
}

// ---------------------------------------------------------------------------
// OCR 不可靠 → 自动回退到 DSH 原生识图（v0.12.0）
//
// 机制：screen_look 的 execute 拿到结果后若 reliability.autoFallback 为 true，
// 就把同一张截图存成附件，并在返回的 ContentBlock[] 里多放一个 {type:'image'}。
// 这就是 DSH 里“模型自己的眼睛”（和 read_image 返回的图像块是同一种东西），
// 不需要插件再去请求一次 LLM，也没有第二套上下文。
// ---------------------------------------------------------------------------

function sniffImageMediaType(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.length >= 6 && buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
  return null
}

function routeOf(exec) {
  let cfg
  try { cfg = exec?.agent?.session?.requestHeader?.()?.config } catch { /* ignore */ }
  return {
    provider: cfg?.provider ?? exec?.agent?.options?.provider,
    model: cfg?.model ?? exec?.agent?.options?.model,
  }
}

/** 当前会话的模型路由能不能收图？返回 { ok, provider, model, reason } */
async function nativeVisionRoute(exec) {
  try {
    const llm = screenHostCtx?.get?.('llm')
    if (!llm || typeof llm.resolveModelInfo !== 'function') return { ok: false, reason: '没有可用的 llm 服务' }
    const { provider, model } = routeOf(exec)
    if (!provider || !model) return { ok: false, reason: '拿不到当前模型路由的 provider / model' }
    const info = await llm.resolveModelInfo(provider, model, exec?.signal)
    const mods = Array.isArray(info?.inputModalities) ? info.inputModalities : []
    if (mods.includes('image')) return { ok: true, provider, model }
    return {
      ok: false,
      provider,
      model,
      reason: `当前模型路由 ${provider}/${model} 没有声明支持图片输入（inputModalities: ${mods.join(', ') || '未声明'}）`,
    }
  } catch (error) {
    return { ok: false, reason: `解析当前模型路由失败：${String(error?.message ?? error).slice(0, 200)}` }
  }
}

function nativeHowto(shot) {
  return [
    '可以这样继续：',
    `  ① 切到能收图的模型（deepseek-v4.1-flash / 1017 / 1214）后，调用 read_image({file_path: ${JSON.stringify(shot)}}) 或 inspect(shot) 用原生视觉看原图；`,
    `  ② 仍用本插件：screen_look({shot, grid: true}) 拿编号格子 → 把某一格的矩形传给 crop（可 zoom:3）放大看；`,
    `  ③ screen_look({shot, elements: true, window: '窗口标题的一段'}) 试 UIA 控件名（图标按钮在 UIA 里常有名字和矩形）。`,
  ].join('\n')
}

async function finalizeScreenLookResult(result, args, exec) {
  if (!result || typeof result !== 'object') return result
  const rel = result.reliability
  if (!rel || rel.ok !== false) return result
  const why = (Array.isArray(rel.reasons) && rel.reasons.length ? rel.reasons : ['OCR 结果不可靠']).join('；')

  // query 没命中只是「名字不对」，不是 OCR 坏了，不自动回退（省得白花图片 token）。
  if (!rel.autoFallback) {
    return {
      ...result,
      text: `${result.text}\n（OCR 提示：${why}。这不是 OCR 读坏了，不需要调用原生识图；可以放宽 query 或换个关键词。）`,
    }
  }

  if (result.nativeVision?.used) return result
  // 低置信度时给用户一句不打断流程的轻提示（节流，避免连续刷屏）
  try {
    const _now = Date.now()
    if (!globalThis.__screenActLowHintAt || _now - globalThis.__screenActLowHintAt > 5000) {
      globalThis.__screenActLowHintAt = _now
      sendOverlay('SAY neutral|think|这次没看清，换一种方式补看～')
    }
  } catch { }
  const shot = args.shot
  const head = `\n\n⚠ OCR 这次不可靠：${why}。`
  const route = await nativeVisionRoute(exec)

  if (!route.ok) {
    return {
      ...result,
      nativeVision: { used: false, reason: route.reason },
      text: `${result.text}${head}\n→ 自动回退到 DSH 原生识图没有成功：${route.reason}。\n${nativeHowto(shot)}`,
    }
  }

  try {
    const attachments = screenHostCtx?.get?.('attachments')
    if (!attachments || typeof attachments.saveImage !== 'function') throw new Error('attachments 服务不可用')
    const data = await readFile(shot)
    const mediaType = sniffImageMediaType(data)
    if (!mediaType) throw new Error('截图不是 PNG / JPEG / WebP / GIF 图片，没法作为图像块交给模型')
    const ref = await attachments.saveImage({ data, mediaType, name: basename(shot) })
    const image = { attachmentId: ref.attachmentId, mediaType: ref.mediaType, bytes: ref.bytes, width: ref.width, height: ref.height }
    if (ref.name !== undefined) image.name = ref.name
    if (ref.originalDimensions !== undefined) image.originalDimensions = ref.originalDimensions
    return {
      ...result,
      engine: 'rapid+native-vision',
      nativeVision: { used: true, image },
      text: `${result.text}${head}\n→ 已自动改用 DSH 原生识图：这次结果里附上了原始截图的图像块，请直接看图；本次的识图方式 = RapidOCR（没读出来/读不好）→ 原生识图（补看）。\n` +
        '  · 花费：整屏截图约 1.5–1.8k image token，比 OCR 慢；图已经附上了，不要对同一张图再 screen_look 一遍，也不要再 read_image 同一张。\n' +
        '  · 坐标：原生识图只给「画面上有什么/文字内容」，一般不给精确像素坐标。要点击时——用读到的文字走 screen_look({targets}) / {marks} / {elements} 拿坐标；' +
        '或 screen_look({shot, grid:true}) 拿格子 → crop [x,y,w,h], zoom:3 看清 → 用那一格的中心点作为近似落点（点前核对）。别把模型估的像素坐标直接当精确坐标。',
    }
  } catch (error) {
    const reason = String(error?.message ?? error).slice(0, 300)
    return {
      ...result,
      nativeVision: { used: false, reason },
      text: `${result.text}${head}\n→ 自动回退到 DSH 原生识图失败：${reason}。OCR 的结果原样保留（可能不可靠，别当真）。\n${nativeHowto(shot)}`,
    }
  }
}

// ---------------------------------------------------------------------------
// 操作中的沟通入口（Ctrl+Alt+Space → 输入条 → sessionController.prompt）
// overlay 在 stdout 回传：SUBMIT <base64-text>。事件回调不依赖原来的 exec.signal
// （工具调用已结束时它可能已中止），只记住会话 id。
// ---------------------------------------------------------------------------

function shortSessionId(id) {
  const s = String(id || '')
  return s.length > 26 ? s.slice(0, 18) + '…' : s
}

function configuredOwner() {
  try { return String(cfgValue(screenConfig?.ownerSessionId, '') || '').trim() } catch { return '' }
}

function syncOwnerFromConfig() {
  const next = configuredOwner()
  if (next === ownerSession) return
  if (questionGate || approvalGate) _handBackOpenGates()
  ownerSession = next
  ownerTitle = ''
  scheduleChatPush(0)
  if (!next || ownerAgent?.id !== next) ownerAgent = null
  ownerValidity = true
  autoStateLastKey = ''
  if (next) void pollAutoStatus()
  else sendOverlay('BUSY 0|0')
}

/** owner 只认 Config.ownerSessionId。首次接入时写回配置；写不进去就只在本进程内生效。 */
async function saveOwnerSession(id) {
  const clean = String(id || '').trim()
  const host = screenHostCtx
  const entry = host?.fiber?.entry
  const editor = host?.get?.('configEditor')
  if (!entry || !editor || typeof editor.edit !== 'function') throw new Error('configEditor 不可用')
  await editor.edit(entry, (current) => ({ ...current, ownerSessionId: clean }))
  if (clean !== ownerSession && (questionGate || approvalGate)) _handBackOpenGates()
  ownerSession = clean
  ownerTitle = ''
  if (!clean) ownerAgent = null
  ownerValidity = true
  autoStateLastKey = ''
  if (clean) void pollAutoStatus()
  else sendOverlay('BUSY 0|0')
  scheduleChatPush(0)
}

/** 没有 owner 时，由第一次真正使用 screen_look / screen_hud 的会话自动接入。 */
async function claimOwnerIfNeeded(sessionId) {
  if (!sessionId) return false
  if (ownerSession) return ownerSession === sessionId
  if (ownerClaimInFlight) {
    try { await ownerClaimInFlight } catch { /* 下面按 ownerSession 实际值判断 */ }
    return ownerSession === sessionId
  }
  ownerClaimInFlight = (async () => {
    try { await saveOwnerSession(sessionId) }
    catch {
      // 配置编辑不可用（例如无配置服务的 profile）也不能让整个插件失效：至少本进程内记住。
      ownerSession = String(sessionId)
      ownerValidity = true
      autoStateLastKey = ''
      if (ownerSession) void pollAutoStatus()
      scheduleChatPush(0)
    }
  })().finally(() => { ownerClaimInFlight = null })
  await ownerClaimInFlight
  return ownerSession === sessionId
}

async function switchOwnerSession(sessionId) {
  const id = String(sessionId || '').trim()
  if (!id || id === ownerSession) return
  try {
    const list = await getVisibleSessions()
    const hit = list.ok ? list.items.find((s) => s.sessionId === id) : null
    if (!hit) return
    await saveOwnerSession(id)
    ownerTitle = hit.title || ''
    ownerValidity = true
    scheduleChatPush(0)
    void refreshDrawerSessions()
  } catch { }
}

async function createNewOwnerConversation() {
  try {
    const sc = screenHostCtx?.get?.('sessionController')
    if (!sc || typeof sc.create !== 'function') return
    let cwd = ''
    try {
      const list = await getVisibleSessions()
      cwd = list.items.find((s) => s.sessionId === ownerSession)?.cwd || ''
    } catch { }
    const created = await sc.create(cwd ? { cwd } : {})
    const sid = String(created?.sessionId || '')
    if (!sid) return
    await saveOwnerSession(sid)
    ownerTitle = ''
    ownerValidity = true
    scheduleChatPush(0)
    void refreshDrawerSessions()
  } catch { }
}

function _sessionTitleOf(summary) {
  const vals = summary?.projections?.values || {}
  const candidates = [summary?.title, vals.title, vals.name, vals.displayTitle]
  for (const c of candidates) if (typeof c === 'string' && c.trim()) return c.trim()
  return ''
}

async function getVisibleSessions() {
  const sc = screenHostCtx?.get?.('sessionController')
  if (!sc || typeof sc.list !== 'function') return { ok: false, error: 'sessionController 不可用', items: [] }
  const value = await sc.list({}, new AbortController().signal)
  // DSH 已归档的会话不在侧栏里，也不该出现在“接入的会话”下拉中（sessionController.list 本身会返回它们）。
  let archived = null
  try {
    const wr = screenHostCtx?.get?.('workspaceRegistry') || screenHostCtx?.workspaceRegistry
    const ids = wr ? wr.archivedSessionIds : null
    if (ids && typeof ids !== 'string') archived = new Set(Array.from(ids).map(String))
  } catch { }
  if (!archived) {
    try {
      const home = process.env.DSH_HOME
      if (home) {
        const j = JSON.parse(readFileSync(join(home, 'storages', 'workspace.json'), 'utf8'))
        const ids = j?.global?.archivedSessionIds
        if (Array.isArray(ids)) archived = new Set(ids.map(String))
      }
    } catch { }
  }
  const items = (Array.isArray(value?.items) ? value.items : [])
    .filter((s) => s && s.sessionId && (!archived || !archived.has(String(s.sessionId))))
    .map((s) => ({
      sessionId: String(s.sessionId),
      title: _sessionTitleOf(s),
      running: s.running === true,
      blank: s.blank === true,
      updatedAt: Number(s.updatedAt) || 0,
      cwd: typeof s.cwd === 'string' ? s.cwd : '',
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
  return { ok: true, items }
}

async function describeOwner() {
  if (!ownerSession) return '尚未接入会话'
  try {
    const r = await getVisibleSessions()
    const hit = r.ok ? r.items.find((s) => s.sessionId === ownerSession) : null
    if (hit) { if (hit.title) ownerTitle = hit.title; return hit.title ? `「${hit.title}」` : shortSessionId(ownerSession) }
  } catch { }
  return shortSessionId(ownerSession)
}

/** 会话被删/换掉后自动解除，避免圆团/输入条一直对一个不存在的 id 说话。 */
async function verifyOwnerStillExists() {
  if (!ownerSession) return
  const sc = screenHostCtx?.get?.('sessionController')
  if (!sc || typeof sc.list !== 'function') return
  try {
    const value = await sc.list({}, new AbortController().signal)
    const items = Array.isArray(value?.items) ? value.items : []
    if (items.length === 0) return
    const hit = items.find((s) => String(s.sessionId) === ownerSession)
    if (hit) { ownerValidity = true; const t = _sessionTitleOf(hit); if (t) ownerTitle = t; return }
    const was = ownerSession
    try { await saveOwnerSession('') }
    catch { ownerSession = ''; autoStateLastKey = ''; sendOverlay('BUSY 0|0') }
    ownerValidity = false
    sendOverlay('TOAST 原接入会话已不存在，已解除接入')
    console.warn('[screen-act] owner session disappeared:', was)
  } catch { /* list 暂时不可用就下一拍再查 */ }
}

function startOwnerWatch() {
  if (ownerWatchTimer) { clearInterval(ownerWatchTimer); ownerWatchTimer = null }
  ownerWatchTimer = setInterval(() => { void verifyOwnerStillExists() }, 15000)
}

function stopOwnerWatch() {
  if (ownerWatchTimer) { clearInterval(ownerWatchTimer); ownerWatchTimer = null }
}

// ---------------------------------------------------------------------------
// 悬浮会话框：把 owner 会话的最近文字消息推给 overlay（纯本地，不调用模型）
// ---------------------------------------------------------------------------
function scheduleChatPush(delay = 160) {
  if (chatPushTimer) clearTimeout(chatPushTimer)
  chatPushTimer = setTimeout(() => {
    chatPushTimer = null
    pushChatToOverlay()
    ensureTranscriptLoaded()
    void ensureStreamFollow()
    if (Date.now() - drawerSessionsAt > 4000) { drawerSessionsAt = Date.now(); void refreshDrawerSessions() }
    if (Date.now() - permissionSyncedAt > 2000) { permissionSyncedAt = Date.now(); void syncPermissionFromState() }
  }, delay)
}

async function refreshDrawerSessions() {
  try {
    const r = await getVisibleSessions()
    if (!r.ok) return
    const next = r.items.slice(0, 16).map((s) => ({ sessionId: s.sessionId, title: s.title, running: s.running === true }))
    if (JSON.stringify(next) !== JSON.stringify(drawerSessions)) {
      drawerSessions = next
      scheduleDrawerPush(0)
    }
  } catch { }
}

async function refreshPermissionCatalog() {
  try {
    const pp = screenHostCtx?.get?.('permissionPresets')
    if (!pp || typeof pp.catalog !== 'function') return
    const cat = await pp.catalog()
    const labels = { 'read-only': '仅可查看', 'workspace-write': '工作区内修改', 'danger-full-access': '完全权限', auto: '自动审查', custom: '自定义' }
    const hints = {
      'read-only': '只读查看，不改文件', 'workspace-write': '可在当前工作区内修改',
      'danger-full-access': '可直接执行更多操作，请谨慎使用', auto: '由模型自动审查操作', custom: '当前为自定义权限组合',
    }
    const options = (Array.isArray(cat?.options) ? cat.options : []).map((o) => {
      const value = String(o?.value ?? '')
      return { value, name: String(labels[value] || o?.name || value), description: String(o?.description || hints[value] || '') }
    }).filter((o) => o.value)
    const cur = permissionCurrent || String(cat?.defaultPreset || options[0]?.value || '')
    if (JSON.stringify(options) !== JSON.stringify(permissionOptions) || cur !== permissionCurrent) {
      permissionOptions = options
      if (cur) permissionCurrent = cur
      scheduleDrawerPush(0)
    }
  } catch { }
}

async function syncPermissionFromState() {
  try {
    const sp = screenHostCtx?.get?.('sessionProjections')
    const sid = ownerSession
    if (!sp || typeof sp.getProjections !== 'function' || !sid) return
    let session = null
    try {
      const ss = screenHostCtx.get('sessions')
      const list = typeof ss?.list === 'function' ? await ss.list() : null
      if (Array.isArray(list)) session = list.find((s) => String(s?.id) === sid) || null
    } catch { }
    if (!session) {
      try {
        const ag = screenHostCtx.get('agents')
        const list = typeof ag?.list === 'function' ? await ag.list() : null
        if (Array.isArray(list)) {
          const a = list.find((x) => String(x?.session?.id) === sid)
          session = a?.session || null
        }
      } catch { }
    }
    if (!session) return
    const snap = sp.getProjections(session, ['permissions'])
    const pc = String(snap?.values?.permissions?.currentValue || '').trim()
    if (pc && pc !== permissionCurrent) { permissionCurrent = pc; scheduleDrawerPush(0) }
  } catch { }
}

async function setOwnerPermission(preset) {
  try {
    const pp = screenHostCtx?.get?.('permissionPresets')
    const id = String(preset || '').trim()
    if (!pp || typeof pp.setPreset !== 'function' || !ownerSession || !id) return
    const result = await pp.setPreset({ sessionId: ownerSession, preset: id })
    if (result && typeof result.currentValue === 'string' && result.currentValue) permissionCurrent = result.currentValue
    scheduleDrawerPush(0)
  } catch (error) {
    try { sendOverlay('TOAST 切换权限失败：' + String(error?.message ?? error).replace(/\s+/g, ' ').slice(0, 60)) } catch { }
  }
}

function ensureTranscriptLoaded() {
  if (transcript.owner !== ownerSession) { void startTranscriptLoad(); return }
  if (!transcript.loadedOnce && !transcript.loading) void startTranscriptLoad()
}

async function ensureStreamFollow() {
  const sc = screenHostCtx?.get?.('sessionController')
  const owner = ownerSession
  if (!sc || typeof sc.follow !== 'function' || !owner) return
  if (streamFollow.owner === owner && streamFollow.running) return
  try { streamFollow.abort?.abort?.() } catch { }
  const gen = ++streamFollow.gen
  const abort = new AbortController()
  streamFollow = { owner, text: '', running: true, abort, gen }
  ;(async () => {
    try {
      for await (const frame of sc.follow({ address: { kind: 'session', sessionId: owner }, assistantStream: true, maxMessages: 1 }, abort.signal)) {
        if (gen !== streamFollow.gen) break
        if (frame?.type !== 'assistant-stream') continue
        const f = frame.frame
        if (!f) continue
        if (f.type === 'start') {
          streamFollow.text = ''
        } else if (f.type === 'chunk') {
          const c = f.chunk
          if (c && c.type === 'text-delta' && typeof c.text === 'string') {
            streamFollow.text += c.text
            if (streamFollow.text.length > 8000) streamFollow.text = streamFollow.text.slice(-8000)
            scheduleDrawerPush(45)
          }
        } else if (f.type === 'end') {
          streamFollow.text = ''
          scheduleDrawerPush(0)
        }
      }
    } catch { }
    finally { if (gen === streamFollow.gen) streamFollow.running = false }
  })()
}

function _contentText(message) {
  const c = message?.content
  if (typeof c === 'string') return c.trim()
  if (!Array.isArray(c)) return ''
  return c.filter((b) => b && b.type === 'text').map((b) => String(b.text ?? '')).join('\n').trim()
}

// 消息里的图片块 / 文件块（剪贴板图片在 DSH 里同样落成带 attachment 的 image 块）。
// 只传渲染需要的元数据；真正的图片稍后由 _loadAttachmentThumb 从 attachments 服务读取并缩略。
function _collectMedia(message) {
  const images = [], files = []
  const c = message?.content
  if (!Array.isArray(c)) return { images, files }
  for (const b of c) {
    if (!b || typeof b !== 'object') continue
    if (b.type === 'image' && b.attachment && typeof b.attachment === 'object') {
      const a = b.attachment
      const id = String(a.attachmentId || '').trim()
      if (!id) continue
      images.push({
        attachmentId: id,
        mediaType: String(a.mediaType || 'image/png'),
        width: Number(a.width) || 0,
        height: Number(a.height) || 0,
        bytes: Number(a.bytes) || 0,
        name: String(a.name || ''),
      })
    } else if (b.type === 'file' && b.attachment && typeof b.attachment === 'object') {
      const a = b.attachment
      const id = String(a.attachmentId || '').trim()
      if (!id) continue
      files.push({ attachmentId: id, name: String(a.name || '附件'), bytes: Number(a.bytes) || 0 })
    }
  }
  return { images: images.slice(0, 8), files: files.slice(0, 8) }
}

// ---------------------------------------------------------------------------
// HTML 悬浮会话框的数据：把 owner 会话的事件级轨迹整理成 DSH-Orb 那种块。
// kinds: user / assistant / thinking / tool (+ usage / args / result / timestamps)
// ---------------------------------------------------------------------------
function _clipText(v, n) {
  const s = String(v ?? '')
  return s.length > n ? s.slice(0, n) + '…' : s
}

function applyTranscriptEvent(items, ev) {
  if (!ev || !Array.isArray(items)) return false
  const type = String(ev.type || '')
  const seq = Number(ev.seq) || 0
  const time = Number(ev.time) || 0
  if (type === 'permission/preset') {
    const preset = String(ev.data?.preset ?? '').trim()
    if (preset) permissionCurrent = preset
    return false
  }
  if (type === 'user/message') {
    const src = ev.data?.source
    if (src && src.kind && src.kind !== 'user') return false
    const text = _contentText(ev.data)
    const media = _collectMedia(ev.data)
    if (text || media.images.length || media.files.length) {
      const item = { kind: 'user', text: _clipText(text, 6000), key: 'u' + seq, time }
      if (media.images.length) item.images = media.images
      if (media.files.length) item.files = media.files
      items.push(item)
      _queueImageThumbs(media.images)
      return true
    }
    return false
  }
  if (type === 'assistant/message') {
    const m = ev.data?.message
    if (!m) return false
    const media = _collectMedia(m)
    const usage = ev.data?.usage
    const usageObj = usage ? {
      totalTokens: Number(usage.totalTokens) || 0, inputTokens: Number(usage.inputTokens) || 0,
      outputTokens: Number(usage.outputTokens) || 0, cacheReadTokens: Number(usage.cacheReadTokens) || 0,
    } : null
    let lastTextItem = null
    let changed = false
    if (!Array.isArray(m.content)) {
      const text = _contentText(m)
      if (text) {
        lastTextItem = { kind: 'assistant', text: _clipText(text, 6000), key: 'a' + seq + ':0', time }
        items.push(lastTextItem); changed = true
      }
    } else {
      for (let bi = 0; bi < m.content.length; bi++) {
        const b = m.content[bi]
        if (!b) continue
        if (b.type === 'reasoning') {
          const t = String(b.text ?? '').trim()
          if (t) { items.push({ kind: 'thinking', text: _clipText(t, 6000), key: 'r' + seq + ':' + bi, time }); changed = true }
        } else if (b.type === 'text') {
          const t = String(b.text ?? '').trim()
          if (t) {
            lastTextItem = { kind: 'assistant', text: _clipText(t, 6000), key: 'a' + seq + ':' + bi, time }
            items.push(lastTextItem)
            changed = true
          }
        } else if (b.type === 'tool-call') {
          let args = String(b.arguments ?? '').trim()
          let summary = ''
          try {
            const a = JSON.parse(args || '{}')
            summary = String(a.description || a.title || '').replace(/\s+/g, ' ').slice(0, 120)
            args = JSON.stringify(a, null, 2)
          } catch { }
          const id = String(b.id || ('tc' + seq + '_' + bi))
          items.push({
            kind: 'tool', id, name: String(b.name || 'tool'), args: _clipText(args, 2400), summary,
            result: undefined, key: 't' + id, time,
          })
          changed = true
        }
      }
    }
    if (media.images.length || media.files.length) {
      if (lastTextItem) {
        if (media.images.length) lastTextItem.images = media.images
        if (media.files.length) lastTextItem.files = media.files
      } else {
        lastTextItem = { kind: 'assistant', text: '', key: 'a' + seq + ':media', time }
        if (media.images.length) lastTextItem.images = media.images
        if (media.files.length) lastTextItem.files = media.files
        items.push(lastTextItem)
      }
      _queueImageThumbs(media.images)
      changed = true
    }
    if (usageObj && lastTextItem) lastTextItem.usage = usageObj
    return changed
  }
  if (type === 'tool/result') {
    const tm = ev.data?.message
    const id = String(tm?.toolCallId || tm?.source?.callId || ev.data?.callId || '')
    if (!id) return false
    let text = _contentText(tm)
    if (!text) text = String(ev.data?.result ?? '')
    const media = _collectMedia(tm)
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      if (it.kind === 'tool' && it.id === id) {
        it.result = _clipText(text.trim() || '（无输出）', 3000)
        it.isError = Boolean(tm?.isError)
        it.endTime = time
        if (media.images.length) it.images = media.images
        if (media.files.length) it.files = media.files
        _queueImageThumbs(media.images)
        return true
      }
    }
  }
  return false
}

function _queueImageThumbs(images) {
  if (!Array.isArray(images)) return
  for (const img of images) {
    if (!img || !img.attachmentId) continue
    const id = String(img.attachmentId)
    const known = chatAttachmentCache.get(id)
    if (known && (known.status === 'loading' || known.status === 'ready' || known.status === 'error')) continue
    void _loadAttachmentThumb(img)
  }
}

async function _loadAttachmentThumb(ref) {
  const id = String(ref?.attachmentId || '')
  if (!id) return
  chatAttachmentCache.set(id, { status: 'loading' })
  try {
    const attachments = screenHostCtx?.get?.('attachments')
    if (!attachments || typeof attachments.readImage !== 'function') throw new Error('attachments 不可用')
    const stored = await attachments.readImage(ref)
    const bytes = stored?.data
    if (!bytes || !bytes.length) throw new Error('没有图片数据')
    if (!chatSharpPromise) chatSharpPromise = import('sharp').then((m) => m.default || m)
    const sharp = await chatSharpPromise
    const png = await sharp(Buffer.from(bytes))
      .rotate()
      .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer()
    chatAttachmentCache.set(id, { status: 'ready', src: 'data:image/png;base64,' + png.toString('base64') })
  } catch (error) {
    chatAttachmentCache.set(id, { status: 'error', error: _clipText(String(error?.message ?? error), 120) })
  }
  scheduleDrawerPush(0)
}

// 发给悬浮会话框前附上缩略图状态。图片本体走一次性的 CHATASSET（避免每次流式 push 都重发 base64）。
function _publicDrawerItem(it) {
  if (!Array.isArray(it.images) && !Array.isArray(it.files)) return it
  const out = { ...it }
  if (Array.isArray(it.images)) {
    out.images = it.images.map((img) => {
      const entry = chatAttachmentCache.get(img.attachmentId)
      const view = { ...img, status: entry?.status || 'loading' }
      if (entry?.status === 'error') view.error = entry.error || ''
      if (entry?.status === 'ready' && entry.src && !sentChatAssets.has(img.attachmentId)) {
        const arg = Buffer.from(img.attachmentId, 'utf8').toString('base64') + ' ' + Buffer.from(entry.src, 'utf8').toString('base64')
        if (sendOverlay('CHATASSET ' + arg)) sentChatAssets.add(img.attachmentId)
      }
      return view
    })
  }
  return out
}

async function startTranscriptLoad() {
  const owner = ownerSession
  const gen = (transcript.generation || 0) + 1
  transcript = { owner, items: [], seq: 0, loading: true, pending: [], loadedOnce: false, generation: gen, rev: (Number(transcript.rev) || 0) + 1 }
  permissionCurrent = ''
  void refreshPermissionCatalog()
  scheduleDrawerPush(0)
  if (!owner) { transcript.loading = false; scheduleDrawerPush(0); return }
  try {
    const sc = screenHostCtx?.get?.('sessionController')
    if (!sc || typeof sc.events !== 'function') throw new Error('sessionController.events 不可用')
    const page = await sc.events({ address: { kind: 'session', sessionId: owner }, maxMessages: 80 }, new AbortController().signal)
    if (gen !== transcript.generation) return
    const items = []
    let seq = 0
    for (const rec of (page?.records || [])) {
      const ev = rec?.type === 'event' ? rec.event : rec
      if (!ev) continue
      if (Number(ev.seq) > seq) seq = Number(ev.seq)
      applyTranscriptEvent(items, ev)
    }
    const pending = transcript.pending.slice().sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0))
    for (const ev of pending) {
      const s = Number(ev.seq) || 0
      if (s > seq) { applyTranscriptEvent(items, ev); seq = Math.max(seq, s) }
    }
    transcript.items = items
    transcript.rev = (Number(transcript.rev) || 0) + 1
    transcript.seq = seq
    transcript.loading = false
    transcript.loadedOnce = true
    void syncPermissionFromState()
    scheduleDrawerPush(0)
  } catch {
    if (gen === transcript.generation) {
      transcript.loading = false
      transcript.loadedOnce = true
      scheduleDrawerPush(0)
    }
  }
}

function scheduleDrawerPush(delay = 80) {
  if (drawerPushTimer) clearTimeout(drawerPushTimer)
  drawerPushTimer = setTimeout(() => {
    drawerPushTimer = null
    const wait = !!(questionGate || approvalGate)
    if (wait !== waitingGlowShown) {
      waitingGlowShown = wait
      try { sendLookCommand('WAITING', wait ? 300000 : 0) } catch { }
      if (wait) { try { sendOverlay('SAY -|think|' + (questionGate ? '要你选一下，在悬浮窗里点吧～' : '要你同意一下，在悬浮窗里点吧～')) } catch { } }
    }
    pushDrawerState()
  }, delay)
}

let themeCache = { at: 0, value: '' }
function readDshTheme() {
  if (Date.now() - themeCache.at < 2000) return themeCache.value
  let value = ''
  try {
    const home = process.env.DSH_HOME
    if (home) {
      const file = join(home, 'profiles', 'desktop', 'cordis.patch.yml')
      if (existsSync(file)) {
        const text = readFileSync(file, 'utf8')
        const m = text.match(/- id: ui-theme[\s\S]{0,500}?preference:\s*['"]?(light|dark|system)/)
        if (m) value = m[1]
      }
    }
  } catch { }
  themeCache = { at: Date.now(), value }
  return value
}

// DSH 的 ui-theme preference 可能是 "system"（跟随系统）：此时不能把它当作浅色。
// 读 Windows 的 AppsUseLightTheme 给出真实的 dark/light，保证 WebView 与命中底同色。
let winDarkCache = { at: 0, dark: false }
function readWindowsAppsDark() {
  if (Date.now() - winDarkCache.at < 5000) return winDarkCache.dark
  let dark = false
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'AppsUseLightTheme'], { windowsHide: true, stdio: 'pipe', timeout: 2000 }).toString('utf8')
    const m = out.match(/AppsUseLightTheme\s+REG_DWORD\s+0x([0-9a-f]+)/i)
    if (m) dark = parseInt(m[1], 16) === 0
  } catch { }
  winDarkCache = { at: Date.now(), dark }
  return dark
}

function pushDrawerState() {
  if (!overlayStatus().running) return
  if (transcript.owner !== ownerSession) return
  const drawerTheme = (() => {
    const t = readUiConfig().drawerTheme
    if (t === 'light' || t === 'dark') return t
    const pref = readDshTheme()
    if (pref === 'light' || pref === 'dark') return pref
    // 'system' 或读不到：按 Windows 的应用深浅色来定；绝不给前端传 'system' 让两边各算各的。
    return readWindowsAppsDark() ? 'dark' : 'light'
  })()
  const drawerBg = drawerTheme === 'dark' ? 'dark' : 'light'
  // Always resend: after a plugin reload the new overlay starts with drawerBgTheme="light";
  // relying on a remembered "last sent" can leave the hit-test underlay white behind the dark webview.
  sendOverlay('DRAWERBG ' + drawerBg)
  const payload = {
    type: 'state',
    viewProtocol: 2,
    title: ownerTitle || '工作台',
    drawerLabel: readUiConfig().drawerLabel,
    busy: /^1\|/.test(autoStateLastKey || ''),
    loading: Boolean(transcript.loading),
    theme: drawerTheme,
    ownerSessionId: ownerSession,
    sessions: drawerSessions,
    permission: { current: permissionCurrent, options: permissionOptions },
    voiceState: lastVoiceUiState,
    streaming: (agentStreamOwner === ownerSession ? agentStreamText : '') || (streamFollow.owner === ownerSession ? streamFollow.text : ''),
    backgrounds: [...backgroundTasks.values()].filter((t) => t.status === 'running' || (t.finishedAt && Date.now() - t.finishedAt < 120000))
      .slice(-4).map((t) => ({ id: t.id, task: t.task, status: t.status })),
    question: questionGate && questionGate.kind !== 'auth' ? { id: questionGate.id, questions: questionGate.questions, error: questionGate.error || '' } : null,
    approval: approvalGate ? approvalGate.view : null,
    queue: drawerQueue,
    authNotice: questionGate && questionGate.kind === 'auth' ? questionGate.view
      : (cuaAuthNotices.size ? [...cuaAuthNotices.values()][cuaAuthNotices.size - 1] : null),
    itemsRev: Number(transcript.rev) || 0,
    items: transcript.items.slice(-120).map(_publicDrawerItem),
    trace: (turnTraces.get(String(ownerSession || '')) || []).slice(-20),
  }
  try {
    const json = JSON.stringify(payload)
    if (json === lastDrawerJson) return
    if (sendOverlay('CHATJSON ' + Buffer.from(json, 'utf8').toString('base64'))) lastDrawerJson = json
  } catch { }
}

function _questionError(message, code) {
  const error = new Error(message || code || '用户取消了回答')
  error.name = 'UserQuestionError'
  if (code) error.code = code
  return error
}

function _sanitizeQuestionList(raw) {
  const out = []
  if (!Array.isArray(raw)) return out
  for (let i = 0; i < raw.length && out.length < 8; i++) {
    const q = raw[i]
    if (!q || typeof q !== 'object') continue
    const question = String(q.question ?? '').trim()
    if (!question) continue
    const options = []
    if (Array.isArray(q.options)) {
      for (const o of q.options.slice(0, 20)) {
        const label = String(o?.label ?? '').trim()
        if (!label) continue
        const option = { label: _clipText(label, 160) }
        if (typeof o?.description === 'string' && o.description.trim()) option.description = _clipText(o.description.trim(), 300)
        options.push(option)
      }
    }
    const item = { id: String(q.id ?? ('q' + i)), question: _clipText(question, 1200) }
    if (typeof q.header === 'string' && q.header.trim()) item.header = _clipText(q.header.trim(), 80)
    if (typeof q.detail === 'string' && q.detail.trim()) item.detail = _clipText(q.detail.trim(), 1200)
    if (options.length) item.options = options
    if (q.multiSelect === true) item.multiSelect = true
    if (q.intent && typeof q.intent === 'object' && q.intent.kind) item.intentKind = String(q.intent.kind).slice(0, 30)
    out.push(item)
  }
  return out
}

function _parseQuestionAnswers(payload, gate) {
  if (!payload || !Array.isArray(payload.answers) || payload.answers.length !== gate.questions.length) return null
  const byId = new Map()
  for (const raw of payload.answers) {
    if (!raw || typeof raw.id !== 'string' || byId.has(raw.id)) return null
    const q = gate.questions.find((x) => x.id === raw.id)
    if (!q) return null
    const allowed = new Set((q.options || []).map((o) => o.label))
    const selected = []
    if (Array.isArray(raw.selected)) for (const s of raw.selected) if (typeof s === 'string' && allowed.has(s) && !selected.includes(s)) selected.push(s)
    const custom = typeof raw.custom === 'string' ? raw.custom.trim().slice(0, 2000) : ''
    if (custom && q.multiSelect !== true) selected.length = 0
    if (!selected.length && !custom) return null
    byId.set(q.id, { id: q.id, selected, ...(custom ? { custom } : {}) })
  }
  if (byId.size !== gate.questions.length) return null
  return { answers: gate.questions.map((q) => byId.get(q.id)) }
}

function _detachGate(gate) {
  if (gate?.signal && gate.onAbort) {
    try { gate.signal.removeEventListener('abort', gate.onAbort) } catch { }
  }
}

function buildCuaAuthNotice(rawQ) {
  const intent = rawQ?.intent && typeof rawQ.intent === 'object' ? rawQ.intent : {}
  const disp = intent.display && typeof intent.display === 'object' ? intent.display : {}
  const pickZh = (v) => {
    if (typeof v === 'string') return v.trim()
    if (v && typeof v === 'object') {
      for (const k of ['zh-CN', 'zh_CN', 'zh']) if (typeof v[k] === 'string' && v[k].trim()) return v[k].trim()
    }
    return ''
  }
  const isApp = rawQ?.id === 'cua-app-access'
  const isSystem = rawQ?.id === 'cua-system-input'
  const appName = String(intent?.subject?.name || '').trim()
  let title = ''
  if (isApp) title = appName ? `允许智能体自动操作「${appName}」吗？` : (pickZh(disp.question) || '允许智能体自动操作此应用吗？')
  else if (isSystem) title = pickZh(disp.question) || '允许智能体直接控制你的键盘和鼠标吗？'
  else title = pickZh(disp.question) || String(rawQ?.question || '').trim().slice(0, 120) || '有一项授权请求等你确认'
  const detail = pickZh(disp.detail) || ''
  return {
    kind: isApp ? 'app' : isSystem ? 'system' : 'approval',
    title: title.slice(0, 200), detail: detail.slice(0, 600), appName: appName.slice(0, 80), at: Date.now(),
    approve: String(intent?.approve || '').trim().slice(0, 160),
    reject: String(intent?.reject || '').trim().slice(0, 160),
    approveText: pickZh(disp.approve) || '允许',
    questionId: String(rawQ?.id || '').slice(0, 80),
  }
}

/** 放行 DSH 原生授权卡，同时给小伙伴悬浮会话框挂一条只读的「等待授权」提醒（不参与回答）。 */
function forwardCuaApproval(request, rawQ, next) {
  let nid = ''
  try {
    nid = randomUUID()
    cuaAuthNotices.set(nid, buildCuaAuthNotice(rawQ))
    scheduleDrawerPush(0)
    const n = cuaAuthNotices.get(nid)
    if (n) {
      const bub = n.kind === 'system' ? '需要授权：允许使用键盘鼠标吗？' : n.appName ? `需要授权：允许操作「${n.appName}」吗？` : '需要你授权一下'
      sendOverlay('SAY -|think|' + bub)
    }
  } catch { }
  const clear = () => { if (nid && cuaAuthNotices.delete(nid)) { lastUserDecisionAt = Date.now(); scheduleDrawerPush(0) } }
  let result
  try { result = next() } catch (error) { clear(); throw error }
  try {
    if (result && typeof result.then === 'function') result.then(clear, clear)
    else clear()
    request?.signal?.addEventListener?.('abort', clear, { once: true })
  } catch { /* 清理失败不影响授权流程 */ }
  return result
}

function onQuestionRequest(request, next) {
  if (typeof next !== 'function') return undefined
  let questions = []
  try { questions = _sanitizeQuestionList(request?.questions) } catch { questions = [] }
  const rawApproval = Array.isArray(request?.questions)
    ? request.questions.find((q) => q && q.intent?.kind === 'approval')
    : null
  const agentId = String(request?.agent?.id || '')
  const deferReason = !overlayStatus().running ? 'overlay-not-running' : !ownerSession ? 'no-owner' : agentId !== ownerSession ? 'agent-mismatch' : questionGate ? 'gate-busy' : !questions.length ? 'empty' : readUiConfig().showCompanion === false ? 'showCompanion-false' : ''
  if (deferReason) return next()
  const id = randomUUID()
  const callerSignal = request?.signal
  const nativeCtl = new AbortController()
  let swapped = false
  try { request.signal = nativeCtl.signal; swapped = request.signal === nativeCtl.signal } catch { }
  return new Promise((resolve, reject) => {
    let finished = false
    const gate = {
      id, questions, resolve: null, reject: null, next,
      signal: callerSignal, onAbort: null, error: '',
      kind: rawApproval ? 'auth' : 'question',
      view: null,
    }
    if (rawApproval) {
      const view = buildCuaAuthNotice(rawApproval)
      view.id = id
      view.questionId = String(rawApproval.id || (questions[0] && questions[0].id) || '')
      gate.view = view
    }
    const closeGate = () => {
      try { _detachGate(gate) } catch { }
      if (questionGate === gate) questionGate = null
      lastUserDecisionAt = Date.now()
      scheduleDrawerPush(0)
    }
    const finish = (value, closeNative) => {
      if (finished) return
      finished = true
      closeGate()
      if (closeNative && swapped) { try { nativeCtl.abort() } catch { } }
      resolve(value)
    }
    const fail = (error, closeNative) => {
      if (finished) return
      finished = true
      closeGate()
      if (closeNative && swapped) { try { nativeCtl.abort() } catch { } }
      reject(error)
    }
    gate.resolve = (answers) => finish(answers, true)
    gate.reject = (error) => fail(error, true)
    gate.handBack = () => {
      if (finished) return
      if (questionGate === gate) { questionGate = null; scheduleDrawerPush(0) }
      // 原生卡已经在等待同一个请求；这里只撤掉悬浮窗镜像，不能再次调用 next()。
    }
    gate.onAbort = () => {
      if (finished) return
      try { if (swapped) nativeCtl.abort(callerSignal?.reason) } catch { }
      fail(_questionError('ask_user_question 已中止', 'ASK_ABORTED'), false)
    }
    questionGate = gate
    try { callerSignal?.addEventListener('abort', gate.onAbort, { once: true }) } catch { }
    if (callerSignal?.aborted) {
      gate.onAbort()
      return
    }
    try { sendOverlay('DRAWER 1') } catch { }
    scheduleDrawerPush(0)
    let nativeResult
    try { nativeResult = next() } catch (error) {
      fail(error, false)
      return
    }
    Promise.resolve(nativeResult).then((answer) => {
      if (finished) return
      finished = true
      closeGate()
      resolve(answer)
    }, (error) => {
      if (finished) return
      finished = true
      closeGate()
      reject(error)
    })
  })
}

function _handBackQuestionGate() {
  const gate = questionGate
  if (!gate) return
  if (typeof gate.handBack === 'function') { gate.handBack(); return }
  _detachGate(gate)
  questionGate = null
  scheduleDrawerPush(0)
  try { Promise.resolve(gate.next()).then(gate.resolve, gate.reject) } catch (error) { gate.reject(error) }
}

function _approvalViewOf(request, id) {
  let body = ''
  const dr = request?.displayReason
  if (typeof dr === 'string') body = dr.trim()
  else if (dr && typeof dr === 'object') {
    for (const key of ['zh-CN', 'zh_CN', 'zh', 'en']) {
      if (typeof dr[key] === 'string' && dr[key].trim()) { body = dr[key].trim(); break }
    }
  }
  if (!body && typeof request?.reason === 'string') body = request.reason.trim()
  return {
    id,
    toolName: _clipText(String(request?.toolName || '工具').trim(), 80),
    text: _clipText(body || '这个工具需要你的批准才能继续。', 1800),
  }
}

function onApprovalRequest(request, next) {
  if (typeof next !== 'function') return undefined
  const agentId = String(request?.agent?.id || '')
  if (!overlayStatus().running || !ownerSession || agentId !== ownerSession || approvalGate
    || readUiConfig().showCompanion === false) return next()
  if (request?.signal?.aborted) return Promise.resolve('cancelled')
  const id = randomUUID()
  const callerSignal = request?.signal
  const nativeCtl = new AbortController()
  let swapped = false
  // 只给原生 UI 一个可单独 abort 的派生 signal；approval 服务此前已捕获调用方原 signal，
  // 因此这里的 abort 只移除原生待确认卡，不会取消已经获准的工具执行。
  try { request.signal = nativeCtl.signal; swapped = request.signal === nativeCtl.signal } catch { }
  return new Promise((resolve, reject) => {
    let finished = false
    const gate = { id, resolve: null, reject: null, next, signal: callerSignal, onAbort: null, view: _approvalViewOf(request, id) }
    const closeGate = () => {
      try { _detachGate(gate) } catch { }
      if (approvalGate === gate) approvalGate = null
      lastUserDecisionAt = Date.now()
      scheduleDrawerPush(0)
    }
    const finish = (outcome, closeNative) => {
      if (finished) return
      finished = true
      closeGate()
      if (closeNative && swapped) { try { nativeCtl.abort() } catch { } }
      resolve(outcome)
    }
    gate.resolve = (outcome) => finish(outcome, true)
    gate.reject = (error) => {
      if (finished) return
      finished = true
      closeGate()
      if (swapped) { try { nativeCtl.abort() } catch { } }
      reject(error)
    }
    gate.handBack = () => {
      if (finished) return
      if (approvalGate === gate) { approvalGate = null; scheduleDrawerPush(0) }
      // 原生卡已经在等待同一个请求；这里只撤掉悬浮窗镜像，不能再次调用 next()。
    }
    approvalGate = gate
    gate.onAbort = () => {
      if (finished) return
      try { if (swapped) nativeCtl.abort(callerSignal?.reason) } catch { }
      finish('cancelled', false)
    }
    callerSignal?.addEventListener('abort', gate.onAbort, { once: true })
    try { sendOverlay('DRAWER 1') } catch { }
    scheduleDrawerPush(0)
    let nativeResult
    try { nativeResult = next() } catch (error) {
      finish('unavailable', false)
      return
    }
    Promise.resolve(nativeResult).then((outcome) => {
      if (finished) return
      finished = true
      closeGate()
      resolve(outcome)
    }, () => {
      if (finished) return
      finished = true
      closeGate()
      resolve('unavailable')
    })
  })
}

function _findFileAttachment(attachmentId) {
  for (let i = transcript.items.length - 1; i >= 0; i--) {
    const files = transcript.items[i]?.files
    if (!Array.isArray(files)) continue
    for (const file of files) if (file && file.attachmentId === attachmentId) return file
  }
  return null
}

async function _openChatAttachment(attachmentId) {
  const file = _findFileAttachment(attachmentId)
  if (!file) { try { sendOverlay('TOAST 找不到这个附件') } catch { } ; return }
  let path = ''
  try { path = String(screenHostCtx?.get?.('attachments')?.fileHostPath?.(file) || '') } catch { path = '' }
  if (!path) { try { sendOverlay('TOAST 这个附件不能在本机打开') } catch { } ; return }
  try {
    const child = spawn('explorer.exe', [path], { detached: true, stdio: 'ignore', windowsHide: false })
    child.on('error', () => { try { sendOverlay('TOAST 打开附件失败') } catch { } })
    child.unref()
  } catch { try { sendOverlay('TOAST 打开附件失败') } catch { } }
}

async function handleChatAction(action) {
  if (!action || typeof action !== 'object') return
  if (action.type === 'question-answer') {
    const gate = questionGate
    if (!gate || String(action.id) !== gate.id) return
    const answers = _parseQuestionAnswers(action, gate)
    if (!answers) {
      gate.error = '请为每一题选择一个选项或填写回答。'
      scheduleDrawerPush(0)
      return
    }
    _detachGate(gate)
    questionGate = null
    scheduleDrawerPush(0)
    gate.resolve(answers)
    return
  }
  if (action.type === 'question-cancel') {
    const gate = questionGate
    if (!gate || String(action.id) !== gate.id) return
    _detachGate(gate)
    questionGate = null
    scheduleDrawerPush(0)
    gate.reject(_questionError('你已取消回答', 'ASK_CANCELLED'))
    return
  }
  if (action.type === 'approval-answer') {
    const gate = approvalGate
    if (!gate || String(action.id) !== gate.id) return
    const outcome = String(action.outcome || '')
    if (outcome !== 'allowed-once' && outcome !== 'rejected' && outcome !== 'cancelled') return
    _detachGate(gate)
    approvalGate = null
    scheduleDrawerPush(0)
    gate.resolve(outcome)
    return
  }
  if (action.type === 'queue-remove' || action.type === 'queue-steer') {
    const itemId = String(action.id || '')
    if (!itemId) return
    const sc = screenHostCtx?.get?.('sessionController')
    if (!sc || typeof sc.updateQueue !== 'function' || !ownerSession) { sendOverlay('TOAST 排队操作失败：sessionController 不可用'); return }
    try {
      await sc.updateQueue({ sessionId: ownerSession, itemId, action: { kind: action.type === 'queue-remove' ? 'remove' : 'steer' } })
      sendOverlay('TOAST ' + (action.type === 'queue-remove' ? '已删除排队的消息' : '已置顶排队消息'))
    } catch (e) {
      sendOverlay('TOAST ' + (action.type === 'queue-remove' ? '删除失败：' : '置顶失败：') + String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 40))
    }
    autoStateLastKey = ''
    setTimeout(() => { void pollAutoStatus() }, 200)
    return
  }
  if (action.type === 'trace-retry') {
    // Only a user click can get here. We don't replay a shell/tool ourselves; we ask the owner agent
    // to retry the step it just reported as failed/waiting through the existing prompt path.
    await submitOverlayText('刚才那一步好像没成功，能再帮我试一次吗？如果还是不行，先告诉我卡在哪里就好。', null)
    return
  }
  if (action.type === 'trace-stop') {
    await stopFromOverlay(null)
    return
  }
  if (action.type === 'trace-handover') {
    await stopFromOverlay(null, { reason: 'handover' })
    try { sendOverlay('SAY happy|wave|好呀，接下来交给你啦～') } catch { }
    try { sendOverlay('TOAST 已交给你啦 · 我先在旁边乖乖待着') } catch { }
    return
  }
  if (action.type === 'open-attachment') {
    await _openChatAttachment(String(action.attachmentId || ''))
  }
}

function _disposeOpenGates() {
  if (questionGate) {
    const gate = questionGate
    _detachGate(gate)
    questionGate = null
    try { gate.reject(_questionError('小伙伴插件已停止', 'ASK_ABORTED')) } catch { }
  }
  if (approvalGate) {
    const gate = approvalGate
    _detachGate(gate)
    approvalGate = null
    try { gate.resolve('cancelled') } catch { }
  }
  scheduleDrawerPush(0)
}

function _handBackOpenGates() {
  if (questionGate) _handBackQuestionGate()
  if (approvalGate) {
    const gate = approvalGate
    if (typeof gate.handBack === 'function') { gate.handBack(); return }
    _detachGate(gate)
    approvalGate = null
    scheduleDrawerPush(0)
    try { Promise.resolve(gate.next()).then(gate.resolve, () => gate.resolve('cancelled')) } catch (error) { gate.resolve('cancelled') }
  }
}

function pushChatToOverlay() {
  if (!overlayStatus().running || chatPushBusy) return
  chatPushBusy = true
  try {
    let live = null
    if (ownerSession) {
      try { live = screenHostCtx?.get?.('sessions')?.get?.(ownerSession) || null } catch { live = null }
    }
    let messages = []
    if (live && typeof live.deriveMessages === 'function') {
      try { messages = live.deriveMessages() || [] } catch { messages = [] }
    }
    const rows = []
    const toolResults = new Map()
    for (const m of messages) {
      if (!m || m.role !== 'tool') continue
      const id = String(m.toolCallId || m.source?.callId || '')
      if (!id) continue
      let t = _contentText(m).trim()
      if (!t) t = '（无输出）'
      if (t.length > 1200) t = t.slice(0, 1200) + '…'
      toolResults.set(id, t)
    }
    for (let i = messages.length - 1; i >= 0 && rows.length < 30; i--) {
      const m = messages[i]
      if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue
      // 只显示真正由用户/助手说的话；跳过时间、工作目录、内存、技能目录等注入的上下文。
      if (m.role === 'user' && m.source && m.source.kind && m.source.kind !== 'user') continue
      const parts = []
      if (m.role === 'user') {
        const t = _contentText(m)
        if (t) parts.push(['user', t])
      } else if (Array.isArray(m.content)) {
        for (const b of m.content) {
          if (!b) continue
          if (b.type === 'text') {
            const t = String(b.text ?? '').trim()
            if (t) parts.push(['assistant', t])
          } else if (b.type === 'tool-call') {
            let desc = ''
            let args = String(b.arguments ?? '').trim()
            try { const a = JSON.parse(args || '{}'); desc = String(a.description || a.title || '').replace(/\s+/g, ' ').slice(0, 80); args = JSON.stringify(a, null, 2) } catch { }
            if (args.length > 1200) args = args.slice(0, 1200) + '…'
            const id = String(b.id || '') || ('tool-' + i + '-' + parts.length)
            const res = toolResults.get(id) || ''
            const detail = args + (res ? '\n\n—— 结果 ——\n' + res : '\n\n（还没有结果）')
            parts.push(['tool', '工具 · ' + String(b.name || 'tool') + (desc ? '  ' + desc : ''), detail, id])
          }
        }
      } else {
        const t = _contentText(m)
        if (t) parts.push(['assistant', t])
      }
      for (let j = parts.length - 1; j >= 0 && rows.length < 30; j--) {
        let [role, text, detail = '', key = ''] = parts[j]
        if (text.length > 3000) text = text.slice(0, 3000) + '…'
        rows.unshift([role, text, detail, key])
      }
    }
    const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64')
    sendOverlay('CHATBEGIN')
    sendOverlay('CHATTITLE ' + b64(ownerTitle || (ownerSession ? shortSessionId(ownerSession) : '')))
    for (const [role, text, detail, key] of rows) {
      let line = 'CHATMSG ' + role + ' ' + b64(text)
      if (role === 'tool') line += '|' + b64(detail || '') + '|' + b64(key || '')
      sendOverlay(line)
    }
    sendOverlay('CHATEND')
  } catch { /* 悬浮会话框数据失败不影响其它 overlay 功能 */ }
  finally { chatPushBusy = false }
}

// ---------------------------------------------------------------------------
// 双轨：前台 owner 会话照常对话；复杂的后台任务交给新建的普通 DSH 会话跑。
// 这里只做「派活 / 查状态 / 取回结果 / 取消」，不改变 owner、不会把后台事件串进悬浮会话框。
// ---------------------------------------------------------------------------
function _backgroundView(t) {
  return { id: t.id, sessionId: t.sessionId, status: t.status, task: t.task, lastText: t.lastText }
}

function _findBackground(idOrSession) {
  const q = String(idOrSession || '').trim()
  if (!q) return null
  for (const rec of backgroundTasks.values()) {
    if (rec.id === q || rec.sessionId === q) return rec
  }
  return null
}

async function startBackgroundTask(text, verify = {}) {
  const sc = screenHostCtx?.get?.('sessionController')
  if (!sc || typeof sc.create !== 'function' || typeof sc.prompt !== 'function') return { ok: false, text: 'sessionController 不可用' }
  const taskText = String(text || '').trim()
  if (!taskText) return { ok: false, text: '后台任务内容为空' }
  if (!ownerSession) return { ok: false, text: '还没有接入会话' }
  let cwd = ''
  try { const r = await getVisibleSessions(); cwd = r.items.find((s) => s.sessionId === ownerSession)?.cwd || '' } catch { }
  let created = null
  try { created = await sc.create(cwd ? { cwd } : {}) } catch (error) {
    return { ok: false, text: '新建后台会话失败：' + String(error?.message ?? error).slice(0, 160) }
  }
  const sid = String(created?.sessionId || '')
  if (!sid) return { ok: false, text: '新建后台会话失败：没有返回 sessionId' }
  const rec = {
    id: 'bg-' + (++backgroundSeq), sessionId: sid, status: 'running',
    task: taskText.slice(0, 200), lastText: '', startedAt: Date.now(), finishedAt: 0,
    verifyPath: String(verify?.path || '').trim(), verifyContains: typeof verify?.contains === 'string' ? verify.contains : '',
  }
  backgroundTasks.set(sid, rec)
  scheduleDrawerPush(0)
  try {
    await sc.prompt({
      requestId: randomUUID(), sessionId: sid, mode: 'queue',
      content: [{ type: 'text', text: taskText }],
      clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }, new AbortController().signal)
  } catch (error) {
    rec.status = 'error'
    rec.finishedAt = Date.now()
    return { ok: false, text: '后台会话已建，但任务没有派出去：' + String(error?.message ?? error).slice(0, 160) }
  }
  return {
    ok: true, backgroundId: rec.id, sessionId: sid,
    text: `已交给后台会话 ${shortSessionId(sid)}（${rec.id}）执行。主会话不用等它，可以继续说别的；用 screen_act_background result 传 id 查看结果。`,
  }
}

function handleBackgroundEvent(sid, event) {
  const rec = backgroundTasks.get(sid)
  if (!rec) return
  const t = String(event?.type || '')
  if (t === 'assistant/message') {
    const tx = _contentText(event.data?.message)
    if (tx) rec.lastText = tx.slice(0, 4000)
    scheduleDrawerPush(0)
  }
  if (t === 'turn/end') {
    const kind = String(event.data?.reason?.kind || '')
    rec.status = kind === 'completed' ? 'done' : kind === 'aborted' ? 'cancelled' : kind === 'error' ? 'error' : kind || 'done'
    rec.finishedAt = Date.now()
    scheduleDrawerPush(0)
    if (rec.status === 'done') { try { sendOverlay('TOAST 后台完成 · ' + rec.task.slice(0, 20)) } catch { } }
    if (rec.status === 'done' && rec.verifyPath) { try { verifyBackgroundFile(rec) } catch { } }
    scheduleBackgroundReceipt(rec)
  }
}

// T05：可信完成回执。后台结束后等 owner 空闲，再发**一次**只读回执；不 sc.prompt、不新起模型回合。
// verified 默认 false（没有独立证据时不自称已验证）；取消/失败不写成完成。
function deliverBackgroundReceiptNow(rec, ownerIdleAt = null) {
  if (!rec || rec.receiptDelivered) return
  const status = String(rec.status || '')
  const isDone = status === 'done'
  const isCancelled = status === 'cancelled'
  const head = isDone ? '后台任务完成' : isCancelled ? '后台任务已停止' : '后台任务失败'
  const summary = String(rec.lastText || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  const ev = rec.evidence && rec.evidence.verified === true ? rec.evidence : null
  rec.receipt = {
    id: rec.id,
    status,
    title: head,
    summary,
    verified: !!ev,
    verifiedBy: ev ? String(ev.verifiedBy || 'external') : 'none',
    evidence: ev ? { detail: String(ev.detail || '').slice(0, 500), at: ev.at } : null,
    deliveredAt: Date.now(),
    finishedAt: rec.finishedAt,
    ownerIdleAt: ownerIdleAt || null,
    idleToReceiptMs: ownerIdleAt ? Date.now() - ownerIdleAt : null,
    text: `${head} · ${rec.id}${summary ? ' · ' + summary : ''} · ${ev ? '已验证' : '未验证'}`,
  }
  rec.receiptDelivered = true
  try {
    // 测试可设 SCREEN_ACT_T05_RECEIPTS_DIR 指到临时目录，别污染真实的证据文件 t05-receipts.jsonl。
    const dir = process.env.SCREEN_ACT_T05_RECEIPTS_DIR || join(dirname(fileURLToPath(import.meta.url)), 'bench', 'e2e', 'results')
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, 't05-receipts.jsonl'), JSON.stringify({ kind: 't05-receipt', ...rec.receipt }) + '\n', 'utf8')
  } catch { }
  scheduleDrawerPush(0)
  try { sendOverlay('SAY -|think|' + rec.receipt.text.slice(0, 120)) } catch { }
  try { sendOverlay('TOAST ' + rec.receipt.text.slice(0, 60)) } catch { }
}

/** 独立验证者调用：为一条后台任务记录证据。只有 verified:true 才让回执标“已验证”。 */
function recordBackgroundEvidence(idOrSession, info) {
  const rec = _findBackground(idOrSession)
  if (!rec) return { ok: false, text: '找不到这个后台任务：' + String(idOrSession ?? '') }
  const verified = info && info.verified === true
  rec.evidence = {
    verified,
    verifiedBy: String((info && info.verifiedBy) || 'external').slice(0, 80),
    detail: String((info && info.detail) || '').slice(0, 500),
    at: Date.now(),
  }
  return { ok: true, verified, verifiedBy: rec.evidence.verifiedBy }
}

/** T05：`screen_act_background start` 的 verifyPath/verifyContains → 插件自己读文件做确定性独立检查
 *  （不信模型自述）。文件存在且（若有）含指定文本才 verified=true。 */
function verifyBackgroundFile(rec) {
  if (!rec || !rec.verifyPath) return
  let verified = false
  let detail = ''
  try {
    const st = statSync(rec.verifyPath)
    if (!st.isFile()) detail = '不是文件：' + rec.verifyPath
    else if (rec.verifyContains) {
      if (st.size > 8 * 1024 * 1024) detail = '文件超过 8MB，未做内容检查'
      else {
        verified = readFileSync(rec.verifyPath, 'utf8').includes(rec.verifyContains)
        detail = verified ? '文件存在且含指定文本' : '文件存在但不含指定文本'
      }
    } else { verified = true; detail = '文件存在' }
  } catch (error) {
    detail = '检查失败：' + String(error?.message ?? error).slice(0, 200)
  }
  try { recordBackgroundEvidence(rec.id, { verified, verifiedBy: 'file-check', detail }) } catch { }
}

/** owner 的 turn/end 到达 = 这一刻 owner 已经空闲，直接 flush 待发回执，不等下一次 250ms 轮询（自动 goal_round 紧接着来时会错过空闲窗）。 */
function flushBackgroundReceiptsNow(ownerIdleAt = null) {
  for (const rec of backgroundTasks.values()) {
    if (rec.receiptScheduled && !rec.receiptDelivered) {
      deliverBackgroundReceiptNow(rec, ownerIdleAt)
    }
  }
}

function scheduleBackgroundReceipt(rec) {
  if (!rec || rec.receiptScheduled || rec.receiptDelivered) return
  rec.receiptScheduled = true
  let attempts = 0
  const tryDeliver = async () => {
    if (rec.receiptDelivered) return
    let busy = false
    try {
      const sc = screenHostCtx?.get?.('sessionController')
      if (sc && typeof sc.state === 'function' && ownerSession) {
        const st = await sc.state({ sessionId: ownerSession }, new AbortController().signal)
        busy = st?.running === true
      }
    } catch { busy = false }
    if (busy && attempts < 480) {
      attempts += 1
      setTimeout(tryDeliver, 250)
      return
    }
    deliverBackgroundReceiptNow(rec)
  }
  void tryDeliver()
}

// ---------------------------------------------------------------------------
// 环境自检（设置页按钮 + screen_act_check 工具 + HTTP 路由共用一份实现）
// ---------------------------------------------------------------------------
async function probeLocalOcr() {
  const file = join(tmpdir(), `screen-act-selfcheck-${process.pid}-${Date.now()}.png`)
  try {
    const sharp = (await import('sharp')).default
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="220"><rect width="100%" height="100%" fill="#ffffff"/><text x="450" y="140" font-family="Arial" font-size="86" font-weight="700" text-anchor="middle" fill="#000000">SCREEN ACT 123</text></svg>'
    await writeFile(file, await sharp(Buffer.from(svg)).png().toBuffer())
    const started = Date.now()
    const result = await look(file, {})
    const lines = Array.isArray(result?.lines) ? result.lines : []
    const content = String(result?.text || lines.map((l) => l?.text || '').join(' ')).toUpperCase().replace(/[^A-Z0-9]/g, '')
    const ok = lines.length > 0 && (content.includes('SCREEN') || content.includes('ACT123'))
    if (ok) return { ok: true, detail: `RapidOCR 跑通自检图：${lines.length} 行 / ${Date.now() - started}ms` }
    return { ok: false, detail: `RapidOCR 能跑但没有读出自检图的字（${Date.now() - started}ms）` }
  } catch (error) {
    return { ok: false, detail: `本地 OCR 不可用：${String(error?.message || error).slice(0, 220)}` }
  } finally {
    try { await unlink(file) } catch { }
  }
}

function hasTool(name, scope) {
  try {
    const tools = screenHostCtx?.tools
    if (!tools) return false
    if (typeof tools.get === 'function' && tools.get(name, scope)) return true
    if (typeof tools.getAll === 'function') return tools.getAll().some((t) => t && t.name === name)
  } catch { }
  return false
}

function currentRouteForCheck(exec) {
  try {
    if (ownerSession) {
      const live = screenHostCtx?.get?.('sessions')?.get?.(ownerSession)
      const cfg = live?.requestHeader?.()?.config
      if (cfg?.provider && cfg?.model) return { provider: cfg.provider, model: cfg.model, fromOwner: true }
    }
  } catch { }
  return routeOf(exec)
}

function speechPhaseReady(p) {
  const phase = p?.preparation?.phase || p?.availability?.phase || ''
  return phase === 'ready' || phase === 'standby'
}

function unifiedDiagnostics() {
  try {
    const root = dirname(fileURLToPath(import.meta.url))
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    const wanted = ['unified/index.js', 'unified/screen-action-core.mjs', 'unified/uia-adapter.mjs', 'unified/orb-visual-adapter.mjs', 'cordis.patch.yml']
    const files = wanted.map((f) => ({ file: f, exists: existsSync(join(root, f)) }))
    let patch = ''
    try { patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8') } catch { }
    // 本地 link 包叫 @local/screen-act，npm 包叫 dsh-screen-act：两种名字都认。
    const preset = patch.includes('preset-screen-act-unified') && /(?:@local\/screen-act|dsh-screen-act)\/unified/.test(patch)
    return {
      root, packageName: String(pkg.name || ''), version: String(pkg.version || ''),
      subpathExport: String(pkg.exports?.['./unified'] || ''), preset, files,
      ok: preset && files.every((x) => x.exists) && !!pkg.exports?.['./unified'],
    }
  } catch (error) {
    return { ok: false, error: String(error?.message || error).slice(0, 200), files: [], preset: false }
  }
}

async function runSelfCheck(exec) {
  const checks = []
  const add = (id, title, status, detail) => { checks.push({ id, title, status, detail }) }

  add('plugin', 'screen-act 版本', 'ok', 'v' + PLUGIN_VERSION + ' · ' + (readUiConfig().voiceEnabled ? '语音已开启' : '语音已关闭'))
  add('platform', '运行平台', process.platform === 'win32' ? 'ok' : 'fail',
    `${process.platform} ${process.arch} · Node ${process.versions.node}`
    + (process.platform === 'win32' ? '' : ' · screen-act 的 overlay 只支持 Windows'))

  let dshVersion = ''
  try {
    dshVersion = String(process.env.DSH_CLIENT_VERSION || '')
    if (!dshVersion) {
      const dir = process.env.DSH_INSTALL_DIR || ''
      if (dir) dshVersion = String(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version || '')
    }
  } catch { }
  if (dshVersion) add('runtime', 'DSH 运行时', 'ok', `DSH ${dshVersion}`)
  else add('runtime', 'DSH 运行时', 'warn', '读不到 DSH 版本号，但所需 Host 服务在本次检查中可用（不影响使用）。')

  const sc = screenHostCtx?.get?.('sessionController')
  add('host-api', 'DSH Host 接口', sc && typeof sc.state === 'function' && screenHostCtx?.get?.('configEditor') ? 'ok' : 'warn',
    sc && typeof sc.state === 'function' ? 'sessionController / configEditor 可用' : 'sessionController 不可用：圆团状态、输入条和接入会话会受限。')

  try {
    const deps = checkRuntimeDeps()
    if (deps.ok) add('deps', '圆团运行依赖', 'ok', deps.items.map((x) => x.name + ' ' + x.detail).join(' · '))
    else {
      const miss = deps.items.filter((x) => !x.ok)
      add('deps', '圆团运行依赖', 'warn', '缺 ' + miss.map((x) => x.name).join('、') + ' → ' + miss.map((x) => x.fix).filter(Boolean).join('；'))
    }
  } catch (error) { add('deps', '圆团运行依赖', 'warn', '依赖检查失败：' + String(error?.message || error).slice(0, 160)) }

  {
    const vk = voiceKwsState()
    if (vk.installed) add('voice-kws', '语音组件', 'ok', 'v' + (vk.version || '?') + (vk.bundled ? ' · 内置' : ' · 已下载') + ' · ' + vk.dir)
    else if (vk.downloading) add('voice-kws', '语音组件', 'ok', '正在下载… ' + (vk.percent >= 0 ? vk.percent + '%' : ''))
    else if (vk.lastError) add('voice-kws', '语音组件', 'warn', '未安装 · 上次失败：' + vk.lastError + ' → 设置 → 语音 → 重新下载')
    else add('voice-kws', '语音组件', 'ok', '未安装（默认；开启语音时自动下载约 21.6MB）')
  }

  if (!ownerSession) {
    add('session', '接入会话', 'warn', '尚未接入：在新会话调用 screen_action（screen-act unified 模式）会自动接入；也可在 设置 → 小伙伴设置 → 接入的会话 里选择。')
  } else {
    let title = ''
    let found = false
    try {
      const list = await getVisibleSessions()
      const hit = list.ok ? list.items.find((s) => s.sessionId === ownerSession) : null
      found = !!hit
      title = hit?.title || ''
    } catch { }
    add('session', '接入会话', ownerValidity === false || !found ? 'warn' : 'ok',
      found ? `「${title || shortSessionId(ownerSession)}」 · ${shortSessionId(ownerSession)}`
        : '接入的会话已不在会话列表里。稍后会自动解除，或到 设置 → 小伙伴设置 → 接入的会话 重新选择。')
  }

  let st = overlayStatus()
  if (!st.running && readUiConfig().autoStart) {
    try { await ensureAutoOverlay(); st = overlayStatus() } catch { }
  }
  add('overlay', '桌面圆团 overlay', st.running ? 'ok' : 'fail',
    st.running ? `运行中 · pid ${st.pid}` : '未运行：圆团、任务阶段光环和悬浮窗都不可用。' + (st.lastError ? `（上次启动失败：${String(st.lastError).slice(0, 160)}）` : '') + ' 下一步：设置 → 小伙伴设置 → 环境自检 点「一键部署」；仍不行就把下面的「导出诊断包」发给作者就好（451499867@qq.com）。')

  {
    const hc = readUiConfig()
    if (!hc.hotkeysEnabled) {
      add('hotkeys', '全局热键', 'ok', '总开关关闭（不影响悬浮会话框和圆团上的按钮）。')
    } else {
      const specs = { input: hc.hotkeyInput, voice: hc.hotkeyVoice, stop: hc.hotkeyStop }
      const names = { input: '打开对话', voice: '开始听写', stop: '全部停止' }
      const active = ['input', 'voice', 'stop'].filter((k) => specs[k] && specs[k] !== 'off')
      if (active.length === 0) {
        add('hotkeys', '全局热键', 'ok', '三个热键都留空（等于关闭）。')
      } else {
        const problems = []
        for (const key of active) {
          const r = hotkeyReports[key]
          if (!r || r.spec !== specs[key]) problems.push(`${names[key]} ${specs[key]} 尚无注册结果（可在设置里改一下热键，或重载插件）`)
          else if (r.status === 'fail') problems.push(r.code === 1409
            ? `${names[key]} ${specs[key]} 被其他程序占用 → 换一个组合键，或关闭占用它的程序`
            : `${names[key]} ${specs[key]} 注册失败（Win32 ${r.code || '未知'}）→ 换一个组合键试试`)
          else if (r.status === 'bad') problems.push(`${names[key]} ${specs[key]} 格式不对 → 用 Ctrl+Alt+Space 这样的组合`)
        }
        add('hotkeys', '全局热键', problems.length ? 'warn' : 'ok',
          problems.length ? problems.join('；') : active.map((k) => `${names[k]} ${specs[k]}`).join('；') + ' · 全部注册成功')
      }
    }
  }

  try {
    const u = unifiedDiagnostics()
    const missing = (u.files || []).filter((x) => !x.exists).map((x) => x.file)
    let detail = u.preset ? 'screen-act unified preset + screen_action 动作层随包提供' : '未找到 screen-act unified preset / @local/screen-act/unified export'
    if (missing.length) detail += ' · 缺文件：' + missing.join(', ')
    const scAgent = exec?.agent || (ownerAgent && ownerAgent.id === ownerSession ? ownerAgent : null)
    if (scAgent && typeof hasTool === 'function') {
      const hasAction = hasTool('screen_action', scAgent)
      detail += hasAction ? ' · 当前会话可用 screen_action' : ' · 当前会话没有 screen_action（请选 screen-act unified 模式）'
    }
    add('unified', 'screen-act unified 模式', u.ok ? 'ok' : 'fail', detail)
  } catch (error) { add('unified', 'screen-act unified 模式', 'warn', '检查失败：' + String(error?.message || error).slice(0, 160)) }

  let ocr = { ok: false, detail: '' }
  const ocrBytes = await ocrModelBytes()
  if (ocrBytes < 30000000) {
    add('ocr', '本地 OCR (RapidOCR)', 'warn', 'OCR 模型尚未下载（当前 ' + (Math.round(ocrBytes / 104857.6) / 10) + 'MB / 约 30MB）。下一步：点「一键部署」，部署时会下载模型并显示进度。')
  } else {
    ocr = await probeLocalOcr()
    add('ocr', '本地 OCR (RapidOCR)', ocr.ok ? 'ok' : 'fail', ocr.detail + (ocr.ok ? '' : ' · 下一步：重新点「一键部署」；还不行就导出诊断包发给作者就好（451499867@qq.com）。'))
  }

  try {
    const stt = screenHostCtx?.get?.('speechToText')
    const tts = screenHostCtx?.get?.('textToSpeech')
    const sttSnap = stt && typeof stt.snapshot === 'function' ? stt.snapshot() : null
    const ttsSnap = tts && typeof tts.snapshot === 'function' ? tts.snapshot() : null
    const phaseOf = (p) => p?.preparation?.phase || p?.availability?.phase || 'unknown'
    const lineOf = (snap) => (snap?.providers || []).map((p) => {
      const prep = p.preparation
      const pct = prep?.phase === 'downloading' && prep.totalBytes > 0 ? ` ${Math.round(prep.completedBytes / prep.totalBytes * 100)}%` : ''
      return `${p.name} ${phaseOf(p)}${pct}`
    }).join(' / ')
    const sttLine = stt ? (lineOf(sttSnap) || '无识别器') : '未启用'
    const ttsLine = tts ? (lineOf(ttsSnap) || '无朗读器') : '未启用'
    const sttReady = Boolean((sttSnap?.providers || []).some((p) => speechPhaseReady(p)))
    const ttsReady = Boolean((ttsSnap?.providers || []).some((p) => speechPhaseReady(p)))
    add('voice', '语音服务', sttReady && ttsReady ? 'ok' : 'warn',
      `语音输入：${sttLine}；语音朗读：${ttsLine}${sttReady && ttsReady ? '' : '（在 设置 → 插件 → 语音输入/语音朗读 里准备）'}`)
  } catch (error) {
    add('voice', '语音服务', 'warn', `读不到语音服务：${String(error?.message || error).slice(0, 160)}`)
  }

  const route = currentRouteForCheck(exec)
  let visionHelp = null
  if (!route?.provider || !route?.model) {
    add('vision', '模型看图能力', 'warn', '拿不到当前模型路由；发一轮对话后再检查，或直接在对话里让模型调用 screen_act_check。')
  } else {
    try {
      const llm = screenHostCtx?.get?.('llm')
      const info = await llm.resolveModelInfo(route.provider, route.model)
      const mods = Array.isArray(info?.inputModalities) ? info.inputModalities : []
      const label = `${route.provider}/${route.model}`
      if (mods.includes('image')) {
        add('vision', '模型看图能力', 'ok', `${label} 声明支持图片输入（${mods.join(', ')}）`)
      } else {
        add('vision', '模型看图能力', 'warn',
          `${label} 没有声明图片输入（${mods.join(', ') || '未声明'}）：DSH 会把图剥掉，原生看图 / OCR 拿不准时的补看用不了；本地 OCR 仍可用。修法：设置 → 模型 → 展开该模型 → Input types 勾上 Image（保留 Text）→ Apply。`)
        visionHelp = {
          title: '当前模型没有声明支持图片输入',
          route: label,
          steps: [
            '打开 DSH 的 设置 → 模型，找到当前在用的模型（点该行 / Model options 展开）。',
            '在「Input types（输入类型）」勾上 Image（Text 保留别取消）→ Apply 保存。DeepSeek 路由存的是 inputModalities；pi-ai 路由存的是 input: [text, image]。',
            '回到这里点「重新检查」或说「检查一下 screen-act」。模型收回图后原生看图可用；本地 OCR 不受影响。',
            '如果这个模型/网关本身不支持图片：在模型选择里换一个声明支持图片输入的模型。',
          ],
          copyText: `模型 ${label} 没有声明图片输入（inputModalities: ${mods.join(', ') || '未声明'}）。修法：DSH 设置 → 模型 → 展开该模型 → Input types 勾上 Image（保留 Text）→ Apply。DeepSeek 路由写 inputModalities，pi-ai 路由写 input: [text, image]；也可以换成声明支持图片的模型。本地 OCR 仍可用。`,
        }
      }
    } catch (error) {
      add('vision', '模型看图能力', 'warn', `读取模型能力失败：${String(error?.message || error).slice(0, 160)}`)
    }
  }

  try {
    const gs = interruptGate.snapshot()
    const at = ownerSession ? interruptGate.activeTurn(ownerSession) : null
    const latched = ownerSession ? interruptGate.isLatched(ownerSession) : false
    const ts = takeoverTrace.status()
    add('t03-state', 'T03 状态（诊断）', 'ok',
      `activeTurn=${!!at} latched=${latched} cuaExecInFlight=${cuaExecInFlight} cuaSystemInput=${cuaSystemInputActive}`
      + ` · 最近 REAL_INPUT=${ts.lastInputAt ?? '还没收到'}`
      + ` · 最近 latch=${ts.lastLatchAt ?? '还没触发'}`
      + ` · traces=${ts.traces}`
      + ` · 钩子心跳=${overlayHeartbeatAtMs ? new Date(overlayHeartbeatAtMs).toISOString() : '无'}`
      + (ts.lastTrace ? ` · 最近端到端=${ts.lastTrace.latchMinusInputMs ?? '-'}ms cuaAfterLatch=${ts.lastTrace.cuaAfterLatch}` : ''))
  } catch (error) {
    add('t03-state', 'T03 状态（诊断）', 'warn', '读取状态失败：' + String(error?.message || error).slice(0, 120))
  }

  try {
    const sp = statusPhraseGate.snapshot()
    add('status-phrase', '状态短句（诊断）', 'ok',
      `已发=${lastStatusPhrase || '—'} · 本轮=${sp.count} 条 · 最近=${sp.lastKey || '—'}`)
  } catch { }

  const failed = checks.filter((c) => c.status === 'fail').length
  const warned = checks.filter((c) => c.status === 'warn').length
  const summary = failed ? `有 ${failed} 项不可用，${warned} 项注意 — 见下方。`
    : warned ? `基本可用，有 ${warned} 项注意 — 见下方。` : '全部通过，可以正常使用。'
  const icon = { ok: '✔', warn: '⚠', fail: '✘' }
  const text = `screen-act 环境自检：${summary}\n` + checks.map((c) => `${icon[c.status] || '·'} ${c.title}：${c.detail}`).join('\n')
  return { ok: failed === 0, summary, checks, text, ownerSessionId: ownerSession, currentRoute: route?.provider && route?.model ? `${route.provider}/${route.model}` : '', visionHelp }
}

// ---------------------------------------------------------------------------
// 一键部署（v0.51）：把第一次使用前能自动准备的东西一次准备好。
// ---------------------------------------------------------------------------
async function patchScreenConfigFields(patch) {
  try {
    const host = screenHostCtx
    const entry = host?.fiber?.entry
    const editor = host?.get?.('configEditor')
    if (!entry || !editor || typeof editor.edit !== 'function') return false
    await editor.edit(entry, (current) => ({ ...current, ...patch }))
    return true
  } catch { return false }
}

let setupProgress = null
async function runSetup(exec) {
  const steps = []
  const add = (label, ok, detail) => { steps.push({ label, ok: !!ok, detail: detail || '' }) }

  // 1) 接入当前会话
  const callerId = exec?.agent?.id ? String(exec.agent.id) : ''
  try { if (callerId && !ownerSession) await claimOwnerIfNeeded(callerId) } catch { }
  if (callerId && ownerSession === callerId) ownerAgent = exec.agent
  add('接入当前会话', !!ownerSession,
    ownerSession ? `小伙伴跟随会话 ${shortSessionId(ownerSession)}` : '尚未接入：在新会话第一次调用 screen_action 会自动接入，也可以在设置里选')

  try {
    const u = unifiedDiagnostics()
    add('screen-act unified 模式', !!u.ok, u.ok ? 'preset + screen_action 动作层随包具备；新会话选 screen-act unified 即可' : 'unified preset/动作层缺失：' + (u.error || (u.files || []).filter((x) => !x.exists).map((x) => x.file).join(', ')))
  } catch (error) { add('screen-act unified 模式', false, String(error?.message || error).slice(0, 160)) }

  // 2) 圆团 overlay：必要时先打开「随 DSH 启动」，再启动并等它就绪
  let st = overlayStatus()
  if (!st.running) {
    try { if (screenConfig && screenConfig.autoStart === false) await patchScreenConfigFields({ autoStart: true }) } catch { }
    try { await ensureAutoOverlay() } catch { }
    for (let i = 0; i < 40 && !overlayStatus().running; i++) await new Promise((r) => setTimeout(r, 100))
    st = overlayStatus()
  }
  add('桌面圆团 overlay', st.running,
    st.running ? `运行中 · pid ${st.pid}` : '没有启动成功；首次需要编译 C# overlay（Windows 自带 .NET Framework 4.x）。稍后再点一次，或看最后的自检信息。')

  // 3) 部署阶段先预下载 OCR 模型（带进度），再预热本地 OCR
  setupProgress = { text: '正在准备 OCR 模型（首次约 30MB）…', percent: 0, at: Date.now() }
  try {
    const w = await warmOcrModels({ onProgress: (p) => { setupProgress = { ...p, at: Date.now() } } })
    setupProgress = { text: 'OCR 模型已就绪，正在预热…', percent: 100, at: Date.now() }
    const ocr = await probeLocalOcr()
    add('本地 OCR（模型）', ocr.ok, ocr.ok ? '模型已下载 ' + (Math.round(w.bytes / 104857.6) / 10) + 'MB · ' + ocr.detail : ocr.detail + ' · 模型已就绪但自检读图没过：重新点「一键部署」或导出诊断包发给作者就好（451499867@qq.com）。')
  } catch (error) {
    const msg = String(error?.message || error).slice(0, 240)
    add('本地 OCR（模型）', false, 'OCR 模型下载失败：' + msg + ' · 检查网络后点「一键部署」重试；离线可设 RAPIDOCR_MODEL_DIR 指向含模型的目录。')
  } finally { setupProgress = null }

  // 4) 最终自检：列出还要手动处理的可选项
  let check = null
  try { check = await runSelfCheck(exec) } catch { check = null }
  const manual = (check?.checks || []).filter((c) => c.status !== 'ok' && !['session', 'overlay', 'ocr', 'voice'].includes(c.id))
  const lines = ['screen-act 一键部署：']
  for (const s of steps) lines.push(`${s.ok ? '✔' : '✘'} ${s.label} — ${s.detail}`)
  if (manual.length) {
    lines.push('', '还需要你留意（不影响本地看屏）：')
    for (const c of manual) lines.push(`· ${c.title}：${c.detail}`)
  }
  if (check?.visionHelp) {
    lines.push('', '让模型支持图像输入（可选；本地 OCR 仍可用）：')
    check.visionHelp.steps.forEach((x, i) => lines.push(`${i + 1}. ${x}`))
  }
  if (!manual.length && steps.every((s) => s.ok)) {
    lines.push('', '环境就绪！在新会话的模式下拉里选择 screen-act unified，然后直接对 AI 说：「帮我打开计算器，算一下 123 × 456」「读一下这个弹窗里写了什么」。')
    lines.push('screen-act unified 用自己的 screen_action 动作层看窗口并动手（UIA 优先，读不到再看图）；不需要官方 CUA。')
  }
  return {
    ok: steps.every((s) => s.ok),
    text: lines.join('\n'),
    steps,
    summary: check?.summary || '',
    checks: check?.checks || [],
    visionHelp: check?.visionHelp || null,
  }
}

/**
 * 设置页的「一键检查并修复」：先做只读自检；如果有能自动补齐的项（圆团 overlay、OCR 模型），
 * 就直接跑一遍 runSetup 的部署动作，再返回新的自检结果。不能自动修的保持提示，不猜。
 */
async function runCheckHeal(exec) {
  const before = await runSelfCheck(exec)
  const healable = new Set(['overlay', 'ocr'])
  const needs = (before.checks || []).filter((c) => c.status !== 'ok' && healable.has(c.id))
  let after = before
  let setupResult = null
  if (needs.length) {
    try { setupResult = await runSetup(exec) } catch (error) { noteError('runCheckHeal', error) }
    if (setupResult && Array.isArray(setupResult.checks)) after = setupResult
    else after = await runSelfCheck(exec)
  }
  const healed = setupResult && Array.isArray(setupResult.steps) ? setupResult.steps.filter((s) => s.ok).map((s) => s.label) : []
  return {
    ...after,
    healed,
    beforeSummary: before.summary || '',
    beforeChecks: before.checks || [],
    steps: setupResult?.steps || [],
    text: setupResult?.text || after.text || '',
  }
}

function diagDownloadsDir() {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', "(New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path"], { windowsHide: true, stdio: 'pipe', timeout: 5000 }).toString('utf8').trim()
    if (out) return out
  } catch { }
  return join(homedir(), 'Downloads')
}

async function exportDiagnostics(opts = {}) {
  let selfCheck = null
  if (opts && opts.skipSelfCheck) selfCheck = { ok: true, summary: '（测试：跳过自检）', checks: [], text: '' }
  else try { selfCheck = await runSelfCheck(null) } catch (error) { selfCheck = { ok: false, summary: '自检失败：' + String(error?.message || error), checks: [], text: '' } }
  let deps = null
  try { deps = checkRuntimeDeps() } catch { }
  let displays = ''
  try {
    const ps = "Add-Type -AssemblyName System.Windows.Forms; Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class DpiD { [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); }'; [void][DpiD]::SetProcessDPIAware(); [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { $_.DeviceName + ' ' + $_.Bounds.Width + 'x' + $_.Bounds.Height + ' primary=' + $_.Primary }; 'dpi=' + (Get-ItemProperty 'HKCU:\\\\Control Panel\\\\Desktop\\\\WindowMetrics' -ErrorAction SilentlyContinue).AppliedDPI"
    displays = execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, stdio: 'pipe', timeout: 8000 }).toString('utf8').trim()
  } catch (error) { displays = '读取失败：' + String(error?.message || error).slice(0, 120) }
  const overlay = overlayStatus()
  const voiceKws = voiceKwsState()
  const logPath = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'screen-act', 'overlay', 'overlay.log')
  let logText = ''
  try { if (existsSync(logPath)) logText = readFileSync(logPath, 'utf8').slice(-40000) } catch { }
  let sessionList = null
  try {
    const list = await getVisibleSessions()
    sessionList = { ok: list.ok === true, count: (list.items || []).length, ownerFound: ownerSession ? (list.items || []).some((s) => s.sessionId === ownerSession) : null, error: list.error || '' }
  } catch (error) { sessionList = { ok: false, error: String(error?.message || error).slice(0, 200) } }
  let host = null
  try {
    const sc0 = screenHostCtx?.get?.('sessionController')
    const ce0 = screenHostCtx?.get?.('configEditor')
    host = { sessionController: !!(sc0 && typeof sc0.state === 'function'), configEditor: !!ce0, toolsRegistry: !!screenHostCtx?.tools, ownerAgentCaptured: !!ownerAgent }
  } catch { }
  const cuaEvidence = lastCuaCheck || readCuaEvidence()
  const runtime = (() => { try { const m = process.memoryUsage(); return { uptimeSec: Math.round(process.uptime()), rssMb: Math.round(m.rss / 1048576), heapUsedMb: Math.round(m.heapUsed / 1048576) } } catch { return null } })()
  const unified = (() => { try { return { ...unifiedDiagnostics(), recentActions: (Array.isArray(globalThis.__screenActUnifiedRecent) ? globalThis.__screenActUnifiedRecent : []).slice(-30) } } catch (error) { return { ok: false, error: String(error?.message || error).slice(0, 200), recentActions: [] } } })()
  const paths = { overlayLog: logPath, evidence: cuaEvidencePath() }
  const info = {
    schema: 3,
    unified,
    phases: { last: lastTaskPhaseInfo, history: taskPhaseHistory.slice(-30) },
    turnTraces: [...turnTraces.entries()].map(([sessionId, items]) => ({ sessionId, items: items.slice(-20) })),
    generatedAt: new Date().toISOString(),
    pluginVersion: PLUGIN_VERSION,
    authorEmail: '451499867@qq.com',
    os: { platform: process.platform, arch: process.arch, release: release(), node: process.version },
    displays,
    overlay: { ...overlay, deps },
    voiceKws,
    host,
    owner: { sessionId: ownerSession || '', title: ownerTitle || '', validity: ownerValidity, agentCaptured: !!ownerAgent },
    sessions: sessionList,
    config: (() => { try { return readUiConfig() } catch { return null } })(),
    cua: { evidence: cuaEvidence, pendingNotices: cuaAuthNotices ? cuaAuthNotices.size : 0 },
    hotkeys: hotkeyReports,
    runtime,
    paths,
    env: { DSH_HOME: process.env.DSH_HOME || '', DSH_PROFILE: process.env.DSH_PROFILE || '', DSH_SESSION_ID: process.env.DSH_SESSION_ID || '', DSH_WEB_URL: process.env.DSH_WEB_URL || '', DSH_INSTALL_DIR: process.env.DSH_INSTALL_DIR || '' },
    selfCheck: { summary: selfCheck?.summary || '', checks: selfCheck?.checks || [], text: selfCheck?.text || '', visionHelp: selfCheck?.visionHelp || null },
    recentErrors: recentErrors.slice(-25),
    t03: takeoverTrace.status(),
  }
  const lines = [
    'screen-act 诊断包',
    '格式: v3 · 文件: README.txt / diagnostics.json / overlay.log（有日志时）',
    '生成时间: ' + info.generatedAt,
    '插件版本: ' + PLUGIN_VERSION,
    '作者邮箱: 451499867@qq.com',
    '系统: ' + process.platform + ' ' + process.arch + ' / ' + release() + ' / Node ' + process.version,
    '显示器: ' + displays,
    'overlay: ' + (overlay.running ? '运行中 pid ' + overlay.pid : '未运行') + (overlay.lastError ? ' / 上次失败: ' + overlay.lastError : ''),
    '运行时依赖: ' + (deps ? deps.items.map((x) => x.name + ' ' + x.detail).join(' ; ') : '读取失败'),
    '接入会话: ' + (ownerSession ? shortSessionId(ownerSession) + (ownerTitle ? ' 「' + ownerTitle + '」' : '') : '尚未接入') + ' · ownerAgent=' + (ownerAgent ? 'known' : 'null'),
    '会话列表: ' + (sessionList ? ('count=' + sessionList.count + ' ownerFound=' + sessionList.ownerFound + (sessionList.error ? ' error=' + sessionList.error : '')) : '读取失败'),
    'CUA 证据: ' + (cuaEvidence ? ((cuaEvidence.hasCua ? 'cua_run_code 可用' : 'cua_run_code 不可用') + ' · ' + new Date(Number(cuaEvidence.at) || 0).toISOString() + ' · session=' + shortSessionId(cuaEvidence.sessionId || '')) : '无'),
    'Host: ' + (host ? ('sessionController=' + host.sessionController + ' configEditor=' + host.configEditor + ' toolsRegistry=' + host.toolsRegistry) : '读取失败'),
    'config: ' + (() => { try { return JSON.stringify(readUiConfig()) } catch { return '读取失败' } })(),
    'unified 模式: ' + (unified.ok ? 'preset + 动作层齐备 · ' + unified.root : '不可用 ' + (unified.error || '')),
    'unified 最近动作(' + unified.recentActions.length + '): ' + (unified.recentActions.length ? unified.recentActions.slice(-8).map((a) => a.act + (a.ok ? ' ok' : ' ' + (a.error || 'fail')) + (a.engine ? '/' + a.engine : '') + (a.ms != null ? ' ' + a.ms + 'ms' : '')).join(' ; ') : '暂无'),
    '最近阶段: ' + (lastTaskPhaseInfo ? (lastTaskPhaseInfo.phase + ' · ' + lastTaskPhaseInfo.act + ' · ' + lastTaskPhaseInfo.at) : '暂无'),
    '足迹会话: ' + (turnTraces.size ? [...turnTraces.entries()].map(([k, v]) => shortSessionId(k) + '=' + v.length).join(' ; ') : '暂无'),
    '语音组件: ' + (voiceKws.installed ? ('已安装 v' + (voiceKws.version || '?') + ' · ' + voiceKws.dir + (voiceKws.bundled ? '（内置）' : '')) : (voiceKws.downloading ? ('下载中 ' + voiceKws.percent + '%') : ('未安装' + (voiceKws.lastError ? ' / 上次失败: ' + voiceKws.lastError : '')))),
    '',
    '自检: ' + (selfCheck?.summary || ''),
    ...((selfCheck?.checks || []).map((c) => ' - [' + c.status + '] ' + c.title + ': ' + c.detail)),
    '',
    '最近错误:',
    ...(recentErrors.length ? recentErrors.slice(-25).map((e) => ' ' + e.at + ' [' + (e.category || 'unknown') + '] ' + e.where + ': ' + e.message + (e.hint ? ' → ' + e.hint : '')) : [' (无)']),
    '',
    '隐私: 本包不包含截图，也不包含 OCR 识别到的屏幕文字或输入框写入的值；只包含环境、版本、状态、自检结果、动作元数据与日志。',
  ]
  // 隐私：去掉密钥样式的串（sk-… / apiKey=… / token:…）；不含截图/OCR 文本。
  const redact = (s) => String(s)
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/\b(api[_-]?key|token|password|secret)\s*[:=]\s*[^\s,}]+/gi, '$1=[redacted]')
  const safeLines = lines.map(redact)
  const safeInfoText = redact(JSON.stringify(info, null, 2))
  const files = [{ name: 'README.txt', data: safeLines.join('\n') }, { name: 'diagnostics.json', data: safeInfoText }]
  if (logText) files.push({ name: 'overlay.log', data: redact(logText) })
  if (opts && opts.preview) {
    return { ok: true, preview: files.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.data, 'utf8') })), totalBytes: files.reduce((n, f) => n + Buffer.byteLength(f.data, 'utf8'), 0), privacy: '不含截图、不含 OCR 文字或输入值；含版本、unified 最近动作/阶段、自检与日志，已去除密钥样式串' }
  }
  const zip = zipStore(files)
  const pad = (n) => String(n).padStart(2, '0')
  const t = new Date()
  const stamp = '' + t.getFullYear() + pad(t.getMonth() + 1) + pad(t.getDate()) + '-' + pad(t.getHours()) + pad(t.getMinutes()) + pad(t.getSeconds())
  const dir = join(diagDownloadsDir(), 'screen-act-diagnostics')
  mkdirSync(dir, { recursive: true })
  const out = join(dir, 'screen-act-diag-' + stamp + '.zip')
  writeFileSync(out, zip)
  return { ok: true, path: out, size: zip.length }
}

// ---- 安装后自动自检（每个版本一次）----
function autoCheckMarkerPath() { return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'screen-act', 'auto-check.json') }
function cuaEvidencePath() { return join(process.env.SCREEN_ACT_EVIDENCE_DIR || join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'screen-act'), 'cua-evidence.json') }
function readCuaEvidence() {
  try {
    const j = JSON.parse(readFileSync(cuaEvidencePath(), 'utf8'))
    if (j && typeof j === 'object' && typeof j.hasCua === 'boolean' && Number.isFinite(Number(j.at))) return j
  } catch { }
  return null
}
function writeCuaEvidence(ev) {
  try {
    const p = cuaEvidencePath()
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(ev), 'utf8')
  } catch { }
}
let autoSelfCheckTimer = null
function scheduleAutoSelfCheck() {
  // 单元测试会用假 ctx 反复 apply()；自动自检不是测试要跑的东西。
  // 旧实现留下一个 3 秒后触发的定时器：测试清理后 screenConfig=null → autoStart 回退
  // 成 true → runSelfCheck 里 ensureAutoOverlay() 真的拉起一份 repo 资产 overlay，还会
  // 往它发“自检有 N 项要注意”。这正是 npm test 时桌面多出小人并卡住的原因。
  if (process.env.NODE_TEST_CONTEXT) return
  if (!readUiConfig().autoStart) return
  const marker = autoCheckMarkerPath()
  try { const m = JSON.parse(readFileSync(marker, 'utf8')); if (m && m.version === PLUGIN_VERSION) return } catch { }
  autoSelfCheckTimer = setTimeout(async () => {
    autoSelfCheckTimer = null
    if (!screenHostCtx) return
    try {
      const report = await runSelfCheck(null)
      if (!screenHostCtx) return
      const warned = (report.checks || []).filter((c) => c.status !== 'ok').length
      try { mkdirSync(dirname(marker), { recursive: true }); writeFileSync(marker, JSON.stringify({ version: PLUGIN_VERSION, at: new Date().toISOString(), ok: report.ok, summary: report.summary })) } catch { }
      const actionable = (report.checks || []).filter((c) => c.status === 'fail' || (c.status === 'warn' && !/还不能判断|拿不到当前模型路由/.test(String(c.detail || ''))))
      if (report.ok === false || actionable.length > 0) { try { sendOverlay('STATUS warn|自检有 ' + actionable.length + ' 项要注意 · 去设置里看下一步') } catch { } }
    } catch (error) { noteError('autoSelfCheck', error) }
  }, 3000)
  if (autoSelfCheckTimer && typeof autoSelfCheckTimer.unref === 'function') autoSelfCheckTimer.unref()
}

function sendJson(res, status, data) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(data))
}

function sameOriginOnly(req) {
  const host = String((req.headers && req.headers.host) || '')
  const origin = req.headers && req.headers.origin
  if (!origin) return true
  try { return Boolean(host) && new URL(origin).host === host } catch { return false }
}

function mountScreenActRoute(ctx, path, handler) {
  const mount = (c) => {
    c.effect(() => c.webServer.register({
      kind: 'exact',
      path,
      handler: async (req, res) => {
        if (!sameOriginOnly(req)) { sendJson(res, 403, { ok: false, error: 'only same-origin allowed' }); return }
        try { await handler(req, res) } catch (error) {
          try { sendJson(res, 500, { ok: false, error: String(error?.message || error) }) } catch { }
        }
      },
    }))
  }
  if (typeof ctx.inject === 'function') ctx.inject(['webServer'], mount)
  else if (ctx.webServer) mount(ctx)
}

async function submitOverlayText(text, exec) {
  try {
    const sessionId = String(ownerSession || exec?.agent?.id || '')
    const sessionController = screenHostCtx?.get?.('sessionController')
    if (!sessionController || typeof sessionController.prompt !== 'function') {
      sendOverlay('TOAST 发送失败：sessionController 不可用')
      return
    }
    if (!sessionId) {
      sendOverlay('TOAST 发送失败：不知道要发给哪个会话')
      return
    }
    const now = Date.now()
    overlayRecentSteers = overlayRecentSteers.filter((t) => now - t < 30000)
    // 护栏：30 秒内已经 steer 过 2 条，就自动降级为 queue（防连发把本轮拖太长）。
    const mode = overlayRecentSteers.length >= 2 ? 'queue' : 'steer'
    const value = await sessionController.prompt({
      requestId: randomUUID(),
      sessionId,
      mode,
      content: [{ type: 'text', text }],
      clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }, new AbortController().signal)
    if (!value || value.accepted !== true) throw new Error('会话没有接受这条消息')
    if (mode === 'steer') overlayRecentSteers.push(now)
    sendOverlay(mode === 'steer' ? 'TOAST 已发送 · 我下一步就会看到' : 'TOAST 已排队 · 这轮插话已够两条，轮到我时读')
  } catch (error) {
    const msg = String(error?.message ?? error).replace(/\s+/g, ' ').slice(0, 60)
    try { sendOverlay('TOAST 发送失败：' + msg) } catch { /* overlay 可能不在了 */ }
  }
}

// ---------------------------------------------------------------------------
// 语音（v0.23）：Ctrl+Alt+V 开始一次语音输入；静音自动停 → DSH speechToText
// → 作为 owner 会话的一条用户消息（和打字走同一条 sessionController.prompt）。
// 语音发起的这一轮，结束时把最后一段 assistant 正文交给 textToSpeech 朗读。
// 不使用浏览器麦克风，也不常驻占麦。
// ---------------------------------------------------------------------------
let voiceCaptureBusy = false
let voiceListenAbort = null
let voiceCaptureStopCtl = null
let voiceListenGen = 0
let voiceCancelRequested = false
let voiceUiNoticeToken = 0
let voiceSpeakChild = null
let voiceSpeakAbort = null
let voiceSpeakEndedAt = 0
let voiceInitiatedTurn = false
let voiceReplyText = ''
let voiceLastText = ''
let voiceLastTiming = null
let lastAsrProvider = ''
let voiceWakeAt = 0
let voiceLevel = 0
let voiceWakeProc = null
let voiceWakeReady = false
let voiceWakeProcessing = false
let voiceWakeLastStart = 0
let lastVoiceUiState = 'idle'
// v0.33：overlay 每 200ms 报一次系统级“距离上次用户输入多久”。cua_run_code 前用它让路。
let lastUserInputIdleMs = null
let lastUserInputIdleAt = 0
let lastUserTakeoverNoticeAt = 0
// T03：显式全停的「本轮闩锁」（纯状态机在 lib/interrupt-gate.mjs，可单测）；用户接管不再闩锁整轮
const interruptGate = createInterruptGate()
let cuaExecInFlight = 0   // 正在执行的 cua_run_code 数量（tools/execute 前后包住）
// T03 v2：每次执行中的 cua_run_code 的 AbortController（替换 exec.signal，只中止当次调用）
const activeCuaCalls = new Set()
// own-loop: screen_action 的「用户动键鼠 → 让路」状态。只服务 screen-act unified 的新体系。
const activeScreenActions = new Map()   // AbortController -> sessionId
const SCREEN_ACTION_INPUT_QUIET_MS = 650
const SCREEN_ACTION_INPUT_WAIT_MS = 5000
// 用户发来新指示时更新；用来让正在等待/进行的旧 screen_action 及时知道「别按旧指示做了」。
let screenActionInstructionEpoch = 0
// T03 v3：只有真正要发送“系统鼠标/键盘输入”的 CUA 操作才武装接管检测。
// cua/operation-submit（useSystemInput 或 typeText/paste/scroll）+ cua/operation-prepare（input 就绪）
// 配对成功后才算 system input active；只读屏/查树/后台窗口输入不算。
let cuaSystemInputActive = 0
let cuaSystemInputActiveAt = 0
const cuaInputSubmits = []
// v0.34：overlay 回传的热键注册结果（label/key -> { status, spec, code, at }），设置页与自检用。
let hotkeyReports = {}

function sendVoiceUi(state, autoIdleMs = 0) {
  lastVoiceUiState = String(state || 'idle')
  try { sendOverlay('VOICE ' + lastVoiceUiState) } catch { }
  scheduleDrawerPush(0)
  if (autoIdleMs > 0) {
    const token = ++voiceUiNoticeToken
    const shown = lastVoiceUiState
    setTimeout(() => {
      if (token === voiceUiNoticeToken && lastVoiceUiState === shown) sendVoiceUi('idle')
    }, autoIdleMs)
  } else {
    voiceUiNoticeToken++
  }
}

function voiceNoticeText(message) {
  const m = String(message || '')
  if (/没听到|no-speech/i.test(m)) return '没听到说话'
  if (/说话时间太长|speech too long/i.test(m)) return '说话太长'
  if (/没有听清/.test(m)) return '没听清'
  if (/Insufficient Balance|HTTP 402/i.test(m)) return '云端识别余额不足'
  if (/capture exited|麦克风|device/i.test(m)) return '麦克风断开'
  if (/语音识别服务|识别器|transcrib/i.test(m)) return '识别不可用'
  if (/没有接入会话/.test(m)) return '未接入会话'
  if (/没有运行/.test(m)) return '圆团未运行'
  if (/语音已关闭/.test(m)) return '语音未开启'
  return '语音失败'
}

function stopVoiceSpeech() {
  const wasActive = Boolean(voiceSpeakAbort || voiceSpeakChild)
  if (voiceSpeakAbort) { try { voiceSpeakAbort.abort() } catch { } voiceSpeakAbort = null }
  if (voiceSpeakChild) { try { voiceSpeakChild.kill() } catch { } voiceSpeakChild = null }
  if (wasActive) sendVoiceUi('idle')
}

function wavFromPcm(pcm, rate) {
  const out = Buffer.alloc(44 + pcm.length)
  out.write('RIFF', 0, 4, 'ascii'); out.writeUInt32LE(36 + pcm.length, 4); out.write('WAVE', 8, 4, 'ascii')
  out.write('fmt ', 12, 4, 'ascii'); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34)
  out.write('data', 36, 4, 'ascii'); out.writeUInt32LE(pcm.length, 40)
  pcm.copy(out, 44)
  return out
}

function resamplePcm16(pcm, fromRate, toRate = 16000) {
  if (fromRate === toRate || pcm.length < 2) return pcm
  const inCount = Math.floor(pcm.length / 2)
  const outCount = Math.max(1, Math.round(inCount * toRate / fromRate))
  const out = Buffer.alloc(outCount * 2)
  const ratio = fromRate / toRate
  for (let i = 0; i < outCount; i++) {
    const pos = i * ratio
    const a = Math.min(inCount - 1, Math.floor(pos))
    const b = Math.min(inCount - 1, a + 1)
    const frac = pos - a
    const sa = pcm.readInt16LE(a * 2)
    const sb = pcm.readInt16LE(b * 2)
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(sa + (sb - sa) * frac))), i * 2)
  }
  return out
}

async function speakVoiceNow(text, opts = {}) {
  const raw = String(text ?? '').trim()
  if (!raw) return { ok: false, error: '没有可朗读的正文' }
  const wantFollowup = opts && opts.followup === true
  // 用户正在说话（按键听写）时，绝不能让上一轮的自动朗读盖住麦克风。
  if (!canSpeakNow(lastVoiceUiState, voiceCaptureBusy)) return { ok: false, error: '正在听写，先不朗读' }
  const tts = screenHostCtx?.get?.('textToSpeech')
  if (!tts) return { ok: false, error: '语音朗读服务未启用（请在 DSH 插件里启用「语音朗读」）' }
  const spoken = voiceSpeakableText(raw)
  stopVoiceSpeech()
  // 不再 stopVoiceWake()：没戴耳机外放时，念完就重建 KWS 要花约 1s（模型加载 + capture ready）。
  // 朗读期间 KWS 一直开着；命中的 onWakeRecognized 会因 voiceSpeakChild 直接忽略（echo guard）。
  const ac = new AbortController()
  voiceSpeakAbort = ac
  try {
    const spec = tts.resolve({ text: spoken.slice(0, 4000) })
    const chunks = []
    for await (const chunk of tts.synthesize(spec, ac.signal)) chunks.push(Buffer.from(chunk))
    if (ac.signal.aborted) return { ok: false, error: '已取消' }
    let rate = 24000
    try { rate = spec.provider.info.audio.sampleRate || rate } catch { }
    const path = join(tmpdir(), `screen-act-tts-${process.pid}-${Date.now()}.wav`)
    await writeFile(path, wavFromPcm(Buffer.concat(chunks), rate))
    if (ac.signal.aborted) { await unlink(path).catch(() => { }); return { ok: false, error: '已取消' } }
    const child = playWav(path)
    voiceSpeakChild = child
    sendVoiceUi('speaking')
    child.on('exit', () => {
      const current = voiceSpeakChild === child
      if (current) voiceSpeakChild = null
      if (current) voiceSpeakEndedAt = Date.now()
      if (voiceSpeakAbort === ac) voiceSpeakAbort = null
      unlink(path).catch(() => { })
      if (current) sendVoiceUi('idle')
      syncVoiceWake()
      if (current && wantFollowup) scheduleVoiceFollowup()
    })
    return { ok: true, chars: spoken.length }
  } catch (error) {
    if (voiceSpeakAbort === ac) voiceSpeakAbort = null
    syncVoiceWake()
    return { ok: false, error: String(error?.message ?? error).slice(0, 160) }
  }
}

let voiceFollowupTimer = null
function clearVoiceFollowup() {
  if (voiceFollowupTimer) { clearTimeout(voiceFollowupTimer); voiceFollowupTimer = null }
}
function scheduleVoiceFollowup() {
  const cfg = readUiConfig()
  if (!cfg.voiceEnabled || !cfg.voiceContinuous || cfg.voiceMode === 'realtime') return
  if (voiceCaptureBusy || !canStartCapture(lastVoiceUiState)) return
  clearVoiceFollowup()
  voiceFollowupTimer = setTimeout(() => {
    voiceFollowupTimer = null
    const c = readUiConfig()
    if (!c.voiceEnabled || !c.voiceContinuous || c.voiceMode === 'realtime') return
    if (voiceCaptureBusy || !canStartCapture(lastVoiceUiState)) return
    if (voiceSpeakChild || voiceSpeakAbort) return
    void startVoiceListen(false, false, '', { followup: true })
  }, 300)
  try { voiceFollowupTimer.unref?.() } catch { }
}

async function transcribeWavBuffer(wav, providerId = '', language = '', signal = null) {
  const stt = screenHostCtx?.get?.('speechToText')
  if (!stt) throw new Error('语音识别服务未启用（请在 DSH 插件里启用「语音输入」）')
  const snap = stt.snapshot()
  const ready = (snap.providers || []).filter((p) => speechPhaseReady(p))
  if (!ready.length) throw new Error('没有就绪的语音识别器：请到 设置 → 插件 → 语音输入 准备模型')
  const forced = providerId ? ready.find((p) => p.id === providerId) : null
  if (providerId && !forced) throw new Error('语音识别器未就绪：' + providerId)
  // 必须跟随 DSH 语音输入里用户选的识别器（selection.providerId）；不能自己优先走云端。
  // 用户选了本地 SenseVoice 时，不能因为 deepseek-asr 也在 ready 列表里就偷偷换成云端（会花额度/402）。
  let pick = forced
  if (!pick) {
    const selectedId = String(snap.selection?.providerId || '')
    if (selectedId) {
      pick = ready.find((p) => p.id === selectedId)
      if (!pick) throw new Error('你选择的语音识别器未就绪：' + selectedId + '（请到 设置 → 插件 → 语音输入 准备模型）')
    } else {
      pick = ready[0]
    }
  }
  lastAsrProvider = pick.id
  const request = { audio: new Uint8Array(wav), providerId: pick.id }
  if (language) request.language = language
  const spec = stt.resolve(request)
  const result = await stt.transcribe(spec, signal || new AbortController().signal)
  return String(result?.text ?? '').trim()
}

async function sendVoiceTranscript(text, interrupt = false) {
  const sessionController = screenHostCtx?.get?.('sessionController')
  if (!sessionController || !ownerSession) throw new Error('还没有接入会话')
  voiceReplyText = ''
  voiceInitiatedTurn = true
  try {
    if (interrupt) {
      for (let i = 0; i < 25; i++) {
        let st = null
        try { st = await sessionController.state({ sessionId: ownerSession }, new AbortController().signal) } catch { }
        if (st?.running !== true) break
        await new Promise((resolve) => setTimeout(resolve, 80))
      }
    }
    const value = await sessionController.prompt({
      requestId: randomUUID(),
      sessionId: ownerSession,
      mode: 'queue',
      content: [{ type: 'text', text }],
      clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }, new AbortController().signal)
    if (!value || value.accepted !== true) throw new Error('会话没有接受这条语音消息')
  } catch (error) {
    voiceInitiatedTurn = false
    throw error
  }
  scheduleChatPush(30)
}

async function startVoiceListen(dryRun = false, interrupt = false, forceProvider = '', options = {}) {
  if (voiceCaptureBusy || !canStartCapture(lastVoiceUiState)) return { ok: false, text: '正在听，说完会自动停' }
  if (!readUiConfig().voiceEnabled) return { ok: false, text: '语音已关闭，可在 设置 → 小伙伴设置 打开' }
  if (!ownerSession) return { ok: false, text: '还没有接入会话：先调用一次 screen_look 或 screen_hud' }
  if (!overlayStatus().running) return { ok: false, text: '桌面圆团没有运行' }
  const voiceFollowup = options && options.followup === true
  if (!dryRun && (questionGate || approvalGate)) {
    try { sendOverlay('SAY -|think|' + (questionGate ? '要你选一下，在悬浮窗里点吧～' : '要你同意一下，在悬浮窗里点吧～')) } catch { }
    return { ok: false, text: '现在有提问/审批等你点，先在悬浮窗里选好再继续语音吧' }
  }
  voiceCaptureBusy = true
  const voiceGen = ++voiceListenGen
  const voiceAbort = new AbortController()
  voiceListenAbort = voiceAbort
  const captureStopCtl = new AbortController()
  voiceCaptureStopCtl = captureStopCtl
  voiceCancelRequested = false
  stopVoiceSpeech() // 按 Ctrl+Alt+V 打断正在朗读的回复，马上让麦克风听你
  stopVoiceWake()
  let wavPath = ''
  let voiceNotice = ''
  const timing = { startedAt: Date.now() }
  const tStart = timing.startedAt
  if (voiceWakeAt) { timing.wakeToStartMs = tStart - voiceWakeAt; voiceWakeAt = 0 }
  try {
    if (!dryRun) { try { sendOverlay('DRAWER 1') } catch { } }
    if (!voiceKwsLocalDir()) throw new Error('语音组件未找到（组件随安装包附带）：请重新安装或更新 screen-act')
    sendVoiceUi('listening')
    sendOverlay('VOICELEVEL 0')
    const tRecStart = Date.now()
    const { recordWithSilero } = await loadVoiceKwsModules()
    const rec = await recordWithSilero({
      maxSeconds: 30, noSpeechMs: voiceFollowup ? 20000 : 5000,
      minSilenceMs: readUiConfig().voiceEndSilenceMs, confirmMs: 800,
      onChild: (c) => { voiceListenChild = c },
      onLevel: (v) => { voiceLevel = v; sendOverlay('VOICELEVEL ' + Math.round(v * 100)) },
      onStatus: (st) => {
        if (!st) return
        if (st.confirming === true) sendVoiceUi('confirming')
        else if (st.confirming === false) sendVoiceUi('listening')
      },
      stopSignal: captureStopCtl.signal,
    })
    timing.recordMs = Date.now() - tStart
    timing.recordWallMs = Date.now() - tRecStart
    timing.captureMs = rec.elapsedMs
    timing.recordSetupMs = Math.max(0, timing.recordWallMs - rec.elapsedMs)
    timing.captureInfo = 'silero-vad'
    if (!rec.ok) {
      if (rec.error === 'no-speech') throw new Error('没听到说话（音量太小或没开麦）')
      if (rec.error === 'speech too long') throw new Error('说话时间太长，说完稍停一下')
      throw new Error(rec.error || '录音失败')
    }
    if (voiceCancelRequested) throw new Error('已停止听写')
    const pcm = Buffer.alloc(rec.samples.length * 2)
    for (let i = 0; i < rec.samples.length; i++) {
      const s = Math.max(-1, Math.min(1, rec.samples[i]))
      pcm.writeInt16LE(Math.round(s < 0 ? s * 0x8000 : s * 0x7FFF), i * 2)
    }
    wavPath = join(tmpdir(), `screen-act-vad-${process.pid}-${Date.now()}.wav`)
    const wav = wavFromPcm(pcm, 16000)
    await writeFile(wavPath, wav)
    sendVoiceUi('thinking')
    sendOverlay('VOICELEVEL 0')
    const tAsr = Date.now()
    const text = await transcribeWavBuffer(wav, forceProvider, forceProvider === 'sensevoice-local' ? 'zh' : '', voiceAbort.signal)
    timing.asrMs = Date.now() - tAsr
    timing.asr = lastAsrProvider
    if (voiceCancelRequested) throw new Error('已停止听写')
    if (!text) throw new Error('没有听清，再说一次？')
    voiceLastText = text
    if (dryRun) {
      timing.totalMs = Date.now() - tStart
      timing.ok = true
      voiceLastTiming = timing
      return { ok: true, text: '听写自检：' + text }
    }
    const tSend = Date.now()
    await sendVoiceTranscript(text, interrupt)
    timing.sendMs = Date.now() - tSend
    timing.totalMs = Date.now() - tStart
    timing.ok = true
    voiceLastTiming = timing
    sendVoiceUi('idle')
    return { ok: true, text: '已发送：' + text }
  } catch (error) {
    const msg = String(error?.message ?? error).replace(/\s+/g, ' ').slice(0, 80)
    timing.ok = false
    timing.error = msg
    voiceLastTiming = timing
    if (voiceCancelRequested) {
      // 用户点「停止听写」/再点话筒取消：capture 子进程被杀会返回 capture exited，不是错误。
      timing.error = 'cancelled'
      sendVoiceUi('idle')
      return { ok: false, text: '已停止听写' }
    }
    if (voiceFollowup && /没听到说话/.test(msg)) {
      // 连续对话的 20 秒窗口没人说话：安静回 idle，不弹「没听到说话」。
      return { ok: false, text: '连续对话窗口结束' }
    }
    voiceNotice = msg
    sendVoiceUi(voiceNoticeText(msg), 2400)
    return { ok: false, text: '语音失败：' + msg }
  } finally {
    if (voiceGen === voiceListenGen) {
      voiceListenChild = null
      voiceCaptureStopCtl = null
      voiceCancelRequested = false
      voiceListenAbort = null
      if (wavPath) unlink(wavPath).catch(() => { })
      sendOverlay('VOICELEVEL 0')
      voiceCaptureBusy = false
      if (!voiceNotice) sendVoiceUi('idle')
      syncVoiceWake()
    }
  }
}

let voiceWakeLoopActive = false
let voiceWakeGeneration = 0
let voiceWakeRecChild = null
let voiceWakeLastHeard = ''
let voiceWakeLastError = ''
let voiceWakeLastRec = ''
let voiceKws = null
let voiceKwsKeyword = ''
let voiceKwsReady = false
let voiceKwsAec = false
let voiceKwsErrorAt = 0
let voiceWakeLastHit = 0
let voiceListenChild = null
let lastKwsSignal = ''
let drawerOpenState = false
let backgroundTasks = new Map()
let backgroundSeq = 0

function stopVoiceWake() {
  voiceWakeGeneration++
  if (voiceKws) { try { voiceKws.stop() } catch { } voiceKws = null }
  voiceKwsKeyword = ''
  voiceKwsReady = false
  voiceKwsAec = false
  voiceWakeLoopActive = false
  voiceWakeReady = false
  pushKwsState()
  if (voiceWakeRecChild) { try { voiceWakeRecChild.kill() } catch { } voiceWakeRecChild = null }
  const p = voiceWakeProc
  voiceWakeProc = null
  if (p) { try { p.kill() } catch { } }
}

function syncVoiceWake() {
  const cfg = readUiConfig()
  const want = cfg.voiceMode === 'realtime' && cfg.voiceEnabled && !voiceCaptureBusy && !voiceWakeProcessing
  if (!want) {
    if (voiceKws || voiceWakeLoopActive) stopVoiceWake()
    else voiceWakeReady = false
    return
  }
  if (voiceKws) {
    const kw = String(cfg.voiceInterruptKeyword || '小伙伴').trim() || '小伙伴'
    if (voiceKwsKeyword === kw) return
    stopVoiceWake()
    voiceWakeLastError = ''
  }
  if (Date.now() - voiceKwsErrorAt < 4000) return
  if (voiceKwsStarting) return
  voiceKwsStarting = true
  void startRealtimeKws(cfg).finally(() => { voiceKwsStarting = false })
}

async function startRealtimeKws(cfg) {
  const keyword = String(cfg.voiceInterruptKeyword || '小伙伴').trim() || '小伙伴'
  let engine = null
  try {
    if (!voiceKwsLocalDir()) throw new Error('语音组件未找到（组件随安装包附带）：请重新安装或更新 screen-act')
    const { startKeywordEngine } = await loadVoiceKwsModules()
    engine = startKeywordEngine({
      keyword,
      keywordsThreshold: wakeThresholdOf(cfg.voiceWakeSensitivity),
      onHit: () => {
        const now = Date.now()
        if (now - voiceWakeLastHit < 1200) return
        voiceWakeLastHit = now
        voiceWakeAt = now
        voiceWakeLastHeard = keyword
        void onWakeRecognized(keyword)
      },
      onStatus: (st) => {
        if (voiceKws !== engine) return
        if (st && st.ready) {
          voiceKwsReady = true
          voiceWakeLoopActive = true
          voiceWakeReady = true
          voiceKwsAec = st.aec === true
          voiceWakeLastError = ''
          pushKwsState()
        } else if (st && st.error) {
          voiceKwsReady = false
          voiceWakeReady = false
          voiceWakeLoopActive = false
          voiceWakeLastError = st.error
          voiceKwsErrorAt = Date.now()
          pushKwsState()
          if (voiceKws === engine) {
            voiceKws = null
            voiceKwsKeyword = ''
            try { engine.stop() } catch { }
          }
        }
      },
    })
    voiceKws = engine
    if (!engine.running) {
      voiceKws = null
      voiceKwsKeyword = ''
      voiceKwsReady = false
      voiceWakeLoopActive = false
      voiceWakeReady = false
      voiceKwsErrorAt = Date.now()
      if (!voiceWakeLastError) voiceWakeLastError = '本地唤醒引擎启动失败'
      return
    }
    voiceWakeLoopActive = true
    voiceWakeReady = false
    voiceKwsKeyword = keyword
    pushKwsState()
  } catch (error) {
    voiceKwsErrorAt = Date.now()
    voiceWakeLastError = String(error?.message ?? error).slice(0, 160)
  }
}

function pushKwsState() {
  const ready = Boolean(voiceKws) && voiceKwsReady
  const key = ready ? '1|' + voiceKwsKeyword : '0'
  if (key === lastKwsSignal) return
  lastKwsSignal = key
  sendOverlay(ready ? 'KWS 1 ' + voiceKwsKeyword : 'KWS 0')
}

// 免手唤醒循环：只在本机 SenseVoice 就绪时运行；用音量 VAD 切句，
// 没有声音就不调识别器；有声音才转写，找唤醒/插话关键词。
async function startVoiceWakeLoop() {
  const gen = ++voiceWakeGeneration
  voiceWakeLoopActive = true
  voiceWakeReady = true
  try {
    while (gen === voiceWakeGeneration) {
      const cfg = readUiConfig()
      if (!cfg.voiceWake || !cfg.voiceEnabled || voiceCaptureBusy || voiceSpeakChild || voiceSpeakAbort || voiceWakeProcessing) break
      let rec
      try {
        rec = await recordVoice({
          maxSeconds: 15, threshold: 250,
          onChild: (c) => { if (gen === voiceWakeGeneration) voiceWakeRecChild = c },
        })
      } finally { voiceWakeRecChild = null }
      const wavPath = rec.wavPath || ''
      voiceWakeLastRec = String(rec.text || rec.error || '')
      if (gen !== voiceWakeGeneration) { if (wavPath) unlink(wavPath).catch(() => { }); break }
      if (!rec.ok) { if (wavPath) unlink(wavPath).catch(() => { }); await new Promise((r) => setTimeout(r, 500)); continue }
      if (!/\bspeech=1\b/.test(rec.text || '')) { unlink(wavPath).catch(() => { }); continue }
      let text = ''
      try {
        const wav = await readFile(wavPath)
        // 本地 SenseVoice 优先（不产生云端调用；支持中文语言提示），没就绪才退回 DeepSeek ASR。
        const snap = screenHostCtx?.get?.('speechToText')?.snapshot?.()
        const ready = (snap?.providers || []).filter((p) => speechPhaseReady(p))
        const pick = ready.find((p) => p.id === 'sensevoice-local') ? 'sensevoice-local'
          : ready.find((p) => p.id === 'deepseek-asr') ? 'deepseek-asr' : ''
        if (!pick) throw new Error('没有就绪的语音识别器')
        text = await transcribeWavBuffer(wav, pick, pick === 'sensevoice-local' ? 'zh' : '')
        voiceWakeLastHeard = text
      } catch (error) { text = ''; voiceWakeLastError = String(error?.message ?? error).slice(0, 160) }
      unlink(wavPath).catch(() => { })
      if (!text || gen !== voiceWakeGeneration) continue
      const kw = cfg.voiceInterruptKeyword || '小伙伴'
      if (text.includes('退下')) { await onWakeRecognized('退下吧'); break }
      if (text.includes(kw)) { await onWakeRecognized(text); break }
    }
  } finally {
    voiceWakeLoopActive = false
    voiceWakeReady = false
    setTimeout(() => { try { syncVoiceWake() } catch { } }, 200)
  }
}

async function onWakeRecognized(text) {
  const cfg = readUiConfig()
  if (cfg.voiceMode !== 'realtime' || !cfg.voiceEnabled || voiceWakeProcessing || voiceCaptureBusy) return
  const speakingNow = Boolean(voiceSpeakChild || voiceSpeakAbort)
  // 播报期间默认不唤醒（防自听）；只有本地抓音报告 AEC 就绪时才允许「喊唤醒词打断朗读」。
  if (speakingNow && !voiceKwsAec) return
  if (!speakingNow && Date.now() - voiceSpeakEndedAt < 450) return // 外放尾音保护
  const kw = cfg.voiceInterruptKeyword || '小伙伴'
  const heard = String(text || '')
  if (!heard) return
  if (heard.includes('退下')) {
    voiceWakeProcessing = true
    try {
      stopVoiceWake(); stopVoiceSpeech(); voiceInitiatedTurn = false; voiceReplyText = ''
      await stopFromOverlay(null)
    } finally { voiceWakeProcessing = false; syncVoiceWake() }
    return
  }
  if (!heard.includes(kw)) return
  if (speakingNow) stopVoiceSpeech()
  voiceWakeProcessing = true
  try {
    const sc = screenHostCtx?.get?.('sessionController')
    // 立刻停 KWS（释放麦克风），不要先 await RPC —— 唤醒后每多等一会儿，用户开头几个字就少录一会儿。
    stopVoiceWake()
    let running = /^1\|/.test(autoStateLastKey || '')
    if (sc && typeof sc.state === 'function' && ownerSession) {
      try {
        const st = await Promise.race([
          Promise.resolve(sc.state({ sessionId: ownerSession }, new AbortController().signal)).then((x) => x?.running === true, () => false),
          new Promise((r) => setTimeout(() => r(null), 120)),
        ])
        if (st !== null) running = st === true
      } catch { }
    }
    if (running) {
      stopVoiceSpeech()
      voiceInitiatedTurn = false
      voiceReplyText = ''
      try { void Promise.resolve(sc?.cancel?.({ sessionId: ownerSession })).catch(() => { }) } catch { }
    }
    sendOverlay('DRAWER 1')
    if (running) sendOverlay('TOAST 已打断 · 请说新任务')
    await startVoiceListen(false, running)
  } finally {
    voiceWakeProcessing = false
    syncVoiceWake()
  }
}

function handleOverlayEvent(line, exec) {
  try {
    if (line.startsWith('REAL_INPUT ')) {
      const p = line.trim().split(/\s+/)
      if (p.length >= 3) takeoverTrace.noteRealInput(p[1], p[2])
    } else if (line.startsWith('INPUT_IDLE ')) {
      const v = Number(line.slice(11).trim())
      if (Number.isFinite(v) && v >= 0) {
        lastUserInputIdleMs = v; lastUserInputIdleAt = Date.now()
        // T03 v3：只有「真正的系统鼠标/键盘输入正在用」时才接管 —— 由 cua/operation-submit 的
        // useSystemInput / typeText|paste|scroll 与 cua/operation-prepare 的 input 武装。
        // 只读屏/查树/后台窗口输入时，用户动鼠标不算接管。
        // 处置是中止当前这一当次 cua_run_code（exec.signal 的 AbortController），不 cancel 整轮、不置整轮闩锁。
        const tsNow = takeoverTrace.status()
        const lastInputWallMs = tsNow.lastInputAt ? Date.parse(tsNow.lastInputAt) : 0
        const inputAfterArmed = lastInputWallMs > cuaSystemInputActiveAt
        // P15：等用户点审批/授权/提问时，移动鼠标是正常操作，不是“接管”。
        // 刚答完的 1.5 秒内同理（否则点完「允许」的余动会把刚恢复的执行又中止）。
        const waitingForDecision = !!(questionGate || approvalGate || cuaAuthNotices.size > 0)
        const justDecided = Date.now() - lastUserDecisionAt < 1500
        const takeoverHit = v < 600 && cuaExecInFlight > 0 && cuaSystemInputActive > 0 && inputAfterArmed && ownerSession && readUiConfig().takeoverGuard && !waitingForDecision && !justDecided && activeCuaCalls.size > 0
        if (takeoverHit) {
          try { takeoverTrace.latch(ownerSession, 'user-input', 'overlay-input-abortcall') } catch { }
          announceUserTakeover()
          try { takeoverTrace.feedback() } catch { }
          if (abortActiveCuaCalls() > 0) { try { takeoverTrace.abort('cua-abort') } catch { } }
        } else if (v < 600 && cuaExecInFlight > 0) {
          try {
            takeoverTrace.skip({
              cuaExecInFlight,
              hasOwner: !!ownerSession,
              takeoverGuard: !!readUiConfig().takeoverGuard,
              activeTurn: !!interruptGate.activeTurn(ownerSession),
              alreadyLatched: ownerSession ? interruptGate.isLatched(ownerSession) : false,
              cuaSystemInputActive,
              v,
            })
          } catch { }
        }
        // own-loop：screen_action（UIA / orb 视觉）期间用户一动键鼠，就让路——中止当次调用并提示。
        // 旧 cua 的武装条件（cuaExecInFlight/cuaSystemInputActive）不再参与；这里直接看有没有进行中的 screen_action。
        if (v < 600 && activeScreenActions.size > 0 && readUiConfig().takeoverGuard && !waitingForDecision && !justDecided) {
          announceUserTakeover()
          abortActiveScreenActions()
        }
      }
    } else if (line.startsWith('SUBMIT ')) {
      const text = Buffer.from(line.slice(7).trim(), 'base64').toString('utf8').trim()
      if (text) void submitOverlayText(text, exec)
    } else if (line === 'STOP') {
      void stopFromOverlay(exec)
    } else if (line === 'VC_TOGGLE') {
      void startVoiceListen()
    } else if (line === 'VOICE_TOGGLE') {
      // 蓝色话筒：开始录音；再点一下 = 结束收音 → 识别并发送（不取消）。
      if (voiceCaptureBusy) {
        const intent = voiceToggleIntent(lastVoiceUiState)
        if (intent === 'finish' && voiceCaptureStopCtl && !voiceCaptureStopCtl.signal.aborted) {
          try { voiceCaptureStopCtl.abort() } catch { }
        } else if (intent === 'busy') {
          try { sendOverlay('TOAST 正在识别… 要取消请点红色按钮') } catch { }
        }
      }
      else { if (voiceSpeakChild || voiceSpeakAbort) stopVoiceSpeech(); void startVoiceListen() }
    } else if (line === 'VOICE_CANCEL') {
      // 红色按钮：取消这次语音，不发送。听写中或识别中都可用。
      if (voiceCaptureBusy) {
        voiceCancelRequested = true
        try { voiceListenAbort?.abort?.() } catch { }
        try { voiceListenChild?.kill?.() } catch { }
        try { sendVoiceUi('idle') } catch { }
      } else {
        try { sendOverlay('TOAST 现在没有正在听的语音') } catch { }
      }
    } else if (line === 'STOP_SPEECH') {
      stopVoiceSpeech()
      syncVoiceWake()
    } else if (line === 'NEW_CONVERSATION') {
      void createNewOwnerConversation()
    } else if (line.startsWith('SWITCH ')) {
      void switchOwnerSession(line.slice(7).trim())
    } else if (line.startsWith('PERMISSION ')) {
      void setOwnerPermission(line.slice(11).trim())
    } else if (line.startsWith('CHAT_ACTION ')) {
      try { void handleChatAction(JSON.parse(Buffer.from(line.slice(12).trim(), 'base64').toString('utf8'))) } catch { }
    } else if (line === 'READY') {
      drawerOpenState = false
      lastDrawerJson = ''
      lastDrawerBgSent = ''
      sentChatAssets.clear()
      lastKwsSignal = ''
      scheduleDrawerPush(30)
      setTimeout(() => { try { pushKwsState() } catch { } }, 40)
    } else if (line.startsWith('HOTKEY_OK ') || line.startsWith('HOTKEY_FAIL ') || line.startsWith('HOTKEY_BAD ')) {
      const parts = line.trim().split(/\s+/)
      const kind = parts[0]
      const label = parts[1] || ''
      const spec = parts[2] || ''
      const code = Number(parts[3]) || 0
      const key = ({ '对话输入': 'input', '语音': 'voice', '停止': 'stop' })[label] || label
      if (key) hotkeyReports = { ...hotkeyReports, [key]: { status: kind === 'HOTKEY_OK' ? 'ok' : kind === 'HOTKEY_FAIL' ? 'fail' : 'bad', spec, code, at: Date.now() } }
    } else if (line === 'DRAWER_OPEN 1') {
      drawerOpenState = true
      try { if (ownerSession) ensureTranscriptLoaded() } catch { }
      scheduleChatPush(0)
      void syncPermissionFromState()
    } else if (line === 'DRAWER_OPEN 0') {
      drawerOpenState = false
    }
  } catch { /* 忽略异常，overlay 不能因此崩 */ }
}

function currentUserInputIdleMs() {
  if (!lastUserInputIdleAt) return null
  const age = Date.now() - lastUserInputIdleAt
  if (age > 1500) return null
  if (!Number.isFinite(lastUserInputIdleMs)) return null
  return Math.max(0, lastUserInputIdleMs + age)
}

// own-loop yield: 用户还在动键鼠时，screen_action 先等一小会儿；停下来了就继续，还在动就拒绝并提示。
// 没有新鲜的输入遥测（overlay 未运行）时不能确定用户忙不忙，放行（不假装能挡）。
function userInputQuietEnough(quietMs = SCREEN_ACTION_INPUT_QUIET_MS) {
  const idle = currentUserInputIdleMs()
  return idle === null || idle >= quietMs
}

async function waitForUserInputQuiet(maxWaitMs = SCREEN_ACTION_INPUT_WAIT_MS, quietMs = SCREEN_ACTION_INPUT_QUIET_MS, shouldCancel = null) {
  const start = Date.now()
  for (;;) {
    if (typeof shouldCancel === 'function' && shouldCancel()) return false
    if (userInputQuietEnough(quietMs)) return true
    if (Date.now() - start >= maxWaitMs) return false
    await new Promise((resolve) => setTimeout(resolve, 90))
  }
}

// 正在进行的 screen_action（UIA 的 PS 进程 / orb 视觉动作）在用户动键鼠、或发来新指示时中止当次调用。
// reason: 'user-input'（动键鼠 → 让路并闩锁本轮）| 'user-steer'（新指示 → 立刻停下，不闩锁，听新指示）
function abortActiveScreenActions(reason = 'user-input', onlySessionId = '') {
  let n = 0
  for (const [ctl, sid] of [...activeScreenActions]) {
    if (onlySessionId && sid && sid !== onlySessionId) continue
    if (sid && reason === 'user-input') { try { interruptGate.latch(sid, 'user-input') } catch { } }
    try {
      const err = new Error(reason === 'user-steer'
        ? '用户发来新指示了：先停下这一步，按用户的新消息来做。'
        : '用户刚动了鼠标/键盘：screen_action 已让路，等用户停手或发新消息后再继续。')
      err.name = 'AbortError'
      ctl.abort(err)
      n++
    } catch { }
  }
  return n
}

// 抢输入让路的小气泡（0.33）：只有真正把一次 cua_run_code 挡下来时才说，不打扰普通阅读。
function announceUserTakeover() {
  const now = Date.now()
  if (now - lastUserTakeoverNoticeAt < 1800) return
  lastUserTakeoverNoticeAt = now
  try { sendOverlay('SAY shy|wave|你动鼠标啦，我先停这一步～') } catch { }
  // 圆团的 STATUS 气泡优先级高于 SAY，所以这里写完整的一句（旧文案只写「已让路」会盖住它）。
  try { sendOverlay('STATUS hand|你动鼠标啦，我先停这一步～') } catch { }
  try { if (readUiConfig().lookGlow) sendLookCommand('TAKEOVER', 2800) } catch { }
}

// T03 v2：只中止当前正在执行的 cua_run_code（不 cancel 整轮、不置整轮闩锁）。
// 模型收到 AbortError / TOOL_ABORTED，提示它先等用户指示或在重新看屏后再试。
function abortActiveCuaCalls() {
  let n = 0
  for (const ctl of [...activeCuaCalls]) {
    activeCuaCalls.delete(ctl)
    try {
      const err = new Error('用户刚接管了鼠标/键盘：screen-act 已停在这一次 cua_run_code。请先等用户指示，或重新看屏后再试。')
      err.name = 'AbortError'
      ctl.abort(err)
      n++
    } catch { }
  }
  return n
}

// 「停」：先 cancel 当前轮，再把队列里还没读的消息逐条删掉 —— 全停（用户选的语义）。
// 注意：sessionController.cancel 的公开摘要写的是「without dropping its pending inbox」，
// 所以「清队列」要我们接着用 updateQueue({action:{kind:'remove'}}) 逐条做。
async function stopFromOverlay(exec, opts = {}) {
  try {
    stopVoiceSpeech()
    voiceInitiatedTurn = false
    voiceReplyText = ''
    syncVoiceWake()
    const sessionId = String(ownerSession || exec?.agent?.id || '')
    const latchReason = opts && opts.reason === 'handover' ? 'handover' : 'stop'
    // T03：全停先置本轮闩锁，再 cancel；即使取消有延迟，下一轮/队列重试的 cua_run_code 也会被拒。
    if (sessionId) {
      const stopLatch = interruptGate.latch(sessionId, latchReason)
      // 即使此前已有 idle-latch（fresh=false），点全停也要留 trace，不能因已闩锁就丢掉这次停止的记录。
      takeoverTrace.latch(sessionId, latchReason, 'stop-overlay')
    }
    const sc = screenHostCtx?.get?.('sessionController')
    if (!sc || typeof sc.cancel !== 'function') {
      sendOverlay('TOAST 停止失败：sessionController 不可用')
      return
    }
    if (!sessionId) { sendOverlay('TOAST 停止失败：不知道要停哪个会话'); return }
    let cancelErr = ''
    takeoverTrace.cancel()
    try { await sc.cancel({ sessionId }) } catch (e) { cancelErr = String(e?.message ?? e).slice(0, 100) }
    let removed = 0
    try {
      if (typeof sc.updateQueue === 'function' && typeof sc.state === 'function') {
        const st = await sc.state({ sessionId }, new AbortController().signal)
        const items = Array.isArray(st?.queue) ? st.queue : []
        for (const it of items) {
          const itemId = it?.id
          if (!itemId) continue
          try {
            await sc.updateQueue({ sessionId, itemId, action: { kind: 'remove' } })
            removed++
          } catch { /* 某条已被消耗就跳过 */ }
        }
      }
    } catch { /* state 读不到就把 cancel 的结果如实说 */ }
    if (cancelErr) sendOverlay('TOAST 停止失败：' + cancelErr)
    else sendOverlay(`TOAST 已停止${removed > 0 ? ` · 清掉 ${removed} 条排队` : ''}`)
    sendOverlay('SAY -|shy|好，停下来了。')
  } catch (error) {
    try { sendOverlay('TOAST 停止失败：' + String(error?.message ?? error).replace(/\s+/g, ' ').slice(0, 60)) } catch { }
  }
}

function _queueView(st) {
  const arr = Array.isArray(st?.queue) ? st.queue : []
  const running = st?.running === true
  const view = []
  for (const it of arr) {
    if (!it || !it.id) continue
    const placement = String(it.placement || 'queued')
    if (placement === 'context') continue
    const text = _contentText({ content: it.content }) || '（非文本消息）'
    view.push({ id: String(it.id), text: text.slice(0, 500), placement, canSteer: placement === 'queued' && running })
  }
  return view
}

function setDrawerQueue(nextView) {
  const next = Array.isArray(nextView) ? nextView : []
  const key = JSON.stringify(next)
  if (key === drawerQueueKey) return
  drawerQueueKey = key
  drawerQueue = next
  scheduleDrawerPush(0)
}

// 自动状态跟随：只读 sessionController.state（0 token），状态变化才通知 overlay。
async function pollAutoStatus() {
  if (autoStateInFlight) return
  if (!overlayStatus().running) return
  const cfg = readUiConfig()
  applyOverlayConfig()
  const sc = screenHostCtx?.get?.('sessionController')
  const sessionId = ownerSession
  const canRead = !!(sc && typeof sc.state === 'function' && sessionId)
  if (!cfg.autoStatus) {
    if (autoStateLastKey !== 'disabled') { autoStateLastKey = 'disabled'; sendOverlay('BUSY 0|0') }
    if (!canRead) return
  } else if (!canRead) return
  autoStateInFlight = true
  try {
    const st = await sc.state({ sessionId }, new AbortController().signal)
    setDrawerQueue(_queueView(st))
    if (!cfg.autoStatus) return
    const running = st?.running === true
    const q = Array.isArray(st?.queue) ? st.queue.length : 0
    // V3：闲置 90s → sleepy（有活动/开始跑就清掉）
    if (running || q > 0) { autoIdleSince = 0; autoSleepySent = false }
    else if (MODERN_COMPANION_SHAPES.has(readUiConfig().companionShape)) {
      if (!autoIdleSince) autoIdleSince = Date.now()
      if (!autoSleepySent && Date.now() - autoIdleSince >= 90000) { autoSleepySent = true; setCompanionMood('sleepy') }
    } else { autoIdleSince = 0; autoSleepySent = false }
    const key = `${running ? 1 : 0}|${q}`
    if (key !== autoStateLastKey) {
      const wasRunning = autoStateLastKey.startsWith('1|')
      autoStateLastKey = key
      sendOverlay(`BUSY ${running ? 1 : 0}|${q}`)
      // 新消息的 curious 2 秒还在走时，别被轮询提前切成 thinking；让它到点自己切。
      if (running && !wasRunning && MODERN_COMPANION_SHAPES.has(readUiConfig().companionShape)) curiousLead?.ensureThinking()
      scheduleDrawerPush(0)
    }
  } catch { /* 轮询失败静默，下一拍再试 */ } finally {
    autoStateInFlight = false
  }
}

function startAutoStatus() {
  stopAutoStatus()
  autoStateLastKey = ''
  autoStateTimer = setInterval(() => { void pollAutoStatus() }, 600)
  void pollAutoStatus()
}

function stopAutoStatus() {
  if (autoStateTimer) { clearInterval(autoStateTimer); autoStateTimer = null }
  autoStateLastKey = ''
}

const HOTKEY_NAMED_CODES = {
  SPACE: ['Space', 0x20], TAB: ['Tab', 0x09], ENTER: ['Enter', 0x0D], ESC: ['Esc', 0x1B], ESCAPE: ['Esc', 0x1B],
  BACKSPACE: ['Backspace', 0x08], DELETE: ['Delete', 0x2E], INSERT: ['Insert', 0x2D], HOME: ['Home', 0x24],
  END: ['End', 0x23], PAGEUP: ['PageUp', 0x21], PAGEDOWN: ['PageDown', 0x22], UP: ['Up', 0x26],
  DOWN: ['Down', 0x28], LEFT: ['Left', 0x25], RIGHT: ['Right', 0x27],
}

function parseHotkeyText(raw) {
  const s = String(raw == null ? '' : raw).trim()
  if (!s) return { off: true, canonical: 'off', mods: 0, vk: 0 }
  const parts = s.split('+').map((x) => x.trim()).filter(Boolean)
  if (parts.length < 2) return null
  let bits = 0
  for (let i = 0; i < parts.length - 1; i++) {
    const m = parts[i].toLowerCase()
    if (m === 'ctrl' || m === 'control') bits |= 0x0002
    else if (m === 'alt') bits |= 0x0001
    else if (m === 'shift') bits |= 0x0004
    else if (m === 'win' || m === 'super') bits |= 0x0008
    else return null
  }
  if ((bits & 0x000F) === 0) return null
  const key = parts[parts.length - 1].toUpperCase().replace(/\s+/g, '')
  let vk = 0, canonKey = ''
  if (/^[A-Z0-9]$/.test(key)) { vk = key.charCodeAt(0); canonKey = key }
  else if (/^F([1-9]|1[0-2])$/.test(key)) { vk = 0x70 + Number(key.slice(1)) - 1; canonKey = key }
  else if (HOTKEY_NAMED_CODES[key]) { vk = HOTKEY_NAMED_CODES[key][1]; canonKey = HOTKEY_NAMED_CODES[key][0] }
  if (!vk) return null
  const mods = bits | 0x4000
  const labels = []
  if (bits & 0x0002) labels.push('Ctrl')
  if (bits & 0x0001) labels.push('Alt')
  if (bits & 0x0004) labels.push('Shift')
  if (bits & 0x0008) labels.push('Win')
  return { off: false, canonical: `${labels.join('+')}+${canonKey}`, mods, vk }
}

function readHotkeyField(value, fallback) {
  if (value === undefined || value === null) return fallback
  const raw = String(value).trim()
  if (!raw) return ''
  const p = parseHotkeyText(raw)
  return p && !p.off ? p.canonical : fallback
}

function cfgValue(value, fallback) {
  try { if (value && typeof value.get === 'function') value = value.get() } catch { }
  return value === undefined || value === null ? fallback : value
}

function normalizeDrawerLabel(value) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim()
  const chars = Array.from(s)
  return chars.length >= 2 ? chars.slice(0, 6).join('') : '主会话'
}

function readUiConfig() {
  const c = screenConfig
  const glow = cfgValue(c?.glow, 'soft')
  const fontSize = cfgValue(c?.fontSize, 'standard')
  return {
    autoStart: cfgValue(c?.autoStart, true) === true,
    showCompanion: cfgValue(c?.showCompanion, true) === true,
    showInCapture: cfgValue(c?.showInCapture, false) === true,
    drawerTheme: ['auto', 'light', 'dark'].includes(cfgValue(c?.drawerTheme, 'auto')) ? cfgValue(c?.drawerTheme, 'auto') : 'auto',
    drawerLabel: normalizeDrawerLabel(cfgValue(c?.drawerLabel, '主会话')),
    hotkeysEnabled: cfgValue(c?.hotkeysEnabled, true) === true,
    hotkeyInput: readHotkeyField(cfgValue(c?.hotkeyInput, 'Ctrl+Alt+Space'), 'Ctrl+Alt+Space'),
    hotkeyVoice: readHotkeyField(cfgValue(c?.hotkeyVoice, 'Ctrl+Alt+V'), 'Ctrl+Alt+V'),
    hotkeyStop: readHotkeyField(cfgValue(c?.hotkeyStop, 'Ctrl+Alt+S'), 'Ctrl+Alt+S'),
    autoStatus: cfgValue(c?.autoStatus, true) === true,
    fullscreenYield: cfgValue(c?.fullscreenYield, true) === true,
    topmostReassert: cfgValue(c?.topmostReassert, true) === true,
    takeoverGuard: cfgValue(c?.takeoverGuard, true) === true,
    // 旧版「短」档曾误用 1500ms（标签写 1 秒）→ 统一为真正的 1000ms。
    yieldWaitMs: Number(c?.yieldWaitMs) === 1500 ? 1000 : ([1000, 3000, 5000].includes(Number(c?.yieldWaitMs)) ? Number(c?.yieldWaitMs) : 5000),
    trayStatus: cfgValue(c?.trayStatus, false) === true,
    lookGlow: cfgValue(c?.lookGlow, true) === true,
    lookFeedback: ['both','glow','bubble'].includes(cfgValue(c?.lookFeedback, 'both')) ? cfgValue(c?.lookFeedback, 'both') : 'both',
    feedbackDensity: ['quiet', 'normal', 'detailed'].includes(cfgValue(c?.feedbackDensity, 'normal')) ? cfgValue(c?.feedbackDensity, 'normal') : 'normal',
    narrateBubbles: cfgValue(c?.narrateBubbles, false) === true,
    bubbleMaterial: ['cloud', 'dsh', 'dshlight', 'sakura', 'paper', 'mint'].includes(cfgValue(c?.bubbleMaterial, 'cloud')) ? cfgValue(c?.bubbleMaterial, 'cloud') : 'cloud',
    bubbleOpacity: Math.max(40, Math.min(100, Math.round(Number(cfgValue(c?.bubbleOpacity, 100)) || 100))),
    lookGlowTheme: ['classic', 'sakura', 'ocean', 'aurora'].includes(cfgValue(c?.lookGlowTheme, 'classic')) ? cfgValue(c?.lookGlowTheme, 'classic') : 'classic',
    lookGlowWidth: ['slim', 'mid', 'thick', 'ultra'].includes(cfgValue(c?.lookGlowWidth, 'thick')) ? cfgValue(c?.lookGlowWidth, 'thick') : 'thick',
    lookGlowSpeed: ['slow', 'calm', 'brisk'].includes(cfgValue(c?.lookGlowSpeed, 'calm')) ? cfgValue(c?.lookGlowSpeed, 'calm') : 'calm',
    lookGlowStrength: ['soft', 'standard', 'bright'].includes(cfgValue(c?.lookGlowStrength, 'standard')) ? cfgValue(c?.lookGlowStrength, 'standard') : 'standard',
    glow: ['off', 'soft', 'strong'].includes(glow) ? glow : 'soft',
    companionColor: (() => { const raw = String(cfgValue(c?.companionColor, 'original') || 'original'); const keep = ['original', 'lavender', 'sakura', 'cloud', 'mint', 'cocoa', 'custom']; const map = { ocean: 'mint', peach: 'sakura', amber: 'cocoa', butter: 'cloud' }; return keep.includes(raw) ? raw : (map[raw] || 'original') })(),
    companionCustomColor: /^#[0-9a-fA-F]{6}$/.test(String(cfgValue(c?.companionCustomColor, '#67CDB4') || '')) ? String(cfgValue(c?.companionCustomColor, '#67CDB4')) : '#67CDB4',
    companionShape: ['blob', 'star', 'cloud', 'cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth', 'doll_red', 'doll_gray', 'doll_plum'].includes(cfgValue(c?.companionShape, 'doll_red')) ? cfgValue(c?.companionShape, 'doll_red') : 'doll_red',
    companionScale: (() => { const v = Number(cfgValue(c?.companionScale, 1.2)); return Number.isFinite(v) ? Math.max(1.2, Math.min(2.4, Math.round(v * 100) / 100)) : 1.2 })(),
    reduceMotion: cfgValue(c?.reduceMotion, false) === true,
    moodRichness: cfgValue(c?.moodRichness, 'standard') === 'quiet' ? 'quiet' : 'standard',
    fontSize: fontSize === 'large' ? 'large' : 'standard',
    resetPositionToken: String(cfgValue(c?.resetPositionToken, '') || ''),
    voiceEnabled: cfgValue(c?.voiceEnabled, true) === true,
    voiceAutoSpeak: cfgValue(c?.voiceAutoSpeak, true) === true,
    voiceEndSilenceMs: [1000, 1500, 2500].includes(Number(cfgValue(c?.voiceEndSilenceMs, 1500))) ? Number(cfgValue(c?.voiceEndSilenceMs, 1500)) : 1500,
    voiceContinuous: cfgValue(c?.voiceContinuous, false) === true,
    voiceMode: cfgValue(c?.voiceMode, 'button') === 'realtime' ? 'realtime' : 'button',
    voiceWake: cfgValue(c?.voiceWake, false) === true,
    voiceInterruptKeyword: String(cfgValue(c?.voiceInterruptKeyword, '小伙伴') ?? '小伙伴').trim(),
    voiceWakeSensitivity: ['strict', 'standard', 'high', 'max'].includes(cfgValue(c?.voiceWakeSensitivity, 'high')) ? cfgValue(c?.voiceWakeSensitivity, 'high') : 'high',
  }
}

function applyOverlayConfig(force = false) {
  if (!overlayStatus().running) return
  const c = readUiConfig()
  const displayColor = c.companionColor === 'custom' ? c.companionCustomColor : c.companionColor
  const hkInput = c.hotkeysEnabled ? (c.hotkeyInput || 'off') : 'off'
  const hkVoice = c.hotkeysEnabled ? (c.hotkeyVoice || 'off') : 'off'
  const hkStop = c.hotkeysEnabled ? (c.hotkeyStop || 'off') : 'off'
  const key = `${c.showCompanion ? 1 : 0}|${c.showInCapture ? 1 : 0}|${c.glow}|${displayColor}|${c.companionShape}|${c.reduceMotion ? 1 : 0}|${c.moodRichness}|${c.fontSize}|${hkInput}|${hkVoice}|${hkStop}|${c.fullscreenYield ? 1 : 0}|${c.topmostReassert ? 1 : 0}|${c.trayStatus ? 1 : 0}|${c.lookGlow ? 1 : 0}|${c.bubbleMaterial}|${c.bubbleOpacity}|${c.lookGlowTheme}|${c.lookGlowWidth}|${c.lookGlowSpeed}|${c.lookGlowStrength}|${c.companionScale}`
  if (force || key !== lastOverlayConfigKey) {
    lastOverlayConfigKey = key
    sendOverlay(`CONFIG show=${c.showCompanion ? 1 : 0} showincap=${c.showInCapture ? 1 : 0} glow=${c.glow} color=${displayColor} shape=${c.companionShape} reduce=${c.reduceMotion ? 1 : 0} richness=${c.moodRichness} font=${c.fontSize === 'large' ? 115 : 100} hinput=${hkInput} hvoice=${hkVoice} hstop=${hkStop} fullscreen=${c.fullscreenYield ? 1 : 0} topmost=${c.topmostReassert ? 1 : 0} tray=${c.trayStatus ? 1 : 0} lookglow=${c.lookGlow ? 1 : 0} bubblemat=${c.bubbleMaterial} bubblealpha=${c.bubbleOpacity} looktheme=${c.lookGlowTheme} lookwidth=${c.lookGlowWidth} lookspeed=${c.lookGlowSpeed} lookpower=${c.lookGlowStrength} csize=${c.companionScale}`)
  }
  if (c.resetPositionToken && c.resetPositionToken !== lastResetToken) {
    lastResetToken = c.resetPositionToken
    sendOverlay('RESET_POSITION')
  }
}

let overlayRestartTimer = null
let overlayRestartAttempts = 0
let overlayRestartStableTimer = null
let overlayHeartbeatAtMs = 0
let overlayHeartbeatTimer = null

function scheduleOverlayRestart() {
  try {
    if (overlayRestartTimer) return
    if (!readUiConfig().autoStart) return
    if (overlayRestartAttempts >= 3) return
    const delay = [1000, 5000, 30000][overlayRestartAttempts] || 30000
    overlayRestartAttempts += 1
    noteError('overlayRestart', 'overlay 退出，' + delay + 'ms 后第 ' + overlayRestartAttempts + ' 次自动重启')
    overlayRestartTimer = setTimeout(async () => {
      overlayRestartTimer = null
      try {
        if (overlayStatus().running) { return }
        await ensureAutoOverlay()
        if (overlayStatus().running) {
          // 不走“成功就立刻清零”：短时间内反复崩溃仍按 1s→5s→30s 退避。
          // 稳定运行 60s 后才把 attempts 清零，允许以后再次自愈。
          if (overlayRestartStableTimer) clearTimeout(overlayRestartStableTimer)
          overlayRestartStableTimer = setTimeout(() => {
            overlayRestartStableTimer = null
            if (overlayStatus().running) overlayRestartAttempts = 0
          }, 60000)
          overlayRestartStableTimer.unref?.()
          try { sendOverlay('STATUS ok|圆团已自动恢复') } catch { }
        } else if (overlayRestartAttempts < 3) {
          scheduleOverlayRestart()
        } else {
          const msg = 'overlay 连续 3 次自动重启仍失败：' + (overlayStatus().lastError || 'unknown')
          noteError('overlayRestart', msg)
          try { setOverlayLastError(msg) } catch { }
        }
      } catch (error) { noteError('overlayRestart', error) }
    }, delay)
    if (overlayRestartTimer && typeof overlayRestartTimer.unref === 'function') overlayRestartTimer.unref()
  } catch (error) { noteError('scheduleOverlayRestart', error) }
}

async function ensureAutoOverlay() {
  try {
    // 插件已卸载/重载，或测试 cleanup 之后，迟到的异步回调不能再拉起 overlay。
    if (!screenHostCtx) return
    if (!readUiConfig().autoStart) return
    if (overlayStatus().running) { applyOverlayConfig(); startAutoStatus(); return }
    await startOverlay({ log: false, onEvent: (line) => handleOverlayEvent(line, null), onExit: () => scheduleOverlayRestart() })
    lastOverlayConfigKey = ''
    startAutoStatus()
    applyOverlayConfig(true)
    scheduleChatPush(200)
  } catch (error) { noteError('ensureAutoOverlay', error) /* 自动启动失败不阻塞 DSH */ }
}

export function apply(ctx, config) {
  screenHostCtx = ctx
  screenConfig = config ?? null
  ownerSession = configuredOwner()
  lastResetToken = readUiConfig().resetPositionToken
  interruptGate.reset()
  let disposeQuestionGate = null, disposeApprovalGate = null
  try {
    disposeQuestionGate = ctx.on('user-questions/request', (request, next) => onQuestionRequest(request, next), { prepend: true })
  } catch { disposeQuestionGate = null }
  try {
    // 直连 agent 流事件的兜底：即使 sessionController.follow 这条线断了，悬浮窗也能跟着生成文字走。
    ctx.effect(() => ctx.on('agent/assistant-stream', (payload) => {
      try {
        const ag = payload?.agent
        const frame = payload?.frame
        const sid = String(ag?.session?.id || ag?.id || '')
        if (!ownerSession || sid !== ownerSession || !frame) return
        if (frame.type === 'start') {
          agentStreamOwner = sid; agentStreamText = ''; scheduleDrawerPush(0)
        } else if (frame.type === 'chunk' && frame.chunk?.type === 'text-delta' && typeof frame.chunk.text === 'string') {
          if (agentStreamOwner !== sid) { agentStreamOwner = sid; agentStreamText = '' }
          agentStreamText += frame.chunk.text
          if (agentStreamText.length > 8000) agentStreamText = agentStreamText.slice(-8000)
          scheduleDrawerPush(45)
        } else if (frame.type === 'end') {
          agentStreamText = ''; agentStreamOwner = ''; scheduleDrawerPush(0)
        }
      } catch { }
    }))
  } catch { }
  try {
    disposeApprovalGate = ctx.on('approval/request', (request, next) => onApprovalRequest(request, next), { prepend: true })
  } catch { disposeApprovalGate = null }
  try {
    ctx.effect(() => ctx.on('cua/operation-submit', (payload) => {
      try {
        if (process.env.SCREEN_ACT_ACTION_LOG) {
          try {
            const safe = { type: typeof payload, keys: payload && typeof payload === 'object' ? Object.keys(payload).slice(0, 40) : [], method: String(payload?.method || ''), target: payload?.target && Object.fromEntries(Object.entries(payload.target).filter(([, v]) => v == null || ['string', 'number', 'boolean'].includes(typeof v)).slice(0, 20)), primitive: payload && typeof payload === 'object' ? Object.fromEntries(Object.entries(payload).filter(([, v]) => v == null || ['string', 'number', 'boolean'].includes(typeof v)).slice(0, 30)) : null }
            appendFileSync(process.env.SCREEN_ACT_ACTION_LOG, JSON.stringify({ t: Date.now(), ...safe }) + '\n', 'utf8')
          } catch { }
        }
        if (String(payload?.sessionId || '') !== ownerSession) return
        noteCuaNativeGlow(60000)
        const method = String(payload?.method || '')
        // typeText / paste / scroll 在 Windows 上始终发送系统输入（useSystemInput 字段本身只出现在
        // mouseMove / toggleMouse / click / drag / pressKey / sendKeyEvent 上）。
        const usesSystemInput = payload?.useSystemInput === true || method === 'typeText' || method === 'paste' || method === 'scroll'
        // 所有 submit 都登记（用来按 method/windowId 配对 prepare）；只有 usesSystemInput 的才在 prepare 后武装。
        const rec = { method, usesSystemInput, armed: false, prepared: false, windowId: String(payload?.target?.windowId || ''), finished: payload?.finished }
        cuaInputSubmits.push(rec)
        Promise.resolve(payload?.finished).then(() => {
          if (rec.armed) { rec.armed = false; cuaSystemInputActive = Math.max(0, cuaSystemInputActive - 1) }
          const i = cuaInputSubmits.indexOf(rec); if (i >= 0) cuaInputSubmits.splice(i, 1)
        }, () => {
          if (rec.armed) { rec.armed = false; cuaSystemInputActive = Math.max(0, cuaSystemInputActive - 1) }
          const i = cuaInputSubmits.indexOf(rec); if (i >= 0) cuaInputSubmits.splice(i, 1)
        })
      } catch { }
    }), 'screen-act: cua native glow overlap')
    // T03 v3：prepare 是 helper 已经过了 inputGap 等检查、即将真正发送 input 的时刻；
    // 只有这种带 input 的 prepare 才把接管检测“武装”起来（input 可能是 pointer/key/text）。
    ctx.effect(() => ctx.on('cua/operation-prepare', (payload) => {
      try {
        if (String(payload?.sessionId || '') !== ownerSession) return
        if (!payload?.input) return
        const method = String(payload?.method || '')
        const wid = String(payload?.windowId || '')
        const pending = cuaInputSubmits.filter((r) => !r.prepared && r.method === method)
        const rec = (wid && pending.find((r) => r.windowId === wid)) || pending[0]
        if (!rec) return
        rec.prepared = true
        if (!rec.usesSystemInput) return
        rec.armed = true
        cuaSystemInputActive++
        cuaSystemInputActiveAt = Date.now()
      } catch { }
    }), 'screen-act: T03 system-input armed by prepare')
  } catch { }
  ctx.effect(() => {
    const disposeLook = ctx.tools.register(TOOL)
    const disposeHud = ctx.tools.register(HUD)
    const disposeCheck = ctx.tools.register(CHECK_TOOL)
    const disposeSetup = ctx.tools.register(SETUP_TOOL)
    const disposeVoice = ctx.tools.register(VOICE_TOOL)
    const disposeBackground = ctx.tools.register(BACKGROUND_TOOL)
    const disposeSessionEvents = ctx.on('session/event', (session, event) => {
      if (!event) return
      const sid = String(session?.id || '')
      const wasLatched = !!sid && interruptGate.isLatched(sid)
      if (sid) interruptGate.noteEvent(sid, event)
      if (wasLatched && sid && sid === ownerSession && (event.type === 'user/message' || event.type === 'command/run') && event.data?.source?.kind === 'user') {
        try { sendOverlay('STATUS ') } catch { }
      }
      // own-loop 打断：用户在 screen_action 等待/执行时发来新指示 → 立刻中止旧动作，优先听新的。
      try {
        if ((event.type === 'user/message' || event.type === 'command/run') && event.data?.source?.kind === 'user') {
          screenActionInstructionEpoch++
          const n = abortActiveScreenActions('user-steer', sid)
          if (n > 0) { try { sendOverlay('STATUS hand|收到新指示啦，先听你的～') } catch { } }
        }
      } catch { }
      try {
        const et = String(event.type || '')
        const cur = takeoverTrace.current()
        if (et === 'turn/end') {
          const abortKind = String(event.data?.reason?.kind || 'turn/end')
          if (cur && cur.sessionId === sid && cur.tCancelNs !== null && cur.tAbortNs === null) {
            takeoverTrace.abort(abortKind)
          } else if (abortKind === 'aborted' && sid && wasLatched) {
            // 仍处于闩锁却没有任何可对应的 trace：记 orphan，避免“aborted 但查不到是谁干的”。
            takeoverTrace.orphanAbort({ sessionId: sid, abortKind, hadActiveTrace: !!cur })
          }
        }
      } catch { }
      if (backgroundTasks.has(sid)) handleBackgroundEvent(sid, event)
      if (!ownerSession || sid !== ownerSession) return
      const t = String(event.type || '')
      if (t === 'turn/start') {
        try { resetTurnTrace(); try { pushDrawerState() } catch { } } catch { }
      }
      try {
        if (t === 'turn/start') statusPhraseGate.startTurn(`${sid}:${event.data?.turn ?? ''}`)
        const cand = statusPhraseForEvent(event)
        const critical = !!(questionGate || approvalGate || cuaAuthNotices.size > 0)
          || Date.now() - lastUserTakeoverNoticeAt < 5000
          || Date.now() - lastLookFeedbackAt < 2500
        if (cand && overlayStatus().running && !critical && statusPhraseGate.consider(cand, Date.now())) {
          lastStatusPhrase = cand.text
          sendOverlay('TOAST ' + cand.text)
        }
      } catch { }
      if (t === 'turn/end') {
        try {
          if (cuaNativeGlowUntil) {
            cuaNativeGlowUntil = 0
            if (cuaNativeGlowTimer) { clearTimeout(cuaNativeGlowTimer); cuaNativeGlowTimer = null }
            syncLookDual()
          }
        } catch { }
        try { flushBackgroundReceiptsNow(Number(event.time) || Date.now()) } catch { }
      }
      if (t === 'turn/end' && streamFollow.owner === ownerSession && streamFollow.text) {
        streamFollow.text = ''
      }
      if (t === 'turn/start') { try { autoIdleSince = 0; autoSleepySent = false; curiousLead?.turnStart() } catch { } }
      if (t === 'turn/end') {
        agentStreamText = ''; agentStreamOwner = ''
        try {
          autoIdleSince = 0; autoSleepySent = false
          curiousLead?.turnEnd()
          const rk = String(event.data?.reason?.kind || '')
          const thanks = pendingGratefulAt > 0 && Date.now() - pendingGratefulAt < 120000
          pendingGratefulAt = 0
          if (rk === 'completed') setCompanionMood(thanks ? 'grateful' : 'happy', thanks ? 1600 : 3000)
          else if (rk === 'error') setCompanionMood('surprised', 1200)
          else setCompanionMood('neutral')
        } catch { }
      }
      if (t === 'user/message') {
        try {
          autoIdleSince = 0; autoSleepySent = false
          const ut = _contentText(event.data)
          const modern = MODERN_COMPANION_SHAPES.has(readUiConfig().companionShape)
          const thanks = /谢谢|感谢|辛苦|太棒|好棒|真棒|喜欢|爱你/.test(ut)
          if (modern) curiousLead?.userMessage({ thanks })
          if (thanks && modern) {
            lastGratefulAt = Date.now(); pendingGratefulAt = Date.now()
          } else {
            pendingGratefulAt = 0
          }
        } catch { }
      }
      if (t === 'assistant/message' && voiceInitiatedTurn) {
        const reply = _contentText(event.data?.message)
        if (reply) voiceReplyText = reply
      }
      if (transcript.owner !== sid) {
        void startTranscriptLoad()
      } else if (transcript.loading) {
        transcript.pending.push(event)
      } else if ((Number(event.seq) || 0) > transcript.seq) {
        const seq = Number(event.seq) || 0
        transcript.seq = Math.max(transcript.seq, seq)
        if (applyTranscriptEvent(transcript.items, event)) {
          transcript.rev = (Number(transcript.rev) || 0) + 1
          scheduleDrawerPush()
        }
      }
      if (t === 'permission/preset') {
        const preset = String(event.data?.preset ?? '').trim()
        if (preset && preset !== permissionCurrent) { permissionCurrent = preset; scheduleDrawerPush(0) }
      }
      if (t === 'permission/preset' || t === 'sandbox/mode' || t === 'approval/policy') {
        void syncPermissionFromState()
      }
      if (t === 'user/message' || t === 'assistant/message' || t === 'tool/call' || t === 'tool/result'
        || t === 'turn/start' || t === 'turn/end' || t === 'assistant/attempt') scheduleChatPush()
      if (t === 'turn/end' && voiceInitiatedTurn) {
        voiceInitiatedTurn = false
        const reply = voiceReplyText
        voiceReplyText = ''
        // 用户已经开始录下一句时，上一轮的回答就不再朗读（否则会被麦克风录进去）。
        const canFollow = canAutoSpeakAfterTurn(lastVoiceUiState, voiceCaptureBusy)
        if (readUiConfig().voiceAutoSpeak && reply && canFollow) {
          const speakPromise = Promise.resolve(speakVoiceNow(reply, { followup: true }))
          void speakPromise.then((r) => {
            // 朗读服务未启用 / 朗读失败时也得进入下一句；不然「连续对话」会悄悄失效。
            if (!r?.ok && canAutoSpeakAfterTurn(lastVoiceUiState, voiceCaptureBusy)) scheduleVoiceFollowup()
          }).catch(() => {
            if (canAutoSpeakAfterTurn(lastVoiceUiState, voiceCaptureBusy)) scheduleVoiceFollowup()
          })
        } else if (canFollow) {
          scheduleVoiceFollowup()
        }
      }
    })
    const disposeSettings = ctx.on('settings/document-updated', (ns) => {
      if (ns !== 'screen-act' && ns !== '@local/screen-act') return
  syncOwnerFromConfig()
  applyOverlayConfig()
  // 用户刚改唤醒词 / 语音方式：允许立即重试，不被上一次失败的 4 秒冷却挡住。
  voiceKwsErrorAt = 0
  voiceWakeLastError = ''
  try { if (readUiConfig().voiceEnabled) void preloadOcrEngine().catch(() => { }) } catch { }
  syncVoiceWake()
      if (overlayStatus().running) void pollAutoStatus()
      scheduleDrawerPush(0)
    })
    // ---- own-loop task phase feedback (P2) -----------------------------------------------
    // screen_action is our own unified action layer. Drive the existing LOOK glow modes by its
    // phases: seeing→OCR colour, acting→NATIVE colour, waiting→WAITING, done→HINT, error→TAKEOVER.
    // One writer for screen_action; legacy screen_look/withLookGlow keeps its own old path.
    // Overlay ShowLook handles TTL/fade internally; the tiny same-phase throttle is the only state here.
    let taskBubbleLast = ''
    // P2/P3 one controller owns the current phase, throttle, generation and subscribers.
    const taskPhaseController = createPhaseController({ throttleMs: 180 })
    const emitTaskPhase = (phase, args = {}, outcome = null) => {
      try {
        const ui = readUiConfig()
        const transition = taskPhaseController.transition(phase)
        if (!transition) return
        const now = transition.at
        const changed = transition.changed
        lastTaskPhaseInfo = { at: new Date(now).toISOString(), phase, act: String(args?.act || ''), window: String(args?.window || '').slice(0, 80), ok: outcome?.ok !== false, error: outcome?.error || '' }
        taskPhaseHistory.push(lastTaskPhaseInfo)
        if (taskPhaseHistory.length > 30) taskPhaseHistory.splice(0, taskPhaseHistory.length - 30)
        if (overlayStatus().running && ui.lookGlow === true && ui.lookFeedback !== 'bubble') {
          const mode = PHASE_TO_LOOK[phase]
          const ttl = PHASE_TTL[phase]
          if (mode && ttl) sendLookCommand(mode, ttl)
        }
        // P3: one local, zero-token bubble per phase change; it never reveals typed values.
        const bubbleOn = ui.lookFeedback !== 'glow' || ui.lookGlow !== true
        if (changed && bubbleOn && overlayStatus().running && !questionGate && !approvalGate && !cuaAuthNotices.size) {
          const density = ui.feedbackDensity || 'normal'
          let text = phaseBubbleText(phase, args, outcome)
          if (density === 'quiet' && phase !== 'waiting' && phase !== 'error') text = ''
          if (density === 'detailed' && text) {
            const stepNo = Math.min(999, (turnTraces.get(String(ownerSession || '')) || []).length + 1)
            text = `第 ${stepNo} 步 · ${text}`
          }
          if (text && text !== taskBubbleLast) {
            taskBubbleLast = text
            sendOverlay('TOAST ' + text)
            if (ui.narrateBubbles) { try { void Promise.resolve(speakVoiceNow(text)).catch(() => { }) } catch { } }
          }
        }
      } catch { }
    }
    try {
      ctx.effect(() => ctx.on('tools/post-execute', async (exec, result, next) => {
        const decision = await next()
        try {
          if (String(exec?.name || '') === 'screen_action') {
            const caller = String(exec?.agent?.id || '')
            const ownedCall = !ownerSession || !caller || caller === ownerSession
            if (ownedCall) {
              let args = exec?.arguments
              if (typeof args === 'string') { try { args = JSON.parse(args) } catch { } }
              const phase = phaseForAct(args?.act)
              const outcome = screenActionOutcome(decision, result)
              const shown = !outcome.ok ? (outcome.error === 'ambiguous' || outcome.error === 'aborted' ? 'waiting' : 'error') : (phase === 'acting' ? 'done' : (phase === 'waiting' ? 'seeing' : phase))
              emitTaskPhase(shown, args, outcome)
              sendTaskHighlight(outcome)
              recordTurnTrace(shown, args, outcome)
            }
          }
        } catch { }
        return decision
      }), 'screen-act: task phase post-execute')
    } catch { }
    let disposeInputGate = null
    try {
      // T03 v3：tools/pre-execute 不再对「所有 cua_run_code」做 600ms 静默门/拒绝。
      // 只读屏/查树/后台窗口输入不使用真鼠标，用户动键盘鼠标不该挡它。
      // 真正使用系统鼠标/键盘的操作由 DSH 自带 inputGap 等；只有 cua/operation-prepare 带 input 时
      // 才武装接管检测（见 cua/operation-submit / cua/operation-prepare 的监听）。
      disposeInputGate = ctx.on('tools/pre-execute', async (exec, next) => {
        try {
          const toolName = String(exec?.name || '')
          const caller = String(exec?.agent?.id || '')
          // New unified mode: the first screen_action in a session attaches the companion automatically.
          if (toolName === 'screen_action' && caller && !ownerSession) {
            try { await claimOwnerIfNeeded(caller) } catch { }
          }
          const ownedCall = !ownerSession || !caller || caller === ownerSession
          if (toolName === 'screen_action') {
            // ── own-loop 让步体系（只服务 screen_action 自己）──
            // 1) 本轮已经被「停 / 用户接管」闩锁：直接让路，不再调用动作。
            const latchId = caller || ownerSession
            const guardOn = readUiConfig().takeoverGuard !== false
            const uiCfgYieldWait = readUiConfig().yieldWaitMs
            // 手动「停手 / 交给我」的闩锁永远生效：即使用户关掉自动让步（抢输入保护），
            // 仍可在悬浮窗里手动接管，不能被设置开关绕过。
            if (latchId && interruptGate.isLatched(latchId)) {
              const hit = (interruptGate.snapshot().latches || []).find((l) => l.sessionId === latchId)
              return {
                kind: 'deny',
                reason: hit && hit.reason === 'stop'
                  ? '你刚才点了「停」，这一轮先停在这里啦～等你发新消息再继续。先不要用其它工具代替桌面动作。'
                  : hit && hit.reason === 'handover'
                    ? '你已经接手啦，我先不动手啦～等你发新消息再继续。先不要用其它工具代替桌面动作。'
                    : '你刚才接管了键鼠，这一步先让路啦～等你发新消息再继续。先不要用其它工具代替桌面动作。',
              }
            }
            // 2) 用户还在动键鼠：默认最多等 5 秒（设置可选 1/3/5 秒），停下来就继续；还在动就拒绝这一步并轻声提示。
            if (guardOn && overlayStatus().running) {
              const epochAtStart = screenActionInstructionEpoch
              const waitMs = [1000, 3000, 5000].includes(Number(uiCfgYieldWait)) ? Number(uiCfgYieldWait) : SCREEN_ACTION_INPUT_WAIT_MS
              const quiet = await waitForUserInputQuiet(waitMs, SCREEN_ACTION_INPUT_QUIET_MS, () => screenActionInstructionEpoch !== epochAtStart)
              if (!quiet) {
                // 等待期间用户发来了新指示：直接停下，按新消息来（不要闩锁挡住新指示）。
                if (screenActionInstructionEpoch !== epochAtStart) {
                  return { kind: 'deny', reason: '收到你的新指示，这一步先停下，按你刚才说的来做。' }
                }
                if (latchId) { try { interruptGate.latch(latchId, 'user-input') } catch { } }
                announceUserTakeover()
                return {
                  kind: 'deny',
                  reason: '你正在操作鼠标或键盘，screen_action 这一步先让路啦～等你停手、发新消息后再继续。先不要用其它工具代替这一步。',
                }
              }
            }
            // own-loop task phase: before the call, set 看/动/等 from screen_action.act.
            if (ownedCall) {
              try {
                let args = exec?.arguments
                if (typeof args === 'string') { try { args = JSON.parse(args) } catch { } }
                emitTaskPhase(phaseForAct(args?.act), args)
              } catch { }
            }
            return next()
          }
          // Only screen_action writes the task-stage halo. The old read_image/inspect glow is retired
          // so a screenshot read can never overwrite 动/成 with a stale 看 colour.
          if (toolName !== 'cua_run_code') return next()
          if (ownerSession && caller && caller !== ownerSession) return next()
          // 全停闩锁（stop）—— 全停后本轮后续 cua_run_code 直接拒绝，不再等 600ms 静默；
          // 直到用户发新消息才清。见 lib/interrupt-gate.mjs。
          const latchId = ownerSession || caller
          if (latchId && interruptGate.isLatched(latchId)) {
            return {
              kind: 'deny',
              reason: '本轮已被用户全停，不要再调用 cua_run_code；等用户发新消息后再继续。',
            }
          }
          try {
            const argsText = JSON.stringify(exec?.arguments ?? '')
            if (/\binspect\s*\(/.test(argsText)) sendLookCommand('NATIVE', READ_IMAGE_GLOW_TTL_MS)
          } catch { }
          return next()
        } catch { try { return await next() } catch { return { kind: 'allow' } } }
      })
    } catch { disposeInputGate = null }
    let disposeCuaDrawerYield = null
    try {
      // CUA 要移动光标操作时，打开的悬浮会话框可能盖住光标/目标：cua_run_code 执行期间先收起悬浮会话框，结束恢复。
      disposeCuaDrawerYield = ctx.on('tools/execute', async (exec, next) => {
        let hid = false
        const isCua = String(exec?.name || '') === 'cua_run_code'
        let cuaCtl = null, origSignal = null, onOrigAbort = null
        const isScreenAct = String(exec?.name || '') === 'screen_action'
        let screenCtl = null, screenOrigSignal = null, onScreenOrigAbort = null
        if (isCua) {
          cuaExecInFlight++; takeoverTrace.cuaStarted(); syncLookDual()
          // T03 v2：替换 exec.signal（DSH 文档里唯一可替换的操作字段），只中止这一次 cua_run_code。
          try {
            origSignal = exec.signal
            cuaCtl = new AbortController()
            onOrigAbort = () => { try { cuaCtl.abort(origSignal.reason) } catch { } }
            if (origSignal) {
              if (origSignal.aborted) onOrigAbort()
              else origSignal.addEventListener('abort', onOrigAbort, { once: true })
            }
            try { exec.signal = cuaCtl.signal } catch { }
            if (exec.signal !== cuaCtl.signal) cuaCtl = null
            if (cuaCtl) activeCuaCalls.add(cuaCtl)
          } catch { cuaCtl = null }
        }
        if (isScreenAct) {
          // own-loop yield: 让 screen_action 的当次调用拥有一个可中止的 signal；用户一动键鼠，
          // handleOverlayEvent 的 INPUT_IDLE 会 abort 它（UIA 的 PS 进程 / orb 视觉动作一起让路）。
          try {
            screenOrigSignal = exec.signal
            screenCtl = new AbortController()
            onScreenOrigAbort = () => { try { screenCtl.abort(screenOrigSignal.reason) } catch { } }
            if (screenOrigSignal) {
              if (screenOrigSignal.aborted) onScreenOrigAbort()
              else screenOrigSignal.addEventListener('abort', onScreenOrigAbort, { once: true })
            }
            try { exec.signal = screenCtl.signal } catch { }
            if (exec.signal !== screenCtl.signal) screenCtl = null
            if (screenCtl) activeScreenActions.set(screenCtl, String(exec?.agent?.id || ''))
          } catch { screenCtl = null }
        }
        try {
          if (isCua && drawerOpenState && overlayStatus().running) {
            hid = !!sendOverlay('DRAWER 0')
          }
        } catch { }
        try { return await next() } finally {
          if (isCua) {
            if (cuaCtl) activeCuaCalls.delete(cuaCtl)
            try { if (origSignal && onOrigAbort) origSignal.removeEventListener('abort', onOrigAbort) } catch { }
            cuaExecInFlight = Math.max(0, cuaExecInFlight - 1); syncLookDual()
          }
          if (isScreenAct && screenCtl) {
            activeScreenActions.delete(screenCtl)
            try { if (screenOrigSignal && onScreenOrigAbort) screenOrigSignal.removeEventListener('abort', onScreenOrigAbort) } catch { }
          }
          if (hid && !drawerOpenState) { try { sendOverlay('DRAWER 1') } catch { } }
        }
      })
    } catch { disposeCuaDrawerYield = null }
    // 2026-12-21 one · 自动补眼（默认关，仅 SCREEN_ACT_EXP_AUTO_BLIND_OCR=1）：
    // cua_run_code 的 UIA 树里出现「窗口壳 + 标题栏，无任何可读正文」时，自动抓窗+本地 OCR，
    // 把 OCR 文本追加进同一条 tool result（不新增工具、不靠模型想起来调 screen_look）。
    if (process.env.SCREEN_ACT_EXP_AUTO_BLIND_OCR === '1') {
      try {
        const autoBlindLog = (obj) => { try { const p = process.env.SCREEN_ACT_EXP_AUTO_BLIND_OCR_LOG; if (p) appendFileSync(p, JSON.stringify({ t: Date.now(), ...obj }) + '\n', 'utf8') } catch { } }
        const autoBlindLast = new Map()
        const uiaBlindWindows = (text) => {
          const lines = String(text || '').split(/\r?\n/)
          const out = []
          for (let i = 0; i < lines.length; i++) {
            const m = lines[i].match(/^- \[[^\]]+\] Window(?:\s+focused)?\s+"([^"]+)"/)
            if (!m) continue
            let j = i + 1
            while (j < lines.length && !/^- \[/.test(lines[j]) && !/^---/.test(lines[j])) j++
            const block = lines.slice(i + 1, j)
            let meaningful = false
            for (const l of block) {
              if (/\b(Text|Edit|Document|ListItem|DataItem|Hyperlink|ComboBox|TabItem)\b/.test(l)) { meaningful = true; break }
              if (/\bButton\b/.test(l) && !/"(关闭|最小化|最大化|还原|系统)"/.test(l)) { meaningful = true; break }
            }
            if (!meaningful && m[1] && m[1].trim()) out.push(m[1].trim())
            i = j - 1
          }
          return [...new Set(out)]
        }
        ctx.effect(() => ctx.on('tools/post-execute', async (exec, result, next) => {
          const decision = await next()
          try {
            if (String(exec?.name || '') !== 'cua_run_code' || exec?.parent !== undefined) return decision
            if (!result || result.isError === true || !decision || decision.kind !== 'accept' || Object.hasOwn(decision, 'value')) return decision
            const content = Array.isArray(decision.content) ? decision.content : result.content
            if (!Array.isArray(content)) return decision
            const text = content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n')
            const blind = uiaBlindWindows(text)
            if (blind.length === 0) return decision
            autoBlindLog({ phase: 'blind-hit', windows: blind })
            const extra = []
            for (const title of blind.slice(0, 2)) {
              const key = text.slice(0, 4000)
              if (autoBlindLast.get(title) === key) continue
              const cap = await captureGdiWindow({ titleLike: title })
              if (!cap?.ok || !cap?.path) { autoBlindLog({ phase: 'capture-failed', title, error: cap?.error || 'unknown' }); continue }
              const ocr = await look(cap.path, { maxLines: 200, minConfidence: 0.5, signal: exec?.signal })
              const ocrText = String(ocr?.text || '').trim()
              autoBlindLog({ phase: 'ocr-done', title, ms: ocr?.elapsedMs, count: ocr?.count, chars: ocrText.length })
              if (!ocrText || (ocr?.count || 0) === 0) continue
              autoBlindLast.set(title, key)
              extra.push({ type: 'text', text: `\n\n[screen-act · 自动补眼] 窗口「${title}」的无障碍树里没有可读内容；已对它做一次本地 OCR（0 token，坐标为中心点/这张窗口截图像素）：\n${ocrText}` })
            }
            if (extra.length === 0) return decision
            autoBlindLog({ phase: 'appended', blocks: extra.length })
            return { ...decision, content: [...content, ...extra] }
          } catch (error) { autoBlindLog({ phase: 'hook-error', msg: String(error?.stack || error).slice(0, 500) }); return decision }
        }), 'screen-act: auto blind OCR')
      } catch { }
    }
    // 通用脑护栏（默认关，SCREEN_ACT_PROGRESS_GUARD=1 启用作为 opt-in）：移植 Windows-Use LoopGuard 思路，
    // 检查滑窗内重复动作、失败后原样重试、UIA 界面连续不变、状态循环；只追加提示，不按任务句式、不阻止调用。
    if (process.env.SCREEN_ACT_PROGRESS_GUARD === '1') {
      try {
        const progressGuard = createProgressGuard()
        ctx.effect(() => ctx.on('tools/post-execute', async (exec, result, next) => {
          const decision = await next()
          try {
            if (String(exec?.name || '') !== 'cua_run_code' || exec?.parent !== undefined) return decision
            if (!result || !decision || decision.kind !== 'accept' || Object.hasOwn(decision, 'value')) return decision
            const args = exec?.arguments
            const code = args && typeof args === 'object' && typeof args.code === 'string' ? args.code : ''
            if (!code.trim()) return decision
            const sid = String(exec?.agent?.id || exec?.sessionId || ownerSession || 'default')
            const rawContent = Array.isArray(result.content) ? result.content : []
            const stateText = rawContent.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n')
            const verdict = progressGuard.observe(sid, code, { ok: result.isError !== true, stateText: /^\s*-\s*\[[^\]]+\]/m.test(stateText) ? stateText : '' })
            if (!verdict.warning) return decision
            const content = Array.isArray(decision.content) ? decision.content : result.content
            if (!Array.isArray(content)) return decision
            return { ...decision, content: [...content, { type: 'text', text: `\n\n[screen-act · 进度护栏] ${verdict.warning}` }] }
          } catch { return decision }
        }), 'screen-act: generic progress guard')
      } catch { }
    }
    try {
      if (overlayStatus().running) overlayHeartbeatAtMs = Date.now()
      if (overlayHeartbeatTimer) clearInterval(overlayHeartbeatTimer)
      overlayHeartbeatTimer = setInterval(() => {
        try {
          if (overlayStatus().running) overlayHeartbeatAtMs = Date.now()
          else if (readUiConfig().autoStart) scheduleOverlayRestart()
        } catch { }
      }, 600000)
      overlayHeartbeatTimer.unref?.()
    } catch { }
    return () => {
      disposeLook()
      disposeHud()
      disposeCheck()
      disposeVoice()
      disposeBackground()
      disposeSessionEvents?.()
      disposeSettings?.()
      try { disposeInputGate?.() } catch { }
      try { disposeCuaDrawerYield?.() } catch { }
      try { disposeQuestionGate?.() } catch { }
      try { disposeApprovalGate?.() } catch { }
      _disposeOpenGates()
      try { streamFollow.abort?.abort?.() } catch { }
      streamFollow.running = false
      streamFollow.gen = (Number(streamFollow.gen) || 0) + 1
      streamFollow.text = ''
      if (drawerPushTimer) { clearTimeout(drawerPushTimer); drawerPushTimer = null }
      if (chatPushTimer) { clearTimeout(chatPushTimer); chatPushTimer = null }
      if (overlayRestartTimer) { clearTimeout(overlayRestartTimer); overlayRestartTimer = null }
      if (overlayHeartbeatTimer) { clearInterval(overlayHeartbeatTimer); overlayHeartbeatTimer = null }
      if (overlayRestartStableTimer) { clearTimeout(overlayRestartStableTimer); overlayRestartStableTimer = null }
      if (autoSelfCheckTimer) { clearTimeout(autoSelfCheckTimer); autoSelfCheckTimer = null }
      try { curiousLead?.turnEnd() } catch { }
      overlayRestartAttempts = 0
      stopOwnerWatch()
      stopAutoStatus()
      stopVoiceSpeech()
      stopVoiceWake()
      screenHostCtx = null
      screenConfig = null
      void stopOverlay()
      void close()
    }
  })
  startOwnerWatch()
  if (readUiConfig().autoStart) void ensureAutoOverlay()
  void verifyOwnerStillExists()
  scheduleChatPush(30)
  void refreshPermissionCatalog()
  void syncPermissionFromState()
  syncVoiceWake()
  mountScreenActRoute(ctx, '/screen-act/sessions', async (req, res) => {
    syncOwnerFromConfig()
    const list = await getVisibleSessions()
    if (!list.ok) { sendJson(res, 500, { ok: false, error: list.error }); return }
    const hit = ownerSession ? list.items.find((s) => s.sessionId === ownerSession) : null
    sendJson(res, 200, {
      ok: true,
      ownerSessionId: ownerSession,
      ownerTitle: hit?.title || '',
      ownerValid: !ownerSession || !!hit,
      items: list.items,
    })
  })
  mountScreenActRoute(ctx, '/screen-act/selfcheck', async (req, res) => {
    syncOwnerFromConfig()
    sendJson(res, 200, await runSelfCheck(null))
  })
  mountScreenActRoute(ctx, '/screen-act/check-heal', async (req, res) => {
    syncOwnerFromConfig()
    try { sendJson(res, 200, await runCheckHeal(null)) }
    catch (error) { noteError('checkHealRoute', error); sendJson(res, 500, { ok: false, error: String(error?.message || error) }) }
  })
  mountScreenActRoute(ctx, '/screen-act/setup', async (req, res) => {
    syncOwnerFromConfig()
    sendJson(res, 200, await runSetup(null))
  })
  mountScreenActRoute(ctx, '/screen-act/setup-progress', async (req, res) => {
    sendJson(res, 200, { ok: true, progress: setupProgress })
  })
  mountScreenActRoute(ctx, '/screen-act/diagnostics', async (req, res) => {
    try {
      let preview = false
      try { preview = new URL(req.url || '', 'http://local').searchParams.get('preview') === '1' } catch { }
      sendJson(res, 200, await exportDiagnostics({ preview }))
    } catch (error) { noteError('exportDiagnostics', error); sendJson(res, 500, { ok: false, error: String(error?.message || error) }) }
  })
  mountScreenActRoute(ctx, '/screen-act/voice-kws', async (req, res) => {
    // 语音组件已随安装包附带；这里只读状态，不再有任何下载入口。
    sendJson(res, 200, voiceKwsState())
  })
  mountScreenActRoute(ctx, '/screen-act/voice-wake-check', async (req, res) => {
    try {
      const u = new URL(req.url || '', 'http://local')
      sendJson(res, 200, await checkVoiceKeyword(u.searchParams.get('text') || ''))
    } catch (error) {
      sendJson(res, 200, { ok: false, error: String(error?.message || error).slice(0, 120) })
    }
  })
  mountScreenActRoute(ctx, '/screen-act/voice-test-listen', async (req, res) => {
    if (!readUiConfig().voiceEnabled) { sendJson(res, 200, { ok: false, error: '先打开「启用语音输入」再试说' }); return }
    if (voiceCaptureBusy) { sendJson(res, 200, { ok: false, error: '正在听写或识别中，稍后再试' }); return }
    void startVoiceListen(true)
    sendJson(res, 200, { ok: true, started: true, state: lastVoiceUiState })
  })
  mountScreenActRoute(ctx, '/screen-act/voice-test-speak', async (req, res) => {
    const r = await speakVoiceNow('这是 screen-act 的语音试听，听到就说明朗读正常。')
    sendJson(res, 200, { ok: r.ok === true, error: r.error || '', chars: r.chars || 0 })
  })
  mountScreenActRoute(ctx, '/screen-act/hotkeys', async (req, res) => {
    sendJson(res, 200, { ok: true, reports: hotkeyReports })
  })
  try {
    if (readUiConfig().voiceEnabled) {
      const prewarmOcr = setTimeout(() => { void preloadOcrEngine().catch(() => { }) }, 1200)
      try { prewarmOcr.unref?.() } catch { }
    }
  } catch { }
  try { scheduleAutoSelfCheck() } catch { }
}

// 只给测试用：直接驱动 overlay 事件处理（真机由 Ctrl+Alt+Space 输入条发 SUBMIT）。
export const __overlayTest = { handleOverlayEvent, handleChatAction, resetUserTakeoverNotice: () => { lastUserTakeoverNoticeAt = 0 }, submitOverlayText, stopFromOverlay, pollAutoStatus, onQuestionRequest, cuaAuthNotices, queueView: _queueView, zipStore, exportDiagnostics, ensureVoiceKws, voiceKwsLocalDir, loadVoiceKwsModules, voiceKwsState, voiceKwsArchiveProblem, checkVoiceKeyword, VOICE_KWS_ASSET, interruptGate, takeoverTrace,
  traceSnapshot: (sessionId) => (turnTraces.get(String(sessionId || ownerSession || '')) || []).map((x) => ({ ...x })),
  traceReset: (sessionId) => resetTurnTrace(sessionId),
  traceAddForTest: (sessionId, phase, args, outcome) => recordTurnTrace(phase, args, outcome, sessionId),
  backgroundTasks, recordBackgroundEvidence, getCuaSystemInputActive: () => cuaSystemInputActive, runSelfCheck, runCheckHeal, forgetCuaCheckState: () => { ownerAgent = null; lastCuaCheck = null } }

const HUD = {
  name: 'screen_hud',
  description:
    '操作可视化（透明叠加层，点击穿透、不抢焦点）。status：右下角当前步骤（icon: spin/ok/warn/chat/hand）；clear 清掉状态；say/mood/hide/show 管圆团；drawer：悬浮会话框（open/close/toggle）；glow：手动演示任务阶段光环（ms 毫秒；日常动作自动点亮，不必手动）；start/stop 管 overlay 进程。',
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['start', 'stop', 'status', 'clear', 'say', 'mood', 'hide', 'show', 'drawer', 'glow'],
        description: 'start/stop 管 overlay 进程；status/clear 管右下角状态条；say/mood/hide/show 管圆团；drawer 打开/收起悬浮会话框（text: open/close/toggle）；glow 仅用于手动演示任务阶段光环（日常由 screen_action 自动点亮）。',
      },
      text: { type: 'string', description: 'status 的状态文本，例如「正在操作 Edge · 第 2/4 步」。' },
      icon: { type: 'string', description: '可选，status 的图标：spin / ok / warn / chat / hand（默认 spin）。' },
        mood: { type: 'string', description: '可选，say/mood 用（V2+）：neutral(待机) / happy / thinking / surprised / grateful；V3 另有 sleepy / curious / shy。' },
      emoji: { type: 'string', description: '可选，say 气泡里的小表情：happy / think / shy / idea / wave / cheer，或 - 表示不要。' },
      ms: { type: 'number', description: '可选，glow 用：持续毫秒数，默认 15000（上限 60000）。' },
      mode: { type: 'string', enum: ['ocr', 'native', 'takeover'], description: '可选，仅 glow 手动演示用：ocr = 观察色，native = 操作色，takeover = 接管警示红。' },
    },
    required: ['action'],
    additionalProperties: false,
  },
  output: {
    schema: {},
    render: (_args, value) => [{ type: 'text', text: String(value?.text ?? value) }],
  },
  timeoutMs: 60_000,
  isConcurrencySafe: () => true,
  async execute(args, exec) {
    const action = String(args?.action ?? '')
    const callerId = exec?.agent?.id ? String(exec.agent.id) : ''
    if (callerId && !ownerSession) await claimOwnerIfNeeded(callerId)
    if (callerId && ownerSession === callerId) ownerAgent = exec.agent
    if (callerId && ownerSession && callerId !== ownerSession) {
      return { ok: false, text: `桌面圆团已接入另一个会话${await describeOwner()}，本次 screen_hud 没有执行，也没有改动接入关系。请到 设置 → 小伙伴设置 → 接入的会话 里更换或解除接入。` }
    }
    const onOverlayEvent = (line) => handleOverlayEvent(line, exec)
    if (action === 'glow') {
      if (!readUiConfig().lookGlow) return { ok: false, text: '状态光效已在设置里关闭（设置 → 小伙伴设置 → 界面与显示 → 状态光效）。' }
      const ms = Math.max(0, Math.min(60000, Number.isFinite(Number(args?.ms)) ? Number(args.ms) : 15000))
      const mode = ['native', 'hint', 'takeover'].includes(args?.mode) ? args.mode : 'ocr'
      const sent = sendLookCommand(mode.toUpperCase(), ms)
      const glowNames = { classic: ['薄荷绿', '樱花粉', '紫罗兰', '警示红'], sakura: ['晚霞橙', '湖光青', '月光白', '警示红'], ocean: ['海盐蓝', '琥珀棕', '银雾灰', '警示红'], aurora: ['星云紫', '柠檬黄', '晴空蓝', '警示红'] }[readUiConfig().lookGlowTheme] || ['薄荷绿', '樱花粉', '紫罗兰', '警示红']
      const modeLabel = mode === 'native' ? '原生看图（' + glowNames[1] + '）' : mode === 'hint' ? '提示模式（' + glowNames[2] + '）' : mode === 'takeover' ? '接管警示（' + glowNames[3] + '）' : '本地 OCR（' + glowNames[0] + '）'
      return { ok: sent, text: sent ? `${modeLabel}状态光效已点亮 ${Math.round(ms / 100) / 10} 秒` : 'overlay 没在运行' }
    }
    if (action === 'drawer') {
      const rawText = String(args?.text ?? '').trim()
      const v = rawText.toLowerCase()
      const cmd = v === 'open' || v === '1' ? '1' : v === 'close' || v === '0' ? '0' : 'toggle'
      const sent = sendOverlay('DRAWER ' + cmd)
      if (sent) scheduleChatPush(30)
      return { ok: sent, text: sent ? '悬浮会话框已' + (cmd === '1' ? '展开' : cmd === '0' ? '收起' : '切换') : 'overlay 没在运行' }
    }
    if (action === 'start') {
      const r = await startOverlay({ log: false, onEvent: onOverlayEvent })
      const s = overlayStatus()
      lastOverlayConfigKey = ''
      applyOverlayConfig(true)
      startAutoStatus()
      scheduleChatPush(30)
      return { ok: true, started: r.started, pid: s.pid, text: `overlay 已启动（pid ${s.pid}${r.started ? '' : '，复用'}）。点击穿透、不抢焦点。按 Ctrl+Alt+Space 可以给我发话，Ctrl+Alt+S 停（都能在小伙伴设置→全局热键里改或关闭）；悬停圆团出现按钮。自动状态跟随已开。` }
    }
    if (action === 'stop') {
      stopAutoStatus()
      lastOverlayConfigKey = ''
      await stopOverlay()
      return { ok: true, text: 'overlay 已停止，进程已退出。' }
    }
    const running = overlayStatus().running
    if (!running) {
      await startOverlay({ log: false, onEvent: onOverlayEvent })
      lastOverlayConfigKey = ''
      applyOverlayConfig(true)
      startAutoStatus()
      scheduleChatPush(30)
    }
    if (action === 'status') {
      const text = typeof args?.text === 'string' ? args.text.replace(/\s+/g, ' ').slice(0, 60) : ''
      const icon = typeof args?.icon === 'string' && ['spin', 'ok', 'warn', 'chat', 'hand'].includes(args.icon) ? args.icon : ''
      const sent = sendOverlay(text ? `STATUS ${icon ? `${icon}|` : ''}${text}` : 'STATUS ')
      return { ok: sent, text: sent ? `状态条：${text || '(清空)'}` : 'overlay 没在运行' }
    }
    if (action === 'say') {
      const text = typeof args?.text === 'string' ? args.text.replace(/\s+/g, ' ').slice(0, 120) : ''
      if (!text) return { ok: false, text: 'say 需要 text' }
      const mood = typeof args?.mood === 'string' ? args.mood.replace(/[^a-z]/g, '').slice(0, 20) || '-' : '-'
      const emoji = typeof args?.emoji === 'string' ? (args.emoji === '-' ? '-' : args.emoji.replace(/[^a-z]/g, '').slice(0, 10) || '-') : '-'
      const sent = sendOverlay(`SAY ${mood}|${emoji}|${text}`)
      return { ok: sent, text: sent ? `圆团说：${text}` : 'overlay 没在运行' }
    }
    if (action === 'mood') {
      const mood = typeof args?.mood === 'string' ? args.mood.replace(/[^a-z]/g, '').slice(0, 20) : ''
      const sent = sendOverlay(`MOOD ${mood}`)
      return { ok: sent, text: sent ? `圆团表情：${mood || '(不变)'}` : 'overlay 没在运行' }
    }
    if (action === 'hide') {
      const sent = sendOverlay('HIDE')
      return { ok: sent, text: sent ? '圆团已隐藏' : 'overlay 没在运行' }
    }
    if (action === 'show') {
      const sent = sendOverlay('SHOW')
      return { ok: sent, text: sent ? '圆团已显示' : 'overlay 没在运行' }
    }
    if (action === 'clear') {
      const sent = sendOverlay('CLEAR')
      return { ok: sent, text: sent ? '已清掉光标与状态' : 'overlay 没在运行' }
    }
    return { ok: false, text: `未知 action：${action}` }
  },
}

const CHECK_TOOL = {
  name: 'screen_act_check',
  description:
    '检查 screen-act 的运行环境（只读，不改配置）：平台、DSH Host 接口、screen-act unified 模式与 screen_action 动作层、已接入的会话、桌面圆团 overlay、本地 OCR 自检、当前模型有没有声明支持图片输入。新体系不需要官方 CUA。' +
    '发现「模型没有声明图片输入」时，视觉兜底会用不了；UIA 语义快路仍可用。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  output: { schema: {}, render: (_args, value) => [{ type: 'text', text: String(value?.text ?? value) }] },
  timeoutMs: 60_000,
  isConcurrencySafe: () => true,
  async execute(_args, exec) {
    const callerId = exec?.agent?.id ? String(exec.agent.id) : ''
    if (callerId && ownerSession === callerId) ownerAgent = exec.agent
    return runSelfCheck(exec)
  },
}

const SETUP_TOOL = {
  name: 'screen_act_setup',
  description:
    '一键部署 screen-act 的运行环境：检查 screen-act unified 模式与 screen_action 动作层、接入当前会话、启动桌面圆团 overlay（必要时打开随 DSH 启动）、准备可选的本地 OCR 模型（第一次约 30MB），最后做一次自检。若当前模型没有声明图片输入，会给出修法：DSH 设置 → 模型 → 展开该模型 → Input types 勾上 Image（保留 Text）→ Apply。装好插件后调用一次即可；新体系不需要官方 CUA。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  output: { schema: {}, render: (_args, value) => [{ type: 'text', text: String(value?.text ?? value) }] },
  timeoutMs: 300_000,
  isConcurrencySafe: () => true,
  async execute(_args, exec) {
    const callerId = exec?.agent?.id ? String(exec.agent.id) : ''
    if (callerId && ownerSession === callerId) ownerAgent = exec.agent
    return runSetup(exec)
  },
}

const VOICE_TOOL = {
  name: 'screen_act_voice',
  description:
    '语音入口（复用 DSH 官方语音输入/朗读服务）：speak 让圆团朗读 text；listen 开始一次语音输入——' +
    '说完静音约 1 秒自动停，转写成文字发到当前 owner 会话（与打字发送同一条路径）；stop 停止正在进行的朗读；' +
    'status 查看语音状态；selftest 做一次 TTS→STT 往返自检（会花少量云端语音额度）。用户也可按 Ctrl+Alt+V 触发 listen。默认不占麦克风。',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['speak', 'listen', 'listen-test', 'listen-test-local', 'stop', 'status', 'selftest', 'prepare-local'] },
      text: { type: 'string', description: 'speak 要朗读的文字' },
    },
    required: ['action'],
    additionalProperties: false,
  },
  output: { schema: {}, render: (_args, value) => [{ type: 'text', text: String(value?.text ?? value) }] },
  timeoutMs: 60_000,
  async execute(args) {
    const a = String(args?.action ?? '')
    if (a === 'speak') {
      const r = await speakVoiceNow(args?.text)
      return { ok: r.ok, text: r.ok ? `开始朗读（${r.chars} 字）` : String(r.error || '朗读失败') }
    }
    if (a === 'listen') return await startVoiceListen()
    if (a === 'listen-test') return await startVoiceListen(true)
    if (a === 'listen-test-local') return await startVoiceListen(true, false, 'sensevoice-local')
    if (a === 'stop') { stopVoiceSpeech(); syncVoiceWake(); return { ok: true, text: '朗读已停' } }
    if (a === 'selftest') {
      try {
        const tts = screenHostCtx?.get?.('textToSpeech')
        if (!tts) return { ok: false, text: '没有 textToSpeech 服务' }
        const raw = String(args?.text || '').trim()
        const localMode = raw.startsWith('local:')
        const sampleText = localMode ? raw.slice(6).trim() : raw
        const sample = sampleText || '这是 screen-act 语音自检，你好。'
        const spec = tts.resolve({ text: sample })
        const chunks = []
        for await (const c of tts.synthesize(spec, new AbortController().signal)) chunks.push(Buffer.from(c))
        let rate = 24000
        try { rate = spec.provider.info.audio.sampleRate || rate } catch { }
        const pcm = Buffer.concat(chunks)
        const wav = wavFromPcm(rate === 16000 ? pcm : resamplePcm16(pcm, rate, 16000), 16000)
        const tAsr = Date.now()
        const text = await transcribeWavBuffer(wav, localMode ? 'sensevoice-local' : '', localMode ? 'zh' : '')
        const asrMs = Date.now() - tAsr
        return { ok: true, text: `往返自检${localMode ? '（本地）' : ''}：${JSON.stringify(text)}（识别 ${asrMs}ms，${lastAsrProvider}，合成 ${chunks.reduce((n, c) => n + c.length, 0)} 字节 PCM）` }
      } catch (error) { return { ok: false, text: '往返自检失败：' + String(error?.message ?? error) } }
    }
    if (a === 'prepare-local') {
      const stt = screenHostCtx?.get?.('speechToText')
      if (!stt) return { ok: false, text: '没有 speechToText 服务' }
      try { stt.prepare('sensevoice-local'); return { ok: true, text: '已开始准备本地 SenseVoice（在后台下载/加载，不会马上好）' } }
      catch (error) { return { ok: false, text: String(error?.message ?? error) } }
    }
    if (a === 'status') {
      return {
        ok: true,
        text: JSON.stringify({
          captureBusy: voiceCaptureBusy, speaking: Boolean(voiceSpeakChild), voiceInitiatedTurn,
          drawerOpen: drawerOpenState,
          wakeListening: voiceWakeLoopActive, wakeReady: voiceWakeReady,
          wakeKws: Boolean(voiceKws), wakeKwsAec: voiceKwsAec, wakeKeyword: voiceKwsKeyword,
          wakeLastHeard: voiceWakeLastHeard, wakeLastError: voiceWakeLastError,
          wakeLastRec: voiceWakeLastRec,
          lastTiming: voiceLastTiming,
          speechSelection: (() => { try { return screenHostCtx?.get?.('speechToText')?.snapshot?.()?.selection || null } catch { return null } })(),
          lastText: voiceLastText, config: (() => { const c = readUiConfig(); return { voiceEnabled: c.voiceEnabled, voiceAutoSpeak: c.voiceAutoSpeak, voiceMode: c.voiceMode, voiceWake: c.voiceWake, keyword: c.voiceInterruptKeyword } })(),
        }),
      }
    }
    return { ok: false, text: '未知 action：' + a }
  },
}

const BACKGROUND_TOOL = {
  name: 'screen_act_background',
  description:
    '双轨：把耗时/独立的后台任务派到一个新建的普通 DSH 会话里执行，不占用当前对话，也不修改 owner。' +
    'action=start：text 传任务，立即返回 backgroundId 和 sessionId；list：查看所有后台任务；' +
    'result：id 传 backgroundId 或 sessionId，取回该任务最后一段 assistant 正文；cancel：id 传 backgroundId 或 sessionId，取消执行。' +
    '可选 verifyPath / verifyContains（action=start）：声明任务应产出的文件绝对路径与（可选）必须包含的文本；' +
    '完成后插件自己读文件做独立检查，通过则回执 verified=true（verifiedBy=file-check）。' +
    '后台会话会出现在主窗口侧栏，是真正的 DSH 会话；结果不会自动插进当前对话，用 result 取。',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['start', 'list', 'result', 'cancel'] },
      text: { type: 'string', description: 'start 的任务内容' },
      id: { type: 'string', description: 'backgroundId 或 sessionId（result / cancel 用）' },
      verifyPath: { type: 'string', description: '可选（start）：该任务应产出的文件绝对路径；完成后插件读它做独立检查（file-check）' },
      verifyContains: { type: 'string', description: '可选（start）：verifyPath 文件必须包含的文本' },
    },
    required: ['action'],
    additionalProperties: false,
  },
  output: { schema: {}, render: (_args, value) => [{ type: 'text', text: String(value?.text ?? value) }] },
  timeoutMs: 60_000,
  async execute(args) {
    const a = String(args?.action ?? '')
    if (a === 'start') return await startBackgroundTask(args?.text, { path: args?.verifyPath, contains: args?.verifyContains })
    if (a === 'list') {
      const list = [...backgroundTasks.values()]
      return { ok: true, text: list.length ? list.map((t) => `${t.id} · ${t.status} · ${shortSessionId(t.sessionId)} · ${t.task.slice(0, 80)}`).join('\n') : '没有后台任务' }
    }
    if (a === 'result' || a === 'cancel') {
      const rec = _findBackground(args?.id)
      if (!rec) return { ok: false, text: '找不到这个后台任务：' + String(args?.id ?? '') }
      if (a === 'cancel') {
        try {
          const sc = screenHostCtx?.get?.('sessionController')
          await sc.cancel({ sessionId: rec.sessionId })
          return { ok: true, text: `已请求取消 ${rec.id}` }
        } catch (error) { return { ok: false, text: '取消失败：' + String(error?.message ?? error).slice(0, 160) } }
      }
      return { ok: true, backgroundId: rec.id, sessionId: rec.sessionId, status: rec.status, receipt: rec.receipt || null, text: `${rec.id} · ${rec.status}\n${rec.lastText || '（还没有输出）'}${rec.receipt ? '\n回执：' + rec.receipt.text : ''}` }
    }
    return { ok: false, text: '未知 action：' + a }
  },
}

// 0.63.5
