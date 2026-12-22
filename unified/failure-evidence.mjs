// P5 失败有证据：给失败时抓到的当前窗口截图加一圈红框（仅本次工具结果附带，不单独落盘或留存）。
// 优先直接读取刚抓到的证据截图（orb 已保存的附件，readImage），再画红色边框；
// 读不到时才退回 GDI 抓当前前台窗口。
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { captureGdiWindow } from '../lib/gdi-capture.mjs'

/** 画一圈红框的 SVG（只标注边界；不读写画面文字）。 */
export function evidenceFrameSvg(width, height) {
  const w = Math.max(1, Math.round(Number(width) || 0))
  const h = Math.max(1, Math.round(Number(height) || 0))
  const stroke = Math.max(4, Math.round(Math.min(w, h) * 0.006))
  const pad = Math.round(stroke / 2) + 2
  const rw = Math.max(1, w - pad * 2)
  const rh = Math.max(1, h - pad * 2)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="${pad}" y="${pad}" width="${rw}" height="${rh}" rx="6" fill="none" stroke="#ff4d5e" stroke-width="${stroke}"/></svg>`
}

async function readExistingEvidenceImage(ctx, evidenceBlocks = []) {
  try {
    const img = (Array.isArray(evidenceBlocks) ? evidenceBlocks : []).find((b) => b && b.type === 'image' && b.attachment)
    if (!img || typeof ctx.attachments.readImage !== 'function') return null
    const got = await ctx.attachments.readImage(img.attachment)
    if (got && got.data) return Buffer.from(got.data)
  } catch { }
  return null
}

/**
 * 失败时：读取已抓到的证据截图 → 叠红色边框 → 通过 DSH attachments 保存为一次性的图片引用。
 * 读不到原图就退回抓当前前台窗口；失败时返回 null，调用方保留原来的未标注证据截图。
 */
export async function annotateFailureScreenshot(ctx, evidenceBlocks = []) {
  try {
    if (!ctx?.attachments || typeof ctx.attachments.saveImage !== 'function') return null
    let source = await readExistingEvidenceImage(ctx, evidenceBlocks)
    if (!source) {
      const cap = await captureGdiWindow({})
      if (!cap?.ok || !cap.path) return null
      source = await readFile(cap.path)
    }
    const meta = await sharp(source).metadata()
    if (!meta.width || !meta.height) return null
    const data = await sharp(source)
      .composite([{ input: Buffer.from(evidenceFrameSvg(meta.width, meta.height)) }])
      .png()
      .toBuffer()
    const saved = await ctx.attachments.saveImage({ data, mediaType: 'image/png', name: 'screen-act-failure-evidence' })
    if (!saved?.attachmentId) return null
    return { type: 'image', attachment: { attachmentId: saved.attachmentId, mediaType: saved.mediaType, bytes: saved.bytes, width: saved.width, height: saved.height } }
  } catch { return null }
}
