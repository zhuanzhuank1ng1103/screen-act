/**
 * 识屏+自动化操作 · 本地 OCR / 差分模块
 *
 * 用 RapidOCR（rapidocr-node + onnxruntime-node）识别一张 CUA 截图，
 * 返回「文字 + 中心点像素坐标」。引擎只在第一次调用时加载，之后复用。
 * 不联网（模型首次由 rapidocr-node 下载并缓存），不截屏，不发送输入。
 *
 * lookDelta 在同一个 stateKey 下对比前后两张截图：
 *  - 没变化 → 直接一句话，不跑 OCR
 *  - 变化小 → 只 OCR 变化区（使用 sharp 在本地做灰度块差分）
 *  - 变化太大 / 尺寸变了 → 整屏重读
 */
import { stat, readdir } from 'node:fs/promises'
import { mkdir } from 'node:fs/promises'
import { tmpdir, cpus, homedir } from 'node:os'
import { join as joinPath } from 'node:path'

// OCR 的 onnxruntime 引擎是进程级原生资源：插件 HMR/重载会重建模块作用域，若把 Promise 只放在模块里，
// 每次重载都会尝试再创建/加载 onnxruntime，几次后 Windows 上会报 “The operating system cannot run %1”。
// 把它挂在 globalThis 上跨模块重载复用，并在插件 dispose 时不清掉（只清纯 JS 的截图缓存）。
const OCR_ENGINE_KEY = '__screenActOcrEngine_v1'
let sharpPromise
let serial = Promise.resolve()

/** 串行执行识别：共用一个引擎实例，避免并发争抢 onnxruntime session。 */
function enqueue(task) {
  const run = serial.then(task, task)
  serial = run.then(() => undefined, () => undefined)
  return run
}

async function getEngine() {
  let pending = globalThis[OCR_ENGINE_KEY]
  if (!pending) {
    pending = (async () => {
      const mod = await import('rapidocr-node')
      // 实测（32 核机器，2560 整屏）：默认 2900ms → intraOpNumThreads=8 时 1883ms，行数不变。
      // 线程太多反而变慢（32 线程 4074ms）。默认取 min(8, 核数)，可用 SCREEN_ACT_OCR_THREADS 覆盖。
      const cores = cpus().length || 4
      const envThreads = Number(process.env.SCREEN_ACT_OCR_THREADS)
      const threads = Number.isFinite(envThreads) && envThreads > 0
        ? Math.floor(envThreads)
        : Math.max(2, Math.min(8, cores))
      return await mod.RapidOCR.create({ intraOpNumThreads: threads })
    })().catch((error) => {
      if (globalThis[OCR_ENGINE_KEY] === pending) globalThis[OCR_ENGINE_KEY] = undefined
      throw error
    })
    globalThis[OCR_ENGINE_KEY] = pending
  }
  return pending
}

/**
 * 预加载 OCR 引擎。Windows 上 voice-kws 自带的 sherpa-onnx 也有一个 onnxruntime.dll，
 * 如果它先被加载，RapidOCR 的 onnxruntime-node 再加载就会报
 * "The operating system cannot run %1." —— 所以语音组件加载前要先确保本引擎已初始化。
 * 走 globalThis 缓存，同一个进程里重复调用没有额外开销。
 */
export async function preloadOcrEngine() {
  await getEngine()
}

async function getSharp() {
  if (!sharpPromise) {
    sharpPromise = import('sharp').then((m) => m.default).catch((error) => {
      sharpPromise = undefined
      throw error
    })
  }
  return sharpPromise
}

const cache = new Map()
const CACHE_MAX = 12
const screenState = new Map() // stateKey -> { shot, width, height }
const MAX_CHANGED_RATIO = 0.30
const MAX_CHANGED_REGIONS = 24
// 增量只接「很小」的变化：多场景 A/B 测到 areaRatio ≈0.05（dialog）与 0.022（盖住一块文字）
// 时区域 OCR 的切分/检测与全屏不同，add/rem 计数对不上；0.02 以下（加字等）才用增量，其他回退全屏。
const INCREMENTAL_MAX_AREA_RATIO = 0.02

function cacheGet(key) {
  const hit = cache.get(key)
  if (hit === undefined) return undefined
  cache.delete(key)
  cache.set(key, hit)
  return hit
}
function cacheSet(key, value) {
  cache.set(key, value)
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
}

function toPoint(p) {
  if (Array.isArray(p)) return { x: Number(p[0]), y: Number(p[1]) }
  return { x: Number(p.x), y: Number(p.y) }
}

function centerOf(box) {
  let sx = 0
  let sy = 0
  for (const raw of box) {
    const p = toPoint(raw)
    sx += p.x
    sy += p.y
  }
  return { x: Math.round(sx / box.length), y: Math.round(sy / box.length) }
}

function asLines(result, offsetX, offsetY) {
  const lines = []
  if (result?.type !== 'ocr' || !Array.isArray(result.lines)) return lines
  for (const line of result.lines) {
    const text = String(line.text ?? line.txt ?? '').trim()
    const box = line.box ?? line.boxes
    if (!text || !Array.isArray(box) || box.length === 0) continue
    const c = centerOf(box)
    const pts = box.map(toPoint)
    const xs = pts.map((p) => p.x)
    const ys = pts.map((p) => p.y)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    lines.push({
      text,
      x: c.x + offsetX,
      y: c.y + offsetY,
      confidence: Math.round(Number(line.confidence ?? line.score ?? 0) * 1000) / 1000,
      box: {
        left: Math.round(left) + offsetX,
        top: Math.round(top) + offsetY,
        width: Math.round(Math.max(...xs) - left),
        height: Math.round(Math.max(...ys) - top),
      },
    })
  }
  return lines
}

function nearestQueryLines(lines, query, minConfidence = 0.5, max = 3) {
  const target = String(query ?? '').trim()
  const ct = canonText(target)
  if (!ct) return []
  const pool = (Array.isArray(lines) ? lines : []).filter((l) => l.confidence >= minConfidence)
  const scored = []
  for (const line of pool) {
    const text = String(line.text ?? '').trim()
    const cl = canonText(text)
    if (!cl) continue
    let score = canonSimilarity(text, target)
    if (cl.includes(ct)) score = Math.max(score, 0.98)
    else if (ct.includes(cl) && cl.length >= 2) score = Math.max(score, 0.85)
    if (score >= 0.3) scored.push({ ...line, text, score: Math.round(score * 100) / 100 })
  }
  scored.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x)
  return scored.slice(0, max).map((l) => ({ text: l.text, x: l.x, y: l.y, score: l.score, confidence: l.confidence }))
}

function queryNearText(query, near) {
  if (!Array.isArray(near) || near.length === 0) return ''
  return `\n🔎 没命中「${String(query).trim()}」；最接近的几行（相似度，可直接拿坐标试）：\n` +
    near.map((n) => `  · (${n.x},${n.y}) ${n.text} — ${Math.round(n.score * 100)}%`).join('\n')
}

