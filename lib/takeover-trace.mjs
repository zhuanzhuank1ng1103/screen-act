/**
 * T03 拆分验收的计时收集器（只做观测，不参与 stopGraceMs / cancel 决策）。
 *
 * 时钟：host 内 t_latch/t_feedback/t_cancel/t_abort 用 process.hrtime.bigint()（同一单调时钟，ns）。
 * overlay 的 C# 低级钩子在首个真实物理输入时取 Stopwatch.GetTimestamp()（QPC ticks）并随 REAL_INPUT 行发来；
 * 这里转成 ns 后，用「到达 host 时的 hrtime - qpcNs」的最小值做跨进程对齐（取最小延迟的样本），
 * 再把 QPC 的 ns 加上偏移映射到 host 时钟。**不使用 Date.now() 墙上时间相减**。
 * 输出：只有显式设置环境变量 SCREEN_ACT_T03_TRACE 才写 JSONL；默认只留在内存。
 */
import { appendFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 真机采集器读取的默认位置；运行中的 host 只有显式设置 SCREEN_ACT_T03_TRACE 才落盘，避免日常输入日志无限增长。
export const DEFAULT_TRACE_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'bench', 'e2e', 'results', 't03-live-trace.jsonl')
export function traceFile() { return process.env.SCREEN_ACT_T03_TRACE || '' }

let lastInput = null        // { qpcNs, atHostNs }
let minOffset = null        // hostNs - qpcNs 的最小观测（往返延迟下界）
let active = null
let seq = 0
let traceIdSeq = 0
const records = []
let synthetic = false
let lastInputWallMs = null
let lastLatchWallMs = null

const ns = () => Number(process.hrtime.bigint())

export function noteRealInput(qpcTicks, freq) {
  const q = Number(qpcTicks), f = Number(freq)
  if (!(q > 0) || !(f > 0)) return
  const qpcNs = q * 1e9 / f
  const at = ns()
  const off = at - qpcNs
  if (minOffset === null || off < minOffset) minOffset = off
  lastInput = { qpcNs, atHostNs: at, offsetNs: minOffset }
  lastInputWallMs = Date.now()
  const file = traceFile()
  if (file) {
    try {
      appendFileSync(file, JSON.stringify({ kind: 'qpc-sample', synthetic, qpc: q, freq: f, qpcNs: Math.round(qpcNs), hostRecvNs: at, rawOffsetNs: Math.round(off), minOffsetNs: Math.round(minOffset) }) + '\n')
    } catch { }
  }
}

export function tInputHostNs() {
  if (!lastInput || minOffset === null) return null
  return Math.round(lastInput.qpcNs + minOffset)
}

export function latch(sessionId, reason, path = 'overlay-input') {
  if (active) return active
  active = {
    seq: ++seq,
    traceId: 't03-' + Date.now().toString(36) + '-' + (++traceIdSeq),
    sessionId: String(sessionId || ''),
    reason: String(reason || ''),
    path: String(path || ''),
    tInputNs: tInputHostNs(),
    tHostRecvNs: lastInput ? lastInput.atHostNs : null,
    tLatchNs: ns(),
    tFeedbackNs: null,
    tCancelNs: null,
    tAbortNs: null,
    abortKind: '',
    cuaAfterLatch: 0,
    synthetic,
  }
  lastLatchWallMs = Date.now()
  return active
}

export function feedback() { if (active && active.tFeedbackNs === null) active.tFeedbackNs = ns() }
export function cancel() { if (active && active.tCancelNs === null) active.tCancelNs = ns() }
export function abort(kind) {
  if (!active || active.tAbortNs !== null) return
  active.tAbortNs = ns()
  active.abortKind = String(kind || '')
  finalize()
}
/** 闩锁之后真正开始执行（tools/execute 里）的 cua_run_code 数；pre-execute 被 deny 的不算执行。 */
export function cuaStarted() { if (active) active.cuaAfterLatch++ }
export function current() { return active }
export function reset() { active = null }

function finalize() {
  const a = active
  if (!a) return
  const rec = {
    kind: 't03-takeover-trace',
    seq: a.seq,
    traceId: a.traceId,
    sessionId: a.sessionId,
    reason: a.reason,
    tInputNs: a.tInputNs,
    tHostRecvNs: a.tHostRecvNs,
    tLatchNs: a.tLatchNs,
    tFeedbackNs: a.tFeedbackNs,
    tCancelNs: a.tCancelNs,
    tAbortNs: a.tAbortNs,
    abortKind: a.abortKind,
    cuaAfterLatch: a.cuaAfterLatch,
    synthetic: a.synthetic === true,
    path: a.path,
    latchMinusInputMs: a.tInputNs === null ? null : Math.round((a.tLatchNs - a.tInputNs) / 1e5) / 10,
    ipcMinusInputMs: a.tInputNs === null || a.tHostRecvNs === null ? null : Math.round((a.tHostRecvNs - a.tInputNs) / 1e5) / 10,
    latchMinusHostRecvMs: a.tHostRecvNs === null ? null : Math.round((a.tLatchNs - a.tHostRecvNs) / 1e5) / 10,
    feedbackMinusInputMs: a.tInputNs === null || a.tFeedbackNs === null ? null : Math.round((a.tFeedbackNs - a.tInputNs) / 1e5) / 10,
    abortMinusCancelMs: a.tCancelNs === null || a.tAbortNs === null ? null : Math.round((a.tAbortNs - a.tCancelNs) / 1e5) / 10,
  }
  records.push(rec)
  const file = traceFile()
  if (file) { try { appendFileSync(file, JSON.stringify(rec) + '\n') } catch { } }
  // 关键：完成一条后必须释放 active，否则同进程后续的 latch() 会拿到旧 record，
  // abort() 因 tAbortNs 已填而直接返回 → 每次重启只能记录第一条，之后全丢。
  if (active === a) active = null
}

export function snapshot() { return records.slice() }
export function resetAll() { active = null; lastInput = null; minOffset = null; seq = 0; records.length = 0; lastInputWallMs = null; lastLatchWallMs = null }
export function setSynthetic(v) { synthetic = !!v }

/** 只读状态摘要（screen_act_check 用，不含用户输入内容）。 */
export function status() {
  return {
    lastInputAt: lastInputWallMs ? new Date(lastInputWallMs).toISOString() : null,
    lastInputAgeMs: lastInputWallMs ? Date.now() - lastInputWallMs : null,
    lastLatchAt: lastLatchWallMs ? new Date(lastLatchWallMs).toISOString() : null,
    hasActiveTrace: !!active,
    traces: records.length,
    lastTrace: records.length ? records[records.length - 1] : null,
  }
}

let lastSkipAt = 0
/** v<600 但触发条件没满足时的限频诊断（1 秒最多一条，写同一 JSONL）。 */
export function skip(info) {
  const now = Date.now()
  if (now - lastSkipAt < 1000) return
  lastSkipAt = now
  const file = traceFile()
  try { appendFileSync(file, JSON.stringify({ kind: 't03-skip', ts: now, synthetic, ...info }) + '\n') } catch { }
}

/** 诊断：turn/end aborted 时发现仍处于闩锁但当前没有可对应的 trace → 单独记一条，别让这种事静默消失。 */
export function orphanAbort(info) {
  const file = traceFile()
  try { appendFileSync(file, JSON.stringify({ kind: 't03-orphan-abort', ts: Date.now(), synthetic, ...info }) + '\n') } catch { }
}
