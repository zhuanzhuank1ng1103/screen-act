/**
 * DSH 会话日志 → 每轮（turn）的评测记录。
 *
 * 数据来源：`<DSH 数据根>/sessions/<workspace>/session-<id>/session.v4.jsonl.zstd`
 * （也接受已解压的 .jsonl）。读的是 DSH 自己的事件流，不是屏幕录像：
 *   turn/start, user/message, assistant/message(usage), tool/call, tool/result, turn/end
 *
 * 能可靠推出来的：
 *   durationMs、firstFeedbackMs、firstAssistantMs、firstToolCallMs、firstCuaCallMs、
 *   modelCalls、toolCalls、cuaCalls、inputTokens、outputTokens、cacheReadTokens、
 *   toolErrors、retries、imageBlocks、imageBytes、outcome。
 * 推不出来的（必须由端到端 runner 独立测量，这里写 null，不猜）：
 *   success（任务是否真正完成）、firstActionMs（CUA 动作被 ack 的时刻）、
 *   verifiedMs（独立校验器看到预期状态）、
 *   peakWorkingSetMb（进程内存）。语音相关的 t_speech_end 也不在会话日志里。
 */
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import * as zlib from 'node:zlib'

export async function readSessionEvents(file) {
  const lower = String(file).toLowerCase()
  let input = createReadStream(file)
  if (lower.endsWith('.zstd') || lower.endsWith('.zst')) {
    if (typeof zlib.createZstdDecompress !== 'function') {
      throw new Error('当前 Node 没有 zstd（需要 Node 22.15+ / 24+）；请先解压成 .jsonl')
    }
    input = input.pipe(zlib.createZstdDecompress())
  }
  const rl = createInterface({ input, crlfDelay: Infinity })
  const events = []
  for await (const line of rl) {
    const t = line.trim()
    if (!t) continue
    try { events.push(JSON.parse(t)) } catch { /* 坏行跳过：日志读取不能因为一行中断 */ }
  }
  return events
}

function delta(from, to) {
  if (typeof from !== 'number' || typeof to !== 'number') return null
  return Math.max(0, to - from)
}

function eachImageBlock(message, onBlock) {
  const c = message?.content
  if (!Array.isArray(c)) return
  for (const b of c) {
    if (b && b.type === 'image' && b.attachment && typeof b.attachment === 'object') {
      onBlock(Number(b.attachment.bytes) || 0)
    }
  }
}

/**
 * 把一个会话的事件数组切成每轮记录。
 * @param {any[]} events
 * @param {{sessionId?: string}} [options]
 */