function formatLines(raw, options) {
  const { query, maxLines = 200, minConfidence = 0.5, heading } = options
  const q = typeof query === 'string' && query.trim() !== '' ? query.trim().toLowerCase() : null
  let lines = raw.lines.filter((line) => line.confidence >= minConfidence)
  if (q) lines = lines.filter((line) => line.text.toLowerCase().includes(q))
  const total = lines.length
  let shown = lines
  let truncated = 0
  if (shown.length > maxLines) {
    truncated = shown.length - maxLines
    shown = shown.slice(0, maxLines)
  }
  const body = shown.map((line) => `(${line.x},${line.y}) ${line.text}${line.confidence < 0.85 ? ` [${line.confidence}]` : ''}`)
  const head = heading ?? `RapidOCR · ${raw.width}×${raw.height} · ${total} 行 · ${raw.elapsedMs}ms${raw.cached ? ' (cached)' : ''} · 坐标为中心点/截图像素`
  let text = body.length > 0
    ? `${head}\n${body.join('\n')}`
    : `${head}\n（没有符合条件文字。可以放宽 query、去掉 region，或重新截图。）`
  let nearQuery = null
  if (total === 0 && q && Array.isArray(raw.lines) && raw.lines.length > 0) {
    nearQuery = nearestQueryLines(raw.lines, options.query, minConfidence, 3)
    if (nearQuery.length > 0) text += queryNearText(options.query, nearQuery)
  }
  if (truncated > 0) text += `\n… 还有 ${truncated} 行未列出（可加 query 或 maxLines）。`
  const out = { lines: shown, count: total, truncated, query: q, text }
  if (nearQuery && nearQuery.length > 0) out.nearQuery = nearQuery
  return out
}

/**
 * OCR 结果可靠性评估（v0.12.0）。
 * 只决定「要不要回退到原生识图」，不在这里调用模型。
 * 返回：
 *   ok            —— 这次 OCR 能不能信（query-miss 不影响 ok，只算没命中）
 *   code          —— ok / empty / filtered / low-confidence / garbled / query-miss
 *   reasons       —— 给人和模型看的中文原因
 *   autoFallback  —— 是否严重到该自动回退 DSH 原生识图（发图会花 token，所以只在必要时 true）
 *   stats         —— 给开发和测试用
 */
export function assessOcr(lines, options = {}, extra = {}) {
  const all = Array.isArray(lines) ? lines : []
  const minConfidence = Number.isFinite(Number(options.minConfidence)) ? Number(options.minConfidence) : 0.5
  const strong = all.filter((l) => l.confidence >= minConfidence)
  const reasons = []
  let code = 'ok'

  const stats = {
    lines: all.length,
    strongLines: strong.length,
    avgConfidence: 0,
    weakRatio: 0,
    tinyRatio: 0,
    detectedLines: Number(extra?.detectedLines ?? 0),
  }

  if (all.length === 0) {
    code = 'empty'
    if (stats.detectedLines > 0) {
      reasons.push(`OCR 检测到 ${stats.detectedLines} 个候选框，但没有一行带文字（只返回了坐标/碎片）`)
    } else {
      reasons.push('OCR 返回 0 行：这个画面可能没有文字，或者文字太小没认出来')
    }
  } else {
    const avg = all.reduce((s, l) => s + l.confidence, 0) / all.length
    const weakRatio = all.filter((l) => l.confidence < 0.8).length / all.length
    const tinyRatio = all.filter((l) => canonText(l.text).length <= 1).length / all.length
    stats.avgConfidence = Math.round(avg * 1000) / 1000
    stats.weakRatio = Math.round(weakRatio * 1000) / 1000
    stats.tinyRatio = Math.round(tinyRatio * 1000) / 1000

    if (strong.length === 0) {
      code = 'filtered'
      reasons.push(`OCR 有 ${all.length} 行，但全部低于 minConfidence=${minConfidence}`)
    } else if (avg < 0.8 || weakRatio > 0.4) {
      code = 'low-confidence'
      reasons.push(`置信度偏低：均值 ${avg.toFixed(2)}，${Math.round(weakRatio * 100)}% 的行低于 0.80（共 ${all.length} 行）`)
    } else if (all.length >= 6 && tinyRatio > 0.5) {
      code = 'garbled'
      reasons.push(`疑似乱码：${Math.round(tinyRatio * 100)}% 的行只有一个字符（共 ${all.length} 行）`)
    }
  }

  const q = typeof options.query === 'string' && options.query.trim() !== '' ? options.query.trim().toLowerCase() : null
  if (code === 'ok' && q !== null && !strong.some((l) => l.text.toLowerCase().includes(q))) {
    code = 'query-miss'
    reasons.push(`OCR 有 ${all.length} 行，但没有一行包含 query「${options.query.trim()}」（这不是 OCR 失败，可能只是名字不对）`)
  }

  const autoFallback = code === 'empty' || code === 'filtered' || code === 'low-confidence' || code === 'garbled'
  return {
    ok: code === 'ok',
    code,
    reasons,
    autoFallback,
    stats,
  }
}

/** 合并 extra 的可靠性评估（lookDelta 内用，避免把内部 allOpts 的默认值当成实际调用参数）。 */
function withOcrReliability(result, lines, options, extra = {}) {
  const rel = assessOcr(lines, options, extra)
  const out = { ...result, reliability: rel }
  if (rel.code === 'query-miss' && options?.query && Array.isArray(lines)) {
    const near = nearestQueryLines(lines, options.query, options.minConfidence ?? 0.5, 3)
    if (near.length > 0) {
      out.nearQuery = near
      if (!String(out.text ?? '').includes('最接近的几行')) out.text = `${out.text ?? ''}${queryNearText(options.query, near)}`
    }
  }
  return out
}

/**
 * 整屏 / 指定区域 OCR。
 * @param {string} shot CUA 窗口截图的路径
 * @param {{region?: number[], query?: string, maxLines?: number, minConfidence?: number, signal?: AbortSignal}} options
 */
export async function look(shot, options = {}) {
  if (typeof shot !== 'string' || shot.trim() === '') throw new Error('shot 必须是非空的截图路径')
  const st = await stat(shot)
  if (!st.isFile()) throw new Error(`shot 不是文件：${shot}`)
  const { region, signal } = options
  const zoom = Number.isFinite(Number(options.zoom)) && Number(options.zoom) > 0 ? Number(options.zoom) : 1
  const key = JSON.stringify([shot, st.size, st.mtimeMs, region ?? null])
  const zoomKey = JSON.stringify([shot, st.size, st.mtimeMs, region ?? null, zoom])
  const hit = cacheGet(zoomKey)

  const raw = hit !== undefined ? { ...hit, cached: true } : await enqueue(async () => {
    signal?.throwIfAborted?.()
    const started = performance.now()
    let sharp
    let metaWidth
    let metaHeight
    let input = shot
    let offX = 0
    let offY = 0

    try {
      sharp = await getSharp()
      const meta = await sharp(shot).metadata()
      metaWidth = meta.width
      metaHeight = meta.height
    } catch (error) {
      throw new Error(`读不了截图（${shot}）：${error?.message ?? error}`)
    }

    if (region !== undefined) {
      if (!Array.isArray(region) || region.length !== 4 || region.some((n) => !Number.isFinite(Number(n)))) {
        throw new Error('region 必须是 [x, y, width, height] 四个数字')
      }
      const [rx, ry, rw, rh] = region.map(Number)
      if (rw <= 0 || rh <= 0) throw new Error('region 的 width/height 必须大于 0')
      const left = Math.max(0, Math.min(metaWidth - 1, Math.round(rx)))
      const top = Math.max(0, Math.min(metaHeight - 1, Math.round(ry)))
      const width = Math.min(metaWidth - left, Math.max(1, Math.round(rw)))
      const height = Math.min(metaHeight - top, Math.max(1, Math.round(rh)))
      if (width < 8 || height < 8) throw new Error('region 太小，至少 8×8 像素')
      input = await sharp(shot).extract({ left, top, width, height }).png().toBuffer()
      if (zoom !== 1) {
        // 小字/密排看不清时放大再识别，坐标最后除回原尺度。
        input = await sharp(input)
          .resize(Math.round(width * zoom), Math.round(height * zoom), { fit: 'fill', kernel: 'lanczos3' })
          .png()
          .toBuffer()
      }
      offX = left
      offY = top
    }

    const engine = await getEngine()
    signal?.throwIfAborted?.()
    let result
    try {
      result = await engine.recognize(input)
    } catch (error) {
      throw new Error(`RapidOCR 识别失败：${error?.message ?? error}`)
    }
    // 放大识别时，OCR 给的是放大后图像的坐标（已含 offX/offY 偏移），要换算回原图。
    const lines = asLines(result, offX, offY).map((l) => {
      if (zoom === 1) return l
      return {
        ...l,
        x: Math.round(offX + (l.x - offX) / zoom),
        y: Math.round(offY + (l.y - offY) / zoom),
        box: l.box ? {
          left: Math.round(offX + (l.box.left - offX) / zoom),
          top: Math.round(offY + (l.box.top - offY) / zoom),
          width: Math.round(l.box.width / zoom),
          height: Math.round(l.box.height / zoom),
        } : undefined,
      }
    })
    const value = {
      width: metaWidth,
      height: metaHeight,
      elapsedMs: Math.round(performance.now() - started),
      cached: false,
      lines,
      detectedLines: Array.isArray(result.lines) ? result.lines.length : 0,
    }
    cacheSet(zoomKey, value)
    return value
  })

  // 只走本地 RapidOCR（0 token）；要看图标/图片/版式，交给模型的视觉：先用 crop 把那一块切出来。
  const formatted = formatLines(raw, options)
  return { ...raw, ...formatted, engine: 'rapid', reliability: assessOcr(raw.lines, options, raw) }
}

