// Make an answer sound like speech: drop Markdown decoration, skip code blocks, keep the meaning.
// Full answer stays in the floating chat; the spoken copy is capped so a long report does not talk for minutes.

export function voiceSpeakableText(input, { maxChars = 1200 } = {}) {
  let s = String(input || '')
  s = s.replace(/```[\s\S]*?```/g, ' 有一段代码，打开悬浮窗可以看。 ')
  s = s.replace(/`([^`]+)`/g, '$1')
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  s = s.replace(/<[^>]+>/g, ' ')
  s = s.replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
  s = s.replace(/\|/g, ' ')
  s = s.replace(/[*_~]{1,3}/g, '')
  s = s.replace(/\r?\n+/g, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  if (!s) return '这段内容主要是代码或表格，完整内容在悬浮窗里。'
  const chars = Array.from(s)
  if (chars.length > maxChars) {
    let head = chars.slice(0, maxChars).join('')
    const cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'), head.lastIndexOf('.'))
    if (cut >= Math.floor(maxChars * 0.55)) head = head.slice(0, cut + 1)
    s = head.trim() + ' 后面还有内容，完整版在悬浮窗里。'
  }
  return s
}
