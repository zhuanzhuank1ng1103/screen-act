import { warmOcrModels } from '../lib/ocr.mjs'

let last = -1
const r = await warmOcrModels({ onProgress: (p) => { const pct = p.percent ?? -1; if (pct !== last || p.retrying) { last = pct; console.log((p.text || 'warming...') + (pct >= 0 ? ' ' + pct + '%' : '')) } } })
console.log('OCR models ready:', r.bytes, 'bytes at', r.directory)