// ---------------------------------------------------------------------------
// 差分
// ---------------------------------------------------------------------------

/**
 * 把截图的某一块切出来存成 PNG（可选放大），给模型「定睛看」用。
 * 图标、海报、图表这类 OCR 读不出的东西，用小块看图：便宜、也看得清。
 * @returns {Promise<{path:string,width:number,height:number,region:number[],zoom:number}>}
 */
export async function cropImage(shot, options = {}) {
  if (typeof shot !== 'string' || shot.trim() === '') throw new Error('shot 必须是非空的截图路径')
  const sharp = await getSharp()
  const meta = await sharp(shot).metadata()
  const zoom = Number.isFinite(Number(options.zoom)) && Number(options.zoom) > 0 ? Number(options.zoom) : 2
  let left = 0
  let top = 0
  let width = meta.width
  let height = meta.height
  if (options.region !== undefined) {
    const { region } = options
    if (!Array.isArray(region) || region.length !== 4 || region.some((n) => !Number.isFinite(Number(n)))) {
      throw new Error('region 必须是 [x, y, width, height] 四个数字')
    }
    const [rx, ry, rw, rh] = region.map(Number)
    if (rw <= 0 || rh <= 0) throw new Error('region 的 width/height 必须大于 0')
    left = Math.max(0, Math.min(meta.width - 1, Math.round(rx)))
    top = Math.max(0, Math.min(meta.height - 1, Math.round(ry)))
    width = Math.min(meta.width - left, Math.max(1, Math.round(rw)))
    height = Math.min(meta.height - top, Math.max(1, Math.round(rh)))
  }
  const outW = Math.round(width * zoom)
  const outH = Math.round(height * zoom)
  const dir = joinPath(tmpdir(), 'screen-act-crops')
  await mkdir(dir, { recursive: true })
  const outPath = joinPath(dir, `crop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`)
  await sharp(shot).extract({ left, top, width, height })
    .resize(outW, outH, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toFile(outPath)
  return { path: outPath, width: outW, height: outH, sourceWidth: meta.width, sourceHeight: meta.height, region: [left, top, width, height], zoom }
}

/**
 * 网格模式：把截图切成带编号的格子（A1、B2…）并画在图上返回。
 * 模型看完图可以说「把 B2 放大」——先看全景、再要特写，不依赖任何启发式猜测。
 */
export async function gridImage(shot, options = {}) {
  const sharp = await getSharp()
  const meta = await sharp(shot).metadata()
  const W = meta.width
  const H = meta.height
  const cols = Math.max(2, Math.min(8, Math.round(Number(options.cols) || 4)))
  const rows = Math.max(2, Math.min(8, Math.round(Number(options.rows) || 3)))
  const cw = Math.floor(W / cols)
  const ch = Math.floor(H / rows)
  const cells = []
  const parts = []
  const letters = 'ABCDEFGH'
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = `${letters[c]}${r + 1}`
      const x = c * cw
      const y = r * ch
      const w = c === cols - 1 ? W - x : cw
      const h = r === rows - 1 ? H - y : ch
      cells.push({ id, x, y, w, h })
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#38bdf8" stroke-width="2" stroke-dasharray="8 6"/>`)
      parts.push(`<rect x="${x + 3}" y="${y + 3}" width="46" height="26" fill="#38bdf8" rx="5"/>`)
      parts.push(`<text x="${x + 9}" y="${y + 22}" font-family="Consolas,monospace" font-size="17" font-weight="bold" fill="#04131f">${id}</text>`)
    }
  }
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`
  const dir = joinPath(tmpdir(), 'screen-act-crops')
  await mkdir(dir, { recursive: true })
  const outPath = joinPath(dir, `grid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`)
  await sharp(shot).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toFile(outPath)
  return { path: outPath, width: W, height: H, cols, rows, cells }
}

/**
 * 把 UIA 的屏幕坐标换算成「这张截图」的像素坐标。
 * CUA 截的是窗口，且可能被缩放（例如窗口 1658 宽、截图 1344 宽），所以按比例换算。
 */
export async function elementsInShot(shot, uia) {
  const sharp = await getSharp()
  const meta = await sharp(shot).metadata()
  const [wx, wy, ww, wh] = Array.isArray(uia?.windowRect) ? uia.windowRect : [0, 0, meta.width, meta.height]
  // Windows 的窗口矩形含不可见的调整边框（约 7–11px）。截图只包含可见部分，
  // 所以先估边框再按比例换算，否则会整体偏几像素。
  let bx = 11
  let by = 11
  const dw = ww - meta.width
  const dh = wh - meta.height
  if (dw > 0 && dw < 60) bx = dw / 2
  if (dh > 0 && dh < 60) by = dh / 2
  const innerW = Math.max(1, ww - bx * 2)
  const innerH = Math.max(1, wh - by * 2)
  const sx = meta.width / innerW
  const sy = meta.height / innerH
  const elements = (Array.isArray(uia?.elements) ? uia.elements : []).map((e) => ({
    type: e.type,
    name: e.name,
    enabled: e.enabled !== false,
    x: Math.round((e.x - wx - bx) * sx),
    y: Math.round((e.y - wy - by) * sy),
    w: Math.round(e.w * sx),
    h: Math.round(e.h * sy),
  }))
  return { width: meta.width, height: meta.height, scaleX: sx, scaleY: sy, windowRect: [wx, wy, ww, wh], elements }
}

/**
 * 目标定位：在已识别的行里找「这几个文字在哪」。
 */
export function matchTargets(lines, targets, options = {}) {
  const minScore = options.minScore ?? 0.6
  const minConfidence = options.minConfidence ?? 0.5
  const maxAlternatives = options.maxAlternatives ?? 2
  const pool = lines.filter((l) => l.confidence >= minConfidence)
  const results = []

  for (const rawTarget of targets) {
    const target = String(rawTarget ?? '').trim()
    const t = canonText(target)
    if (t === '') {
      results.push({ target, found: false, reason: '目标是空字符串' })
      continue
    }
    const scored = []
    for (const line of pool) {
      const l = canonText(line.text)
      if (l === '') continue
      let score = 0
      let match = 'none'
      if (l === t) {
        score = 1
        match = 'exact'
      } else if (l.includes(t)) {
        // 短目标被长行包含：优先更长（更具体）的？不，优先 y 靠前/更短的行更像按钮文字。
        score = 0.9 - Math.min(0.25, (l.length - t.length) / 200)
        match = 'contains'
      } else if (t.includes(l) && l.length >= 2) {
        score = 0.8
        match = 'partial'
      } else {
        const s = canonSimilarity(line.text, target)
        if (s >= minScore) {
          score = s
          match = 'fuzzy'
        }
      }
      if (score > 0) scored.push({ ...line, score: Math.round(score * 100) / 100, match })
    }
    scored.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x)
    if (scored.length === 0) {
      results.push({ target, found: false })
      continue
    }
    const best = scored[0]
    results.push({
      target,
      found: true,
      text: best.text,
      x: best.x,
      y: best.y,
      score: best.score,
      match: best.match,
      alternatives: scored.slice(1, 1 + maxAlternatives).map((l) => ({ text: l.text, x: l.x, y: l.y, score: l.score })),
    })
  }
  return results
}

/**
 * 目标定位模式的入口：整屏 OCR 一次，只返回目标坐标。
 * @param {string} shot
 * @param {{targets: string[], region?: number[], minConfidence?: number, maxLines?: number, signal?: AbortSignal}} options
 */
/**
 * T02（targets/query 增量）：给 lookTargets 用的「带 stateKey 的整屏文字表」。
 * 与 lookDelta 共用 screenState：小变化 → 只 OCR 变化区并与旧行合并；逐像素相同 → 直接复用上次 lines。
 */
async function lookAllWithState(shot, stateKey, allOpts, rest) {
  const prev = screenState.get(stateKey)
  if (!prev) {
    const all = await look(shot, allOpts)
    screenState.set(stateKey, { shot, width: all.width, height: all.height, lines: all.lines })
    return all
  }
  if (prev.shot === shot) return await look(shot, allOpts)
  let diff = null
  try { diff = await diffShots(prev.shot, shot) } catch { diff = null }
  if (diff === null || !diff.sameSize) {
    const all = await look(shot, allOpts)
    screenState.set(stateKey, { shot, width: all.width, height: all.height, lines: all.lines })
    return all
  }
  if ((diff.diffPixels ?? 0) === 0) {
    screenState.set(stateKey, { ...prev, shot })
    return { width: prev.width, height: prev.height, elapsedMs: diff.ms, cached: true, lines: prev.lines, reliability: assessOcr(prev.lines, rest) }
  }
  const inc = incrementalOcrEnabled() ? await tryIncrementalDelta(shot, prev, diff, allOpts) : null
  const newAll = inc ?? await look(shot, allOpts)
  screenState.set(stateKey, { shot, width: newAll.width, height: newAll.height, lines: newAll.lines })
  return newAll
}

export async function lookTargets(shot, options = {}) {
  const { targets = [], stateKey, ...rest } = options
  if (!Array.isArray(targets) || targets.length === 0) throw new Error('targets 必须是非空数组')
  if (targets.length > 24) throw new Error('targets 一次最多 24 个')
  const allOpts = { ...rest, query: undefined, maxLines: 1000000, minConfidence: 0 }
  const raw = stateKey && rest.region === undefined
    ? await lookAllWithState(shot, stateKey, allOpts, rest)
    : await look(shot, allOpts)
  const found = matchTargets(raw.lines, targets, rest)
  const hit = found.filter((f) => f.found)
  const head = `${raw.width}×${raw.height} · ${hit.length}/${found.length} 命中 · ${raw.elapsedMs}ms${raw.cached ? ' (cached)' : ''} · 坐标为中心点/截图像素`
  const body = found.map((f) => {
    if (!f.found) {
      const near = f.alternatives?.[0]
      return `✘ ${f.target}${near ? ` → 最接近「${near.text}」(${near.x},${near.y}) ${near.score}` : ' → 屏上没有相近文字'}`
    }
    const tag = f.match === 'exact' ? '' : ` [${f.match} ${f.score}]`
    const alt = f.alternatives.length > 0 ? `（另有 ${f.alternatives.map((a) => `「${a.text}」(${a.x},${a.y})`).join('、')}）` : ''
    return `✔ ${f.target} → (${f.x},${f.y})${f.text === f.target ? '' : ` 实际文字「${f.text}」`}${tag}${alt}`
  })
  return {
    mode: 'targets',
    width: raw.width,
    height: raw.height,
    elapsedMs: raw.elapsedMs,
    cached: raw.cached === true,
    lines: hit.map((f) => ({ text: f.text, x: f.x, y: f.y, confidence: 1 })),
    targets: found,
    count: hit.length,
    missing: found.filter((f) => !f.found).map((f) => f.target),
    text: `${head}\n${body.join('\n')}`,
    reliability: raw.reliability ?? assessOcr(raw.lines, rest),
    incremental: raw.incremental ?? null,
  }
}

/**
 * Set-of-Mark：把候选文字框编号画到截图上。
 * 模型只要说「点 #7」即可，不必自己估像素——比让它直接给坐标准得多，也比整屏文字省 token。
 */
export async function lookMarks(shot, options = {}) {
  const { targets, maxMarks = 80, ...rest } = options
  if (typeof shot !== 'string' || shot.trim() === '') throw new Error('shot 必须是非空的截图路径')
  const raw = await look(shot, { ...rest, query: undefined, maxLines: 1000000, minConfidence: 0 })
  const minConfidence = rest.minConfidence ?? 0.5

  let picked
  let mode = 'all'
  let missed = []
  if (Array.isArray(targets) && targets.length > 0) {
    mode = 'targets'
    const matched = matchTargets(raw.lines, targets, rest)
    picked = matched.filter((m) => m.found).map((m) => ({
      text: m.text, x: m.x, y: m.y, confidence: 1,
      box: raw.lines.find((l) => l.x === m.x && l.y === m.y)?.box,
      target: m.target,
    }))
    missed = matched.filter((m) => !m.found).map((m) => ({ target: m.target, near: m.alternatives?.[0] ?? null }))
  } else {
    picked = raw.lines
      .filter((l) => l.confidence >= minConfidence && canonText(l.text).length >= 1 && l.box)
      .slice(0, maxMarks)
  }
  if (picked.length === 0) {
    return { mode: 'marks', width: raw.width, height: raw.height, elapsedMs: raw.elapsedMs, marks: [], count: 0, text: `${raw.width}×${raw.height} · 没有可标注的文字 · ${raw.elapsedMs}ms`, reliability: raw.reliability }
  }

  const sharp = await getSharp()
  const W = raw.width
  const H = raw.height
  const parts = []
  picked.forEach((line, i) => {
    const n = i + 1
    const b = line.box ?? { left: line.x - 20, top: line.y - 10, width: 40, height: 20 }
    const pad = 3
    const x = Math.max(0, b.left - pad)
    const y = Math.max(0, b.top - pad)
    const w = Math.max(8, b.width + pad * 2)
    const h = Math.max(8, b.height + pad * 2)
    const fs = Math.max(11, Math.min(22, Math.round(h * 0.62)))
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#ff2d55" stroke-width="2" rx="3"/>`)
    const tagW = Math.max(16, String(n).length * fs * 0.62 + 8)
    parts.push(`<rect x="${x}" y="${Math.max(0, y - fs - 4)}" width="${tagW}" height="${fs + 4}" fill="#ff2d55" rx="3"/>`)
    parts.push(`<text x="${x + 4}" y="${Math.max(fs, y - 6)}" font-family="Consolas,monospace" font-size="${fs}" fill="#ffffff">${n}</text>`)
  })
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`
  const dir = joinPath(tmpdir(), 'screen-act-marks')
  await mkdir(dir, { recursive: true })
  const name = `marks-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`
  const outPath = joinPath(dir, name)
  await sharp(shot).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toFile(outPath)

  const list = picked.map((l, i) => `#${i + 1} (${l.x},${l.y})${l.target && l.target !== l.text ? ` [${l.target}]` : ''} ${l.text}`)
  const missLines = missed.map((m) => `✘ ${m.target}${m.near ? ` → 最接近「${m.near.text}」(${m.near.x},${m.near.y}) ${m.near.score}` : ' → 屏上没有相近文字'}`)
  const head = `${W}×${H} · ${picked.length} 个标记${missed.length ? ` · ${missed.length} 个未命中` : ''} · 识别 ${raw.elapsedMs}ms · 标注图：${outPath}`
  return {
    mode: 'marks',
    markMode: mode,
    width: W,
    height: H,
    elapsedMs: raw.elapsedMs,
    annotatedPath: outPath,
    marks: picked.map((l, i) => ({ index: i + 1, text: l.text, x: l.x, y: l.y, target: l.target })),
    lines: picked.map((l) => ({ text: l.text, x: l.x, y: l.y, confidence: 1 })),
    count: picked.length,
    missed,
    text: [head, ...list, ...missLines].join('\n'),
    reliability: raw.reliability,
  }
}

