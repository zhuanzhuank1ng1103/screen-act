/**
 * 统一评测的统计纯函数。
 *
 * 定义（写死，别在不同报告里换口径）：
 *  - percentile: nearest-rank。把有限数值升序排列，第 ceil(p/100 * n) 个（1-based）。
 *  - p50 即中位数（nearest-rank），p95 是「至少 95% 的样本不超过它」的那个样本。
 *  - 缺失（null / undefined / 非有限数）不参与该指标，n 为该指标的可用样本数。
 *  - success 只有明确 true / false 才参与成功率；null 表示「这一步没有独立校验」。
 */

export const RUN_METRICS = [
  'durationMs',          // 任务开始 → 结束（由 runner 定义 t0 / t_end）
  'firstFeedbackMs',     // 请求 → 首个有效反馈（文本或响应性的工具调用）
  'firstActionMs',       // 请求 → 首个真实动作被官方 CUA 确认（ack）
  'verifiedMs',          // 请求 → 独立校验器看到预期状态
  'modelCalls',          // 模型调用次数（assistant/message 条数）
  'toolCalls',           // 工具调用次数
  'cuaCalls',            // cua_run_code 调用次数
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'toolErrors',          // 工具返回 isError 的次数
  'retries',             // 有独立记录的「同一动作重试」次数；推不出来的写 null，不补 0
  'imageBlocks',         // 消息里带 attachment 的 image 块数量
  'imageBytes',          // 上述 block 的 attachment.bytes 之和
  'peakWorkingSetMb',    // 测试期间采样的最大 Working Set
  'cpuSeconds',          // 测试期间最后一次采样的该进程累计 CPU 秒（不含子进程）
  'peakTreeWorkingSetMb', // root+后代进程树的最大 WorkingSet 之和（CIM，每 1000ms）
  'treeCpuSeconds',       // 上述进程树最后一次采样的 CPU 秒（Kernel+User）
  // 语音计时接口（保留字段；本轮 headless runner 用文本 prompt，没有真实语音采集 → 全都是 null / 未测量）
  'speechEndToFirstFeedbackMs', // t_speech_end → 首个有效反馈（文本或响应的工具调用）
  'speechEndToFirstActionMs',   // t_speech_end → 首个真实动作被 CUA ack
]

export function percentile(values, p) {
  if (!(p >= 0 && p <= 100)) throw new RangeError('p 必须在 0..100')
  const nums = (Array.isArray(values) ? values : [])
    .filter((v) => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b)
  if (nums.length === 0) return null
  const rank = Math.max(1, Math.ceil((p / 100) * nums.length))
  return nums[Math.min(nums.length, rank) - 1]
}

export function summarize(values) {
  const nums = (Array.isArray(values) ? values : [])
    .filter((v) => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b)
  const n = nums.length
  if (n === 0) return { n: 0, p50: null, p95: null, min: null, max: null, mean: null }
  const sum = nums.reduce((s, v) => s + v, 0)
  return {
    n,
    p50: percentile(nums, 50),
    p95: percentile(nums, 95),
    min: nums[0],
    max: nums[n - 1],
    mean: Math.round((sum / n) * 1000) / 1000,
  }
}

function groupSummary(runs) {
  const metrics = {}
  for (const k of RUN_METRICS) metrics[k] = summarize(runs.map((r) => r?.[k]))
  if (runs.some((r) => r && r.success !== undefined && typeof r.success !== 'boolean' && r.success !== null)) {
    throw new TypeError('success 必须是 boolean 或 null')
  }
  const decided = runs.filter((r) => r && typeof r.success === 'boolean')
  const ok = decided.filter((r) => r.success === true).length
  return {
    n: runs.length,
    success: { n: decided.length, ok, rate: decided.length ? Math.round((ok / decided.length) * 10000) / 10000 : null },
    metrics,
  }
}

/**
 * 汇总一次评测的多条 run 记录。
 * 每条记录至少是对象；`success` 必须是 boolean/null（缺省视为 null）。
 */
export function summarizeRuns(runs) {
  if (!Array.isArray(runs)) throw new TypeError('runs 必须是数组')
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i]
    if (!r || typeof r !== 'object') throw new TypeError(`runs[${i}] 不是对象`)
    if (r.success !== undefined && r.success !== null && typeof r.success !== 'boolean') {
      throw new TypeError(`runs[${i}].success 必须是 boolean 或 null`)
    }
  }
  const out = groupSummary(runs)
  const tasks = [...new Set(runs.map((r) => String(r.task ?? 'unknown')))]
  const byTask = {}
  for (const t of tasks) {
    byTask[t] = groupSummary(runs.filter((r) => String(r.task ?? 'unknown') === t))
  }
  return { ...out, byTask }
}

const pct = (v) => (v === null || v === undefined ? '-' : String(v))

/** 把 summarizeRuns 的结果排成 Markdown 表（便于贴进 BENCHMARK.md / 交付说明）。 */
export function formatSummary(summary, options = {}) {
  if (!summary || !summary.metrics) throw new TypeError('summary 不合法')
  const metrics = options.metrics ?? ['durationMs', 'firstFeedbackMs', 'firstActionMs', 'verifiedMs', 'modelCalls', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'toolCalls', 'retries', 'toolErrors']
  const lines = []
  lines.push(`n = ${summary.n} · success = ${pct(summary.success.rate)}（${summary.success.ok}/${summary.success.n} 有判定的）`)
  lines.push('| 指标 | n | p50 | p95 | min | max | mean |')
  lines.push('|---|---:|---:|---:|---:|---:|---:|')
  for (const k of metrics) {
    const s = summary.metrics[k]
    if (!s || s.n === 0) continue
    lines.push(`| ${k} | ${s.n} | ${pct(s.p50)} | ${pct(s.p95)} | ${pct(s.min)} | ${pct(s.max)} | ${pct(s.mean)} |`)
  }
  return lines.join('\n')
}
