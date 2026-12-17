/**
 * screen-act · qwen3.5-ocr 兜底 —— 已停用（2026-12-14）
 *
 * 不再被 index.js / ocr.mjs 加载。原因：qwen3.5-ocr 属于「百炼大模型-垂类模型」，
 * 不在云工开物券的抵扣范围，调用会扣现金；且它偶发退化。保留此文件仅作历史参考。
 * 下面是停用前的原说明：
 *
 * 只在 RapidOCR 读不清（读空 / 整体低置信 / query 查不到）或显式要求时调用。
 * 通过 zz1 网关的 OpenAI 兼容接口；key 从 DSH credentials 的 ZZ1_API_KEY 取，
 * 取不到时回退到环境变量 / ~/.modlens/config.json。
 *
 * 实测（1624×1042）：全屏 ~9.5–12.5s / ~3.5k tokens；裁 420×600 ~1.9s / 587 tokens。
 * 该模型输出：x1,y1,x2,y2,文字（0~1000 归一化框角）→ 这里换成像素中心点。
 */
import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const QWEN_MODEL = 'qwen3.5-ocr'
const DEFAULT_BASE_URL = 'https://maas.qianwenaiapi.com/compatible-mode/v1'
const TIMEOUT_MS = 120_000

// 实测：qwen3.5-ocr 对这句 prompt 输出稳定（全屏/裁剪都带文字）；它实际给的是
// x1,y1,x2,y2 框角（不是字面说的 w,h），所以下面 parseQwenContent 按框角换算中心点。
const PROMPT =
  '识别图中每一行文字。每行必须输出：x,y,w,h,文字内容。' +
  'x y w h 是文字框左上角与宽高，取值 0-1000 的相对坐标。文字内容不可省略。'

let hostContext = null
let sharpPromise = null
const cache = new Map()
const CACHE_MAX = 6
let lastUsage = null

/** 由 Host 插件在 apply() 里调用，用于走 DSH 的 credentials 服务读 ZZ1_API_KEY。 */
export function setQwenHostContext(ctx) {
  hostContext = ctx
}

export function getLastQwenUsage() {
  return lastUsage
}

async function getSharp() {
  if (!sharpPromise) {
    sharpPromise = import('sharp').then((m) => m.default).catch((error) => {
      sharpPromise = null
      throw error
    })
  }
  return sharpPromise
}

async function resolveAccess() {
  let apiKey = process.env.ZZ1_API_KEY
  let baseUrl = process.env.SCREEN_ACT_QWEN_BASE_URL

  if (!apiKey && hostContext) {
    try {
      const credentials = hostContext.get?.('credentials')
      if (credentials && typeof credentials.resolve === 'function') {
        const resolved = await credentials.resolve('ZZ1_API_KEY')
        if (resolved?.value) apiKey = resolved.value
      }
    } catch {
      /* fall through to modlens config */
    }
  }

  if (!apiKey) {
    try {
      const raw = JSON.parse(await readFile(join(homedir(), '.modlens', 'config.json'), 'utf8'))
      const providers = raw?.providers ?? {}
      const p = providers[raw?.provider] ?? Object.values(providers)[0]
      if (p?.apiKey) {
        apiKey = p.apiKey
        if (!baseUrl && p.baseUrl) baseUrl = p.baseUrl
      }
    } catch {
      /* no fallback config */
    }
  }

  if (!apiKey) throw new Error('找不到 ZZ1_API_KEY（DSH credentials / 环境变量 / ~/.modlens/config.json 都没有）')
  return { apiKey, baseUrl: (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '') }
}

function parseQwenContent(content, width, height, offsetX, offsetY) {
  const lines = []
  const source = String(content ?? '')
  const center = (x1n, y1n, x2n, y2n) => {
    let x1 = Number(x1n), y1 = Number(y1n), x2 = Number(x2n), y2 = Number(y2n)
    if (x2 < x1) { const t = x1; x1 = x2; x2 = t }
    if (y2 < y1) { const t = y1; y1 = y2; y2 = t }
    return {
      x: Math.round(((x1 + x2) / 2 / 1000) * width) + offsetX,
      y: Math.round(((y1 + y2) / 2 / 1000) * height) + offsetY,
    }
  }

  // 有的分辨率下它回 JSON： [{"bbox_2d":[32,13,50,31],"text":"应用"}, ...]
  if (source.includes('"bbox_2d"') || source.includes('"bbox"')) {
    try {
      let s = source.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
      const arr = JSON.parse(s)
      if (Array.isArray(arr)) {
        for (const item of arr) {
          const box = item?.bbox_2d ?? item?.bbox
          const text = String(item?.text ?? '').trim()
          if (!Array.isArray(box) || box.length < 4 || !text) continue
          const c = center(box[0], box[1], box[2], box[3])
          lines.push({ text, x: c.x, y: c.y, confidence: 0.99 })
        }
        if (lines.length > 0) return lines
      }
    } catch {
      /* fall through to the loose parser */
    }
  }

  // 该模型有时一行一条、有时把多条挤在同一行并带括号（"(387,48,513,88)新会话 (127,163,213,197)插件 ..."）。
  // 还见过 `[34,14,50,30]应用[62,14,78,30]编辑` 这种（方括号、无逗号分隔）。两种都要吃。
  const re = /[\(（\[]?\s*(\d{1,4})\s*[,，]\s*(\d{1,4})\s*[,，]\s*(\d{1,4})\s*[,，]\s*(\d{1,4})\s*[\)）\]]?\s*[,，]?\s*/g
  const matches = [...source.matchAll(re)]
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]
    const start = m.index + m[0].length
    const end = i + 1 < matches.length ? matches[i + 1].index : source.length
    let text = source.slice(start, end).replace(/[\r\n]+/g, ' ').replace(/^[,，\s]+/, '').trim()
    if (!text) continue
    const c = center(m[1], m[2], m[3], m[4])
    lines.push({ text, x: c.x, y: c.y, confidence: 0.99 })
  }
  return lines
}