/** 把截图缩成 256 宽的灰度小图（用于找变化块）。 */
async function smallGray(shot) {
  const sharp = await getSharp()
  const meta = await sharp(shot).metadata()
  const gw = 256
  const gh = Math.max(1, Math.round(gw * meta.height / meta.width))
  const { data, info } = await sharp(shot).resize(gw, gh, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true })
  return { data, gw: info.width, gh: info.height, width: meta.width, height: meta.height, channels: info.channels }
}

function changedComponents(a, b) {
  if (a.gw !== b.gw || a.gh !== b.gh) return null
  const { gw, gh, channels } = a
  const mask = new Uint8Array(gw * gh)
  let diffPixels = 0
  for (let p = 0; p < gw * gh; p++) {
    const i = p * channels
    let d = 0
    for (let c = 0; c < channels; c++) {
      const v = Math.abs(a.data[i + c] - b.data[i + c])
      if (v > d) d = v
    }
    if (d > 24) { mask[p] = 1; diffPixels++ }
  }
  const seen = new Uint8Array(gw * gh)
  const comps = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue
    const stack = [i]
    seen[i] = 1
    let minX = gw
    let minY = gh
    let maxX = 0
    let maxY = 0
    let count = 0
    while (stack.length > 0) {
      const p = stack.pop()
      const x = p % gw
      const y = Math.floor(p / gw)
      count++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue
          const np = ny * gw + nx
          if (!seen[np] && mask[np]) { seen[np] = 1; stack.push(np) }
        }
      }
    }
    if (count >= 3) comps.push({ minX, minY, maxX, maxY, count })
  }
  return { comps, diffPixels }
}