export function deriveTurns(events, options = {}) {
  const list = Array.isArray(events) ? events : []
  const buckets = new Map()
  const order = []
  let cur = null

  const bucket = (turn) => {
    if (!buckets.has(turn)) {
      buckets.set(turn, {
        turn, startAt: null, endAt: null, outcome: null,
        userAt: null, userText: '',
        firstAssistantAt: null, assistantCount: 0,
        firstToolAt: null, toolCallCount: 0,
        cuaCalls: 0, firstCuaAt: null,
        inputTokens: 0, outputTokens: 0, cacheReadTokens: 0,
        toolErrors: 0, retries: 0, pendingToolKeys: new Map(), errorToolKeys: new Set(), imageBlocks: 0, imageBytes: 0,
        tools: {},
      })
      order.push(turn)
    }
    return buckets.get(turn)
  }

  for (const e of list) {
    if (!e || typeof e !== 'object') continue
    const type = String(e.type || '')
    if (type === 'turn/start') {
      const tn = e.data && e.data.turn !== undefined ? e.data.turn : `turn-${order.length + 1}`
      cur = bucket(tn)
      cur.startAt = Number(e.time) || null
      continue
    }
    if (!cur) continue
    const t = Number(e.time)
    if (type === 'user/message') {
      const src = e.data?.source?.kind
      // 普通会话的输入是 source.kind='user'；subagent 会话的输入是 'agent-message'（来自父 agent）。
      if ((src === 'user' || src === 'agent-message') && cur.userAt === null) {
        cur.userAt = Number.isFinite(t) ? t : null
        const text = Array.isArray(e.data?.content)
          ? e.data.content.filter((b) => b && b.type === 'text').map((b) => String(b.text ?? '')).join('\n').trim()
          : String(e.data?.content ?? e.data?.text ?? '').trim()
        cur.userText = text.replace(/\s+/g, ' ').slice(0, 160)
      }
      eachImageBlock(e.data, (bytes) => { cur.imageBlocks++; cur.imageBytes += bytes })
    } else if (type === 'assistant/message') {
      cur.assistantCount++
      if (cur.firstAssistantAt === null && Number.isFinite(t)) cur.firstAssistantAt = t
      const u = e.data?.usage
      if (u) {
        cur.inputTokens += Number(u.inputTokens) || 0
        cur.outputTokens += Number(u.outputTokens) || 0
        cur.cacheReadTokens += Number(u.cacheReadTokens) || 0
      }
      eachImageBlock(e.data?.message, (bytes) => { cur.imageBlocks++; cur.imageBytes += bytes })
    } else if (type === 'tool/call') {
      const name = String(e.data?.name || 'unknown')
      const callId = String(e.data?.callId || '')
      const toolKey = name + '\u0000' + String(e.data?.arguments ?? '')
      cur.toolCallCount++
      cur.tools[name] = (cur.tools[name] || 0) + 1
      if (callId) cur.pendingToolKeys.set(callId, toolKey)
      // 重试定义：同一 turn 内，上一个同名+同参数的 tool/call 得到 isError 之后，再次发出同样调用。
      if (cur.errorToolKeys.has(toolKey)) cur.retries++
      if (cur.firstToolAt === null && Number.isFinite(t)) cur.firstToolAt = t
      if (name === 'cua_run_code') {
        cur.cuaCalls++
        if (cur.firstCuaAt === null && Number.isFinite(t)) cur.firstCuaAt = t
      }
    } else if (type === 'tool/result') {
      if (e.data?.message?.isError === true) {
        cur.toolErrors++
        const callId = String(e.data?.message?.toolCallId || e.data?.callId || '')
        const toolKey = cur.pendingToolKeys.get(callId)
        if (toolKey) cur.errorToolKeys.add(toolKey)
      }
      eachImageBlock(e.data?.message, (bytes) => { cur.imageBlocks++; cur.imageBytes += bytes })
    } else if (type === 'turn/end') {
      cur.endAt = Number.isFinite(t) ? t : null
      cur.outcome = String(e.data?.reason?.kind || '') || null
      cur = null
    }
  }

  const records = []
  for (const turn of order) {
    const b = buckets.get(turn)
    const feedbackAt = [b.firstAssistantAt, b.firstToolAt].filter((v) => typeof v === 'number')
    records.push({
      source: 'dsh-session',
      sessionId: options.sessionId ?? null,
      turn: b.turn,
      task: b.userText || `turn ${b.turn}`,
      outcome: b.outcome,
      success: null,
      durationMs: delta(b.startAt, b.endAt),
      firstFeedbackMs: feedbackAt.length ? delta(b.userAt, Math.min(...feedbackAt)) : null,
      firstAssistantMs: delta(b.userAt, b.firstAssistantAt),
      firstToolCallMs: delta(b.userAt, b.firstToolAt),
      firstCuaCallMs: delta(b.userAt, b.firstCuaAt),
      firstActionMs: null,
      verifiedMs: null,
      modelCalls: b.assistantCount,
      toolCalls: b.toolCallCount,
      cuaCalls: b.cuaCalls,
      inputTokens: b.inputTokens,
      outputTokens: b.outputTokens,
      cacheReadTokens: b.cacheReadTokens,
      toolErrors: b.toolErrors,
      retries: b.retries,
      imageBlocks: b.imageBlocks,
      imageBytes: b.imageBytes,
      tools: b.tools,
    })
  }
  return records
}