/**
 * 调 qwen3.5-ocr 读一张 CUA 截图（可带 region [x,y,w,h]，坐标为整张截图的像素）。
 * @returns {Promise<{width:number,height:number,elapsedMs:number,lines:Array,usage:object|null,model:string}>}
 */
export async function qwenOcr(shot, options = {}) {
  const { region, signal } = options
  if (typeof shot !== 'string' || shot.trim() === '') throw new Error('shot 必须是非空的截图路径')
  const st = await stat(shot)
  if (!st.isFile()) throw new Error(`shot 不是文件：${shot}`)

  const cacheKey = JSON.stringify([shot, st.size, st.mtimeMs, region ?? null])
  const hit = cache.get(cacheKey)
  if (hit !== undefined) return { ...hit, cached: true }

  const sharp = await getSharp()
  const meta = await sharp(shot).metadata()
  const width = meta.width
  const height = meta.height
  let inputBuffer
  let offX = 0
  let offY = 0
  let cw = width
  let ch = height

  if (region !== undefined) {
    if (!Array.isArray(region) || region.length !== 4 || region.some((n) => !Number.isFinite(Number(n)))) {
      throw new Error('region 必须是 [x, y, width, height] 四个数字')
    }
    const [rx, ry, rw, rh] = region.map(Number)
    if (rw <= 0 || rh <= 0) throw new Error('region 的 width/height 必须大于 0')
    const left = Math.max(0, Math.min(width - 1, Math.round(rx)))
    const top = Math.max(0, Math.min(height - 1, Math.round(ry)))
    cw = Math.min(width - left, Math.max(1, Math.round(rw)))
    ch = Math.min(height - top, Math.max(1, Math.round(rh)))
    if (cw < 8 || ch < 8) throw new Error('region 太小，至少 8×8 像素')
    inputBuffer = await sharp(shot).extract({ left, top, width: cw, height: ch }).png().toBuffer()
    offX = left
    offY = top
  } else {
    inputBuffer = await sharp(shot).png().toBuffer()
  }

  // 实测 2560×1528 整屏时 qwen3.5-ocr 会退化（重复坐标、无文字，4000 token 打满）；
  // 缩到 1624 宽后恢复正常（~8.7s / 3297 tokens）。归一化坐标与缩放无关，换算仍用原尺寸。
  const MAX_SEND_SIDE = 1280
  if (Math.max(cw, ch) > MAX_SEND_SIDE) {
    const scale = MAX_SEND_SIDE / Math.max(cw, ch)
    inputBuffer = await sharp(inputBuffer)
      .resize(Math.round(cw * scale), Math.round(ch * scale), { fit: 'fill' })
      .png()
      .toBuffer()
  }

  const { apiKey, baseUrl } = await resolveAccess()
  const started = performance.now()
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const signalToUse = signal ? AbortSignal.any([signal, timeout]) : timeout
  const body = {
    model: QWEN_MODEL,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: PROMPT },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${inputBuffer.toString('base64')}` } },
        ],
      },
    ],
    temperature: 0.1,
    max_tokens: 5000,
  }

  let res
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signalToUse,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error(`qwen3.5-ocr 请求失败：${error?.message ?? error}`)
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300)
    throw new Error(`qwen3.5-ocr HTTP ${res.status}：${detail}`)
  }
  const json = await res.json()
  const content = json?.choices?.[0]?.message?.content ?? ''
  const lines = parseQwenContent(content, cw, ch, offX, offY)
  const value = {
    width,
    height,
    elapsedMs: Math.round(performance.now() - started),
    lines,
    usage: json?.usage ?? null,
    model: QWEN_MODEL,
  }
  lastUsage = value.usage
  cache.set(cacheKey, value)
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  return value
}

export function clearQwenCache() {
  cache.clear()
}