function mergeRegions(regions) {
  const out = []
  for (const r of regions) {
    let merged = false
    for (const o of out) {
      if (r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y) {
        const x = Math.min(o.x, r.x)
        const y = Math.min(o.y, r.y)
        o.w = Math.max(o.x + o.w, r.x + r.w) - x
        o.h = Math.max(o.y + o.h, r.y + r.h) - y
        o.x = x
        o.y = y
        o.count += r.count
        merged = true
        break
      }
    }
    if (!merged) out.push({ ...r })
  }
  return out
}

/** 对比两张同尺寸截图，返回变化区（整图像素坐标）。 */
export async function diffShots(prevShot, shot) {
  const started = performance.now()
  const a = await smallGray(prevShot)
  const b = await smallGray(shot)
  if (a.width !== b.width || a.height !== b.height) {
    return { sameSize: false, ms: Math.round(performance.now() - started), regions: [], areaRatio: 0 }
  }
  const c = changedComponents(a, b)
  if (c === null) return { sameSize: false, ms: Math.round(performance.now() - started), regions: [], areaRatio: 0 }
  const sx = a.width / a.gw
  const sy = a.height / a.gh
  const pad = 10
  const W = a.width
  const H = a.height
  const raw = c.comps.map((q) => {
    const x = Math.max(0, Math.floor(q.minX * sx) - pad)
    const y = Math.max(0, Math.floor(q.minY * sy) - pad)
    const x2 = Math.min(W, Math.ceil((q.maxX + 1) * sx) + pad)
    const y2 = Math.min(H, Math.ceil((q.maxY + 1) * sy) + pad)
    return { x, y, w: x2 - x, h: y2 - y, count: q.count }
  })
  const regions = mergeRegions(raw).sort((p, q) => q.count - p.count)
  const area = regions.reduce((sum, r) => sum + r.w * r.h, 0)
  const changedRatio = Math.round((c.diffPixels / (a.gw * a.gh)) * 1000) / 1000

  // 切镜检测：变化是否铺满全屏、颜色分布是否整体换了
  const cellCols = 4
  const cellRows = 3
  const cellChanged = []
  for (let cy = 0; cy < cellRows; cy++) {
    for (let cx = 0; cx < cellCols; cx++) {
      let changed = 0
      let total = 0
      for (let y = Math.floor(cy * a.gh / cellRows); y < Math.floor((cy + 1) * a.gh / cellRows); y++) {
        for (let x = Math.floor(cx * a.gw / cellCols); x < Math.floor((cx + 1) * a.gw / cellCols); x++) {
          const i = (y * a.gw + x) * a.channels
          let d = 0
          for (let ch = 0; ch < a.channels; ch++) {
            const v = Math.abs(a.data[i + ch] - b.data[i + ch])
            if (v > d) d = v
          }
          total++
          if (d > 24) changed++
        }
      }
      cellChanged.push(total > 0 ? changed / total : 0)
    }
  }
  const cellsTouched = cellChanged.filter((r) => r > 0.25).length
  const meanCell = cellChanged.reduce((s, r) => s + r, 0) / cellChanged.length
  // 颜色分布整体差异：把缩略图切成 8×8 块求均值再比
  let colorDelta = 0
  {
    const gx = 8
    const gy = 8
    let sum = 0
    let n = 0
    for (let cy = 0; cy < gy; cy++) {
      for (let cx = 0; cx < gx; cx++) {
        let sa = 0
        let sb = 0
        let cnt = 0
        for (let y = Math.floor(cy * a.gh / gy); y < Math.floor((cy + 1) * a.gh / gy); y++) {
          for (let x = Math.floor(cx * a.gw / gx); x < Math.floor((cx + 1) * a.gw / gx); x++) {
            const i = (y * a.gw + x) * a.channels
            sa += a.data[i]
            sb += b.data[i]
            cnt++
          }
        }
        if (cnt > 0) { sum += Math.abs(sa / cnt - sb / cnt); n++ }
      }
    }
    colorDelta = n > 0 ? sum / n : 0
  }

  let kind = 'minor'
  if (c.diffPixels === 0) kind = 'none'
  else if (changedRatio >= 0.3 || (cellsTouched >= 8 && changedRatio >= 0.1) || (colorDelta >= 12 && cellsTouched >= 4)) kind = 'scene-cut'
  else if (changedRatio >= 0.08 || cellsTouched >= 3 || colorDelta >= 4) kind = 'partial'

  return {
    sameSize: true,
    width: W,
    height: H,
    regions,
    areaRatio: Math.round((area / (W * H)) * 1000) / 1000,
    diffPixels: c.diffPixels,
    changedRatio,
    cellsTouched,
    meanCellRatio: Math.round(meanCell * 1000) / 1000,
    colorDelta: Math.round(colorDelta * 10) / 10,
    kind,
    ms: Math.round(performance.now() - started),
  }
}

