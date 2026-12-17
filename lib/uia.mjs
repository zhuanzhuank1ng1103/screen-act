/**
 * UIA（Windows UI Automation）枚举：拿到「有名字的控件 + 矩形」。
 * 这是 OCR 的互补品——图标按钮没有文字，但往往有 Name（"关闭"、"打开右侧边栏"）。
 * 走 powershell -STA 跑 lib/uia.ps1，返回 JSON；0 API token。
 */
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(here, 'uia.ps1')

export const DEFAULT_TYPES = 'Button,CheckBox,ComboBox,TabItem,MenuItem,Hyperlink,Edit,ListItem'

/**
 * @param {{window: string, maxElements?: number, types?: string, timeoutMs?: number}} options
 * @returns {Promise<{ok:boolean, window?:string, windowRect?:number[], elapsedMs?:number, total?:number, truncated?:boolean, elements?:Array, error?:string, windows?:string[]}>}
 */
export async function readElements(options = {}) {
  const window = String(options.window ?? '').trim()
  if (!window) throw new Error('elements 模式需要 window：窗口标题的一部分')
  if (process.platform !== 'win32') return { ok: false, error: 'UIA 只在 Windows 上可用' }
  const maxElements = Math.max(1, Math.min(400, Number(options.maxElements) || 120))
  const types = String(options.types ?? DEFAULT_TYPES)
  const args = ['-STA', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-TitleLike', window, '-MaxElements', String(maxElements), '-Types', types]
  const timeout = Math.max(5000, Math.min(60000, Number(options.timeoutMs) || 20000))

  const stdout = await new Promise((resolve, reject) => {
    execFile('powershell.exe', args, { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (error, out, err) => {
      if (error && !out) {
        reject(new Error(`UIA 枚举失败：${(err || error.message || '').toString().slice(0, 300)}`))
        return
      }
      resolve(out)
    })
  })

  const text = String(stdout ?? '').trim()
  if (!text) throw new Error('UIA 枚举没有输出')
  const jsonLine = text.split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop()
  if (!jsonLine) throw new Error(`UIA 输出无法解析：${text.slice(0, 200)}`)
  return JSON.parse(jsonLine)
}
