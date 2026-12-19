#!/usr/bin/env node
/**
 * 把一次 DSH 会话的某个 turn + 外部独立判定 → 一条可进 stats 的 run 记录。
 *
 * 为什么需要它：会话日志能算出时间/token/调用数，但 `success`、`firstActionMs`、
 * `verifiedMs`、`retries` 只能来自**独立校验器**（文件字节、窗口状态、CUA ack 记录…），
 * 不能由模型自述或日志里的 turn/end completed 推出来。本脚本把这两半合起来。
 *
 * 用法：
 *   node bench/e2e/record-from-session.mjs --session <session.v4.jsonl.zstd> --turn 1 \
 *     --task read-dialog --success true --verified-by "file bytes == ..." \
 *     [--verified-ms 1234] [--first-action-ms 567] [--retries 0] [--out runs.jsonl]
 *
 * --success 只接受 true / false / unknown；要给 true/false 必须带 --verified-by 说明是谁校验的。
 */
import { appendFile, readFile } from 'node:fs/promises'
import { readSessionEvents, deriveTurns } from './session-log.mjs'
import { summarizeRuns, formatSummary } from './stats.mjs'

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name)
  return i < 0 ? fallback : process.argv[i + 1]
}

/**
 * @param {any} turn  deriveTurns 的一条记录
 * @param {{success?: boolean|null, verifiedBy?: string, verifiedMs?: number|null, firstActionMs?: number|null, retries?: number|null}} verdict
 */
export function buildTrialRecord(turn, verdict = {}) {
  if (!turn || typeof turn !== 'object') throw new TypeError('turn 记录不合法')
  const success = verdict.success === undefined ? null : verdict.success
  if (success !== null && typeof success !== 'boolean') throw new TypeError('success 只能是 boolean 或 null')
  if (success !== null && !String(verdict.verifiedBy ?? '').trim()) {
    throw new Error('给 success=true/false 必须附 --verified-by（独立校验器/依据）')
  }
  return {
    ...turn,
    kind: 'trial',
    success,
    ...(verdict.verifiedBy ? { verifiedBy: String(verdict.verifiedBy) } : {}),
    verifiedMs: verdict.verifiedMs ?? turn.verifiedMs ?? null,
    firstActionMs: verdict.firstActionMs ?? turn.firstActionMs ?? null,
    retries: verdict.retries ?? turn.retries ?? null,
  }
}

const isMain = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/bench/e2e/record-from-session.mjs')
if (isMain) {
  const file = arg('session', '')
  if (!file) { console.error('需要 --session <session.v4.jsonl(.zstd)>'); process.exit(2) }
  const events = await readSessionEvents(file)
  const turns = deriveTurns(events, { sessionId: file })
  const wantTurn = arg('turn', '')
  const turn = wantTurn ? turns.find((t) => String(t.turn) === String(wantTurn)) : turns[turns.length - 1]
  if (!turn) { console.error('没找到 turn ' + wantTurn + '；文件里有：' + turns.map((t) => t.turn).join(', ')); process.exit(2) }

  const rawSuccess = String(arg('success', 'unknown')).toLowerCase()
  const success = rawSuccess === 'true' ? true : rawSuccess === 'false' ? false : null
  const numOrNull = (v) => (v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null))
  const rec = buildTrialRecord(turn, {
    success,
    verifiedBy: arg('verified-by', ''),
    verifiedMs: numOrNull(arg('verified-ms', '')),
    firstActionMs: numOrNull(arg('first-action-ms', '')),
    retries: numOrNull(arg('retries', '')),
  })
  rec.task = arg('task', rec.task || 'turn ' + rec.turn)
  if (arg('note', '')) rec.note = String(arg('note', ''))

  const out = arg('out', '')
  if (out) {
    let exists = true
    try { await readFile(out); } catch { exists = false }
    await appendFile(out, JSON.stringify(rec) + '\n')
    console.log('追加到 ' + out + (exists ? '' : '（新文件）'))
  } else {
    console.log(JSON.stringify(rec))
  }
  console.log(formatSummary(summarizeRuns([rec])))
}