function canonText(text) {
  return String(text).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')
}

function levDistance(a, b) {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

function canonSimilarity(a, b) {
  const A = canonText(a)
  const B = canonText(b)
  const max = Math.max(1, A.length, B.length)
  return 1 - levDistance(A, B) / max
}

/**
 * 文本级差分：把新的 OCR 行与上一次比较，找出新增、改动（位置近似且文字变了）、消失的行。
 * 不依赖截图差异；OCR 噪声用小阈值与相似度过滤。
 */
export function textDelta(oldLines, newLines, minConfidence = 0.5) {
  const oldF = oldLines.filter((l) => l.confidence >= minConfidence)
  const newF = newLines.filter((l) => l.confidence >= minConfidence)
  const used = new Set()
  const added = []
  const changed = []
  let unchanged = 0
  for (const line of newF) {
    const key = canonText(line.text)
    let same = -1
    let sameDist = Infinity
    for (let i = 0; i < oldF.length; i++) {
      if (used.has(i)) continue
      if (canonText(oldF[i].text) !== key) continue
      const d = Math.hypot(oldF[i].x - line.x, oldF[i].y - line.y)
      if (d < sameDist) { sameDist = d; same = i }
    }
    if (same >= 0 && sameDist <= 48) { used.add(same); unchanged++; continue }
    let cand = -1
    let candSim = 0
    for (let i = 0; i < oldF.length; i++) {
      if (used.has(i)) continue
      const d = Math.hypot(oldF[i].x - line.x, oldF[i].y - line.y)
      if (d > 100) continue
      const s = canonSimilarity(oldF[i].text, line.text)
      if (s > candSim) { candSim = s; cand = i }
    }
    // 相似度 ≥ 0.94 的行视为 OCR 噪声（标点/空格/个别笔画），不算改动。
    if (cand >= 0 && candSim >= 0.94) { used.add(cand); unchanged++; continue }
    if (cand >= 0 && candSim >= 0.45) {
      used.add(cand)
      changed.push({ ...line, before: oldF[cand].text, similarity: Math.round(candSim * 100) / 100 })
      continue
    }
    added.push({ ...line })
  }
  const removed = oldF.filter((_, i) => !used.has(i)).map((l) => ({ text: l.text, x: l.x, y: l.y, confidence: l.confidence }))
  return { added, changed, removed, unchanged }
}

function deltaText(delta, opts) {
  const q = typeof opts.query === 'string' && opts.query.trim() !== '' ? opts.query.trim().toLowerCase() : null
  const pass = (text) => q === null || String(text).toLowerCase().includes(q)
  const added = delta.added.filter((l) => pass(l.text))
  const changed = delta.changed.filter((l) => pass(l.text)).map((l) => ({ ...l, text: `${l.text}（原：${l.before}）` }))
  const removed = delta.removed.filter((l) => pass(l.text))
  const maxLines = opts.maxLines ?? 200
  const entries = []
  for (const l of added) entries.push(`+ (${l.x},${l.y}) ${l.text}`)
  for (const l of changed) entries.push(`~ (${l.x},${l.y}) ${l.text}`)
  for (const l of removed) entries.push(`- ${l.text}`)
  const total = entries.length
  const shown = entries.slice(0, maxLines)
  return { text: shown.join('\n'), total, truncated: Math.max(0, total - maxLines), added: added.length, changed: changed.length, removed: removed.length }
}

/**
 * 「操作后确认」：expect 里这些文字现在应该在屏上，expectGone 里这些应该消失。
 * 有旧行时能区分「出现了 / 本来就在」「已消失 / 还在」；没有旧行只说在/不在。
 */
export function checkExpect(newLines, oldLines, options = {}) {
  const expect = Array.isArray(options.expect) ? options.expect : []
  const expectGone = Array.isArray(options.expectGone) ? options.expectGone : []
  if (expect.length === 0 && expectGone.length === 0) return null
  const minConfidence = options.minConfidence ?? 0.5
  const find = (lines, t) => matchTargets(lines, [t], { minConfidence })[0]
  const out = []
  for (const t of expect) {
    const now = find(newLines, t)
    const before = oldLines ? find(oldLines, t) : null
    if (now.found) {
      out.push({ target: t, kind: 'expect', ok: true, state: before && !before.found ? 'appeared' : 'present', x: now.x, y: now.y, text: now.text })
    } else {
      out.push({ target: t, kind: 'expect', ok: false, state: 'missing', near: now.alternatives?.[0] ?? null })
    }
  }
  for (const t of expectGone) {
    const now = find(newLines, t)
    const before = oldLines ? find(oldLines, t) : null
    if (!now.found) {
      out.push({ target: t, kind: 'gone', ok: true, state: before && before.found ? 'disappeared' : 'absent' })
    } else {
      out.push({ target: t, kind: 'gone', ok: false, state: before && before.found ? 'still' : 'present', x: now.x, y: now.y, text: now.text })
    }
  }
  const label = {
    appeared: '出现了',
    present: '在屏上',
    missing: '没出现',
    disappeared: '已消失',
    absent: '本来就不在',
    still: '还在（没消失）',
  }
  const text = out.map((v) => {
    const pos = v.x === undefined ? '' : ` (${v.x},${v.y})`
    const near = v.near ? ` → 最接近「${v.near.text}」(${v.near.x},${v.near.y})` : ''
    return `${v.ok ? '✔' : '✘'} ${v.target}：${label[v.state]}${pos}${near}`
  }).join('\n')
  return { verdict: out, text }
}

function withExpect(result, newLines, oldLines, options) {
  const checked = checkExpect(newLines, oldLines, options)
  if (checked === null) return result
  return { ...result, verdict: checked.verdict, text: `${result.text}\n${checked.text}` }
}

// ---------------------------------------------------------------------------
// T02：变化区增量 OCR（默认开；SCREEN_ACT_OCR_INCREMENTAL=0 可整体回退到旧的全屏路径）
// ---------------------------------------------------------------------------

function incrementalOcrEnabled() {
  return String(process.env.SCREEN_ACT_OCR_INCREMENTAL ?? '').trim() !== '0'
}

function rectOfLine(line) {
  const b = line?.box
  if (b && Number.isFinite(b.left) && Number.isFinite(b.top) && Number.isFinite(b.width) && Number.isFinite(b.height)) {
    return { x: b.left, y: b.top, w: Math.max(1, b.width), h: Math.max(1, b.height) }
  }
  // 老状态可能没有 box：用一个中心点周围的保守小框
  return { x: (Number(line?.x) || 0) - 8, y: (Number(line?.y) || 0) - 8, w: 16, h: 16 }
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function expandRect(r, pad, maxW, maxH) {
  const x = Math.max(0, Math.floor(r.x - pad))
  const y = Math.max(0, Math.floor(r.y - pad))
  const x2 = Math.min(maxW, Math.ceil(r.x + r.w + pad))
  const y2 = Math.min(maxH, Math.ceil(r.y + r.h + pad))
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) }
}

function mergeRegionRects(list) {
  const out = list.map((r) => ({ ...r }))
  let merged = true
  while (merged) {
    merged = false
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (!rectsOverlap(out[i], out[j])) continue
        const a = out[i]
        const b = out[j]
        const x = Math.min(a.x, b.x)
        const y = Math.min(a.y, b.y)
        out[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
        out.splice(j, 1)
        merged = true
        break
      }
    }
  }
  return out
}

/**
 * 增量 OCR 的区域裁剪可能把同一行文字切成两段（例 "DELTA 789" → "DELTA" | "789"）。
 * 全屏 OCR 通常是一行。把「同一基线、水平重叠或紧贴」的相邻行合并回一行，让返回的
 * delta 文本/计数尽量与全屏路径一致（否则 expect 的单行匹配会漏掉跨行短语）。
 */
function mergeSameBaselineLines(lines) {
  const out = lines.map((l) => ({ ...l, box: l.box ? { ...l.box } : undefined }))
  let merged = true
  while (merged) {
    merged = false
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]
        const b = out[j]
        if (!a.box || !b.box) continue
        const ah = Math.max(1, a.box.height)
        const bh = Math.max(1, b.box.height)
        const ay = a.box.top + ah / 2
        const by = b.box.top + bh / 2
        if (Math.abs(ay - by) > Math.min(ah, bh) * 0.5) continue
        const ar = a.box.left + a.box.width
        const br = b.box.left + b.box.width
        const overlap = Math.min(ar, br) - Math.max(a.box.left, b.box.left)
        const gap = Math.max(a.box.left, b.box.left) - Math.min(ar, br)
        const minW = Math.max(1, Math.min(a.box.width, b.box.width))
        const sameLine = overlap >= minW * 0.2 || gap <= Math.min(ah, bh) * 0.15
        if (!sameLine) continue
        const first = a.box.left <= b.box.left ? a : b
        const second = first === a ? b : a
        const left = Math.min(a.box.left, b.box.left)
        const top = Math.min(a.box.top, b.box.top)
        const right = Math.max(ar, br)
        const bottom = Math.max(a.box.top + ah, b.box.top + bh)
        out[i] = {
          ...a,
          text: `${first.text} ${second.text}`.replace(/\s+/g, ' ').trim(),
          x: Math.round((left + right) / 2),
          y: Math.round((top + bottom) / 2),
          confidence: Math.min(a.confidence, b.confidence),
          box: { left, top, width: right - left, height: bottom - top },
        }
        out.splice(j, 1)
        merged = true
        break
      }
    }
  }
  return out
}

/**
 * 根据 diffShots 的变化区算出「足够覆盖变化、又不至于等于整屏」的 OCR 区域。
 * 任何一条不满足（换场景、区域太多/太大、无法覆盖）→ 返回 null，调用方走旧的全屏路径。
 */
export function buildIncrementalRegions(diff, prevLines, width, height) {
  if (!diff || !diff.sameSize || diff.kind === 'scene-cut') return null
  const raw = Array.isArray(diff.regions) ? diff.regions.filter((r) => r.w > 0 && r.h > 0) : []
  if (raw.length === 0) return null
  if (raw.length > MAX_CHANGED_REGIONS) return null
  if (Number(diff.areaRatio ?? 0) > INCREMENTAL_MAX_AREA_RATIO) return null

  // 注意：diffShots 已经给变化区加过 10px 的边；这里只做裁剪，不再额外膨胀，
  // 否则相邻的大字旧行会被整行吸进来，区域一路长大后退化成整屏。
  let regions = mergeRegionRects(raw.map((r) => expandRect(r, 0, width, height)))
  if (regions.length > MAX_CHANGED_REGIONS) return null

  // 把「和变化区相交的旧行」整行纳入区域，避免只 OCR 到半行文字、或两侧都认一遍。
  for (let pass = 0; pass < 8; pass++) {
    const next = []
    for (const line of prevLines) {
      const lr = rectOfLine(line)
      const hit = regions.find((r) => rectsOverlap(r, lr))
      if (!hit) continue
      next.push(expandRect(lr, 6, width, height))
    }
    if (next.length === 0) break
    const before = regions.length
    const grown = mergeRegionRects([...regions, ...next])
    regions = grown
    if (regions.length <= before && next.every((n) => regions.some((r) => r.x <= n.x && r.y <= n.y && r.x + r.w >= n.x + n.w && r.y + r.h >= n.y + n.h))) break
    if (regions.length > MAX_CHANGED_REGIONS) return null
  }

  regions = regions.filter((r) => r.w >= 8 && r.h >= 8).map((r) => {
    // 太小或太窄的区域给个最小尺寸，避免 RapidOCR 在碎片上读不到
    const w = Math.max(r.w, 24)
    const h = Math.max(r.h, 24)
    return expandRect({ x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }, 0, width, height)
  }).filter((r) => r.w >= 8 && r.h >= 8)
  if (regions.length === 0 || regions.length > MAX_CHANGED_REGIONS) return null

  const area = regions.reduce((sum, r) => sum + r.w * r.h, 0)
  if (area / (width * height) > INCREMENTAL_MAX_AREA_RATIO) return null
  return regions
}

/**
 * 只 OCR 变化区，再把没受影响的旧行拼回来。失败/可疑 → null（调用方整屏重读）。
 * @returns {Promise<{width:number,height:number,elapsedMs:number,cached:boolean,lines:any[],detectedLines:number,incremental:{regions:number,ocrMs:number}}|null>}
 */
async function tryIncrementalDelta(shot, prev, diff, allOpts) {
  if (!prev || !Array.isArray(prev.lines)) return null
  const regions = buildIncrementalRegions(diff, prev.lines, prev.width, prev.height)
  if (!regions) return null
  try {
    const parts = []
    let ms = 0
    for (const r of regions) {
      const got = await look(shot, { ...allOpts, region: [r.x, r.y, r.w, r.h] })
      ms += Number(got.elapsedMs) || 0
      const oldInside = prev.lines.filter((l) => rectsOverlap(rectOfLine(l), r))
      // 以前这一块有字、这次一块字都没读到 → 可能是切边/模型漏检，宁可回退整屏，不报假“消失”。
      if ((!got.lines || got.lines.length === 0) && oldInside.length > 0) return null
      parts.push(got)
    }
    const kept = prev.lines.filter((l) => !regions.some((r) => rectsOverlap(rectOfLine(l), r)))
    const newLines = [...kept, ...parts.flatMap((g) => mergeSameBaselineLines(g.lines || []))]
    return {
      width: prev.width,
      height: prev.height,
      elapsedMs: ms,
      cached: false,
      lines: newLines,
      detectedLines: parts.reduce((s, g) => s + (Number(g.detectedLines) || 0), 0),
      incremental: { regions: regions.length, ocrMs: ms },
    }
  } catch {
    return null
  }
}

/**
 * 带差分的读屏：
 *  - 同一 stateKey 上一次的截图与这次逐像素相同 → 不跑 OCR，一句话。
 *  - 变化小（变化区覆盖面积 ≤ MAX_CHANGED_RATIO、区域数 ≤ MAX_CHANGED_REGIONS）→ 只 OCR 变化区，
 *    和没变的旧行拼起来做文本差分；任何可疑情况回退整屏 OCR（旧路径）。
 *  - 否则 → 整屏 OCR 后做文本差分，只回新增/改动/消失的行（改动带新坐标）。
 *  - 变化太大（>半屏文字行被改）→ 退回整屏全文。
 * @param {string} shot
 * @param {{stateKey?: string, full?: boolean, region?: number[], query?: string, maxLines?: number, minConfidence?: number, signal?: AbortSignal}} options
 */
export async function lookDelta(shot, options = {}) {
  const { stateKey, full = false, region, ...rest } = options
  const prev = stateKey ? screenState.get(stateKey) : undefined
  if (region !== undefined) {
    const r = await look(shot, rest)
    return withExpect({ ...r, mode: 'region' }, r.lines, prev?.lines ?? null, rest)
  }

  const allOpts = { ...rest, query: undefined, maxLines: 1000000, minConfidence: 0 }
  const fullStore = async () => {
    const all = await look(shot, allOpts)
    if (stateKey) screenState.set(stateKey, { shot, width: all.width, height: all.height, lines: all.lines })
    return withExpect(withOcrReliability({ ...all, ...formatLines(all, rest), mode: 'full' }, all.lines, rest, all), all.lines, prev?.lines ?? null, rest)
  }

  if (!stateKey) {
    const r = await look(shot, rest)
    return withExpect({ ...r, mode: 'full' }, r.lines, null, rest)
  }
  if (full === true) return fullStore()
  if (prev === undefined) return fullStore()
  if (prev.shot === shot) {
    const r = await look(shot, rest)
    return withExpect({ ...r, mode: 'full' }, r.lines, null, rest)
  }

  let diff
  try {
    diff = await diffShots(prev.shot, shot)
  } catch {
    diff = null
  }
  if (diff === null || !diff.sameSize) return fullStore()

  if ((diff.diffPixels ?? 0) === 0) {
    screenState.set(stateKey, { ...prev, shot })
    // 画面逐像素没变 → 期望值可以直接用上次的行来判断，不花 OCR。
    return withExpect({
      mode: 'same',
      width: prev.width,
      height: prev.height,
      elapsedMs: diff.ms,
      count: 0,
      truncated: 0,
      lines: [],
      text: `${prev.width}×${prev.height} · 与上次同 key 的 screen_look 相比没有变化（图像逐像素相同，差分 ${diff.ms}ms）`,
      reliability: { ...assessOcr(prev.lines, rest), autoFallback: false },
    }, prev.lines, prev.lines, rest)
  }

  const started = performance.now()
  const inc = incrementalOcrEnabled()
    ? await tryIncrementalDelta(shot, prev, diff, allOpts)
    : null
  const newAll = inc ?? await look(shot, allOpts)
  const minConfidence = rest.minConfidence ?? 0.5
  const delta = textDelta(prev.lines, newAll.lines, minConfidence)
  const oldCount = prev.lines.filter((l) => l.confidence >= minConfidence).length
  const churn = delta.added.length + delta.changed.length + delta.removed.length
  screenState.set(stateKey, { shot, width: newAll.width, height: newAll.height, lines: newAll.lines })
  const change = diff.kind ? {
    kind: diff.kind,
    changedRatio: diff.changedRatio,
    cellsTouched: diff.cellsTouched,
    colorDelta: diff.colorDelta,
  } : null

  // 整屏换场景时，逐行对比没有意义（几乎每行都"变"了），直接给新画面的全文。
  if (diff.kind === 'scene-cut') {
    return withExpect(withOcrReliability({
      ...newAll,
      ...formatLines(newAll, rest),
      mode: 'full',
      change,
      note: `整屏换了场景（像素变化 ${Math.round((diff.changedRatio ?? 0) * 100)}%，${diff.cellsTouched}/12 个小格都变了），已返回新画面文字`,
    }, newAll.lines, rest, newAll), newAll.lines, prev.lines, rest)
  }

  if (oldCount > 0 && churn > Math.max(12, oldCount * 0.5)) {
    return withExpect(withOcrReliability({ ...newAll, ...formatLines(newAll, rest), mode: 'full', change, note: '文字变化较大，返回整屏文字' }, newAll.lines, rest, newAll), newAll.lines, prev.lines, rest)
  }

  const formatted = deltaText(delta, { query: rest.query, maxLines: rest.maxLines ?? 200 })
  const head = `${newAll.width}×${newAll.height} · 相对上次：+${formatted.added} 新增 · ~${formatted.changed} 改动 · -${formatted.removed} 消失 · ` +
    `差分 ${diff.ms}ms + 识别 ${newAll.elapsedMs}ms · 变化 ${Math.round((diff.changedRatio ?? 0) * 100)}%（${diff.kind ?? 'minor'}）· 坐标为改动/新增行的中心点/截图像素`
  let text = formatted.text.length > 0 ? `${head}\n${formatted.text}` : `${head}\n（画面有变化，但文字没有增删改；可能只是图标/颜色/光标变了。需要时用 full:true 整屏重读。）`
  if (formatted.truncated > 0) text += `\n… 还有 ${formatted.truncated} 条未列出（可加 query 或 maxLines）。`

  return withExpect(withOcrReliability({
    mode: 'delta',
    width: newAll.width,
    height: newAll.height,
    elapsedMs: Math.round(diff.ms + (performance.now() - started)),
    incremental: inc ? inc.incremental : null,
    lines: [...delta.added, ...delta.changed],
    count: formatted.total,
    truncated: formatted.truncated,
    text,
    added: delta.added.length,
    changed: delta.changed.length,
    removed: delta.removed.length,
    delta,
    change,
  }, newAll.lines, rest, newAll), newAll.lines, prev.lines, rest)
}

/** 清空差分状态（测试 / 插件卸载时用）。 */
export function resetState() {
  screenState.clear()
}

/** 清掉差分/截图缓存（插件卸载时调用）。引擎保留在 globalThis 上跨 HMR 复用，不在这里 close。 */
export async function close() {
  screenState.clear()
  cache.clear()
}

// ---- v0.56 第一批（02）：部署阶段预下载 OCR 模型（约 31.8 MB，ModelScope 源）----
export const OCR_MODEL_BYTES = 31824456
function sleepMs(ms) { return new Promise((r) => setTimeout(r, ms)) }
export function ocrModelDirectory() {
  if (process.env.RAPIDOCR_MODEL_DIR) return process.env.RAPIDOCR_MODEL_DIR
  const local = process.env.LOCALAPPDATA || joinPath(homedir(), 'AppData', 'Local')
  return joinPath(local, 'rapidocr-node', 'models', 'v3.10.0')
}
async function ocrModelDirBytes(dir) {
  try {
    let total = 0
    for (const n of await readdir(dir)) { try { const st = await stat(joinPath(dir, n)); if (st.isFile()) total += st.size } catch { } }
    return total
  } catch { return 0 }
}
export async function ocrModelBytes() { return ocrModelDirBytes(ocrModelDirectory()) }

/** 部署阶段把 OCR 模型下载到本地缓存（不加载引擎）。返回 { ok, bytes, directory }。 */
export async function warmOcrModels(options = {}) {
  const mod = await import('rapidocr-node')
  if (typeof mod.downloadModels !== 'function') throw new Error('rapidocr-node 版本不支持 downloadModels')
  const dir = options.modelDirectory || ocrModelDirectory()
  let last = 0
  const emit = async (extra) => {
    if (typeof options.onProgress !== 'function') return
    try {
      const bytes = await ocrModelDirBytes(dir)
      const percent = Math.max(0, Math.min(100, Math.floor(bytes / OCR_MODEL_BYTES * 100)))
      try { options.onProgress({ bytes, total: OCR_MODEL_BYTES, percent, directory: dir, ...extra }) } catch { }
    } catch { }
  }
  await emit({ text: '正在准备 OCR 模型（首次约 30MB）…' })
  const timer = setInterval(() => { void emit({ text: '正在下载 OCR 模型…' }) }, 400)
  try {
    let lastError = null
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await (options.modelDirectory ? mod.downloadModels({ modelDirectory: options.modelDirectory }) : mod.downloadModels())
        lastError = null
        break
      } catch (error) {
        lastError = error
        if (attempt < 2) {
          try { options.onProgress && options.onProgress({ text: '下载失败，2 秒后自动重试…', retrying: true }) } catch { }
          await sleepMs(2000)
        }
      }
    }
    if (lastError) throw lastError
    const bytes = await ocrModelDirBytes(dir)
    try { options.onProgress && options.onProgress({ bytes, total: OCR_MODEL_BYTES, percent: 100, directory: dir, text: 'OCR 模型已就绪' }) } catch { }
    return { ok: true, bytes, directory: dir }
  } finally { clearInterval(timer) }
}
