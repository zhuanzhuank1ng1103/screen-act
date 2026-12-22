(() => {
  const $ = (id) => document.getElementById(id)
  const transcript = $('transcript')
  const prompt = $('prompt')
  const send = $('send')
  const micBtn = $('mic')
  const composerEl = $('composer')
  const voicewave = $('voicewave')
  for (let i = 0; i < 28; i++) voicewave.append(document.createElement('span'))
  const status = $('status')
  const stopBtn = $('stop')
  const titleEl = $('title')
  const spinner = $('spinner')
  const dot = $('dot')
  const menu = $('permissionmenu')
  const permissionBtn = $('permission')
  const permissionName = $('permissionName')
  const voiceStop = $('voiceStop')
  const speakStop = $('speakStop')
  const tooltipEl = $('tooltip')
  const jumpBottom = $('jumpBottom')
  const questionCard = $('questionCard')
  const approvalCard = $('approvalCard')
const authNotice = $('authNotice')
const queueCard = $('queueCard')
  const turnTrace = $('turnTrace')
  const turnTraceList = $('turnTraceList')
  const turnTraceActions = $('turnTraceActions')
  const traceRetry = $('traceRetry')
  const replyContext = $('replyContext')
  const replySnippet = $('replySnippet')
  let menuOpen = false
  const openRows = new Set()
  let state = { title: '工作台', busy: false, items: [] }
  let loading = false
  let lastSig = ''
  let lastLayoutSig = null
  let voiceAmp = 0
  let voiceRaf = 0
  let tipTimer = 0
  let tipFor = null
let lastPointerMoveAt = 0
  let followBottom = true
  let scrollGuardUntil = 0
  let questionUi = null
  let questionCardKey = ''
let authNoticeKey = ''
let queueCardKey = ''
let queueActionPending = ''
let queueCollapsed = false
let dismissedQuestionId = ''
let dismissedApprovalId = ''
let dismissedAuthKey = ''
  let approvalCardKey = ''
  let approvalBusy = false
  let approvalSeenId = ''
  let replyTo = null
  let toastTimer = 0
  const assetMap = new Map()

  function hideTip() {
    if (tipTimer) { clearTimeout(tipTimer); tipTimer = 0 }
    tipFor = null
    tooltipEl.classList.remove('show')
    tooltipEl.setAttribute('aria-hidden', 'true')
  }

  function placeTip(target) {
    const panel = $('panel').getBoundingClientRect()
    const rect = target.getBoundingClientRect()
    const tw = tooltipEl.offsetWidth
    const th = tooltipEl.offsetHeight
    let x = rect.left + rect.width / 2 - panel.left - tw / 2
    x = Math.max(8, Math.min(panel.width - tw - 8, x))
    let y = rect.bottom - panel.top + 8
    if (y + th > panel.height - 8) y = rect.top - panel.top - th - 8
    tooltipEl.style.left = Math.round(x) + 'px'
    tooltipEl.style.top = Math.round(y) + 'px'
  }

  function showTip(target) {
    const text = target && target.getAttribute && target.getAttribute('data-tip')
    if (!text) { hideTip(); return }
    if (tipFor === target && tooltipEl.classList.contains('show')) return
    if (tipTimer) clearTimeout(tipTimer)
    tipFor = target
    tipTimer = setTimeout(() => {
      tipTimer = 0
      if (!tipFor || !tipFor.isConnected) return
      const current = tipFor.getAttribute('data-tip')
      if (!current) return
      tooltipEl.textContent = current
      tooltipEl.classList.add('show')
      tooltipEl.setAttribute('aria-hidden', 'false')
      placeTip(tipFor)
    }, 160)
  }

  function waveTick(ts) {
    voiceRaf = 0
    if (state.voiceState !== 'listening') { voicewave.hidden = true; return }
    const level = Math.max(0, Math.min(1, voiceAmp / 100))
    const bars = voicewave.children
    const t = ts || performance.now()
    for (let i = 0; i < bars.length; i++) {
      const wave = 0.16 + 0.84 * Math.abs(Math.sin(t / 270 + i * 0.62))
      const energy = 0.35 + 0.65 * level
      bars[i].style.height = (3 + 13 * wave * energy + (level > 0.15 && i % 3 === 0 ? 5 * level : 0)).toFixed(1) + 'px'
      bars[i].style.opacity = (0.26 + 0.74 * Math.min(1, level * 1.4) * (0.55 + 0.45 * wave)).toFixed(2)
    }
    voiceRaf = requestAnimationFrame(waveTick)
  }
  function setVoiceLevel(v) {
    voiceAmp = Math.max(0, Math.min(100, Number(v) || 0))
    if (state.voiceState === 'listening' && !voiceRaf) voiceRaf = requestAnimationFrame(waveTick)
  }

  const b64 = (s) => {
    const bytes = new TextEncoder().encode(s)
    let bin = ''
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    return btoa(bin)
  }
  const fmtTokens = (n) => {
    if (!n || n < 0) return ''
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M tok'
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K tok'
    return Math.round(n) + ' tok'
  }
  const el = (tag, cls, text) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  const firstLine = (s) => String(s || '').replace(/\s+/g, ' ').trim()
  const itemEnd = (it) => Math.max(it.time || 0, it.endTime || 0)
  const escHtml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const mdInline = (s) => escHtml(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  const mathMap = new Map()
  let mathSeq = 0
  const mathToken = (tex, display) => {
    const id = ++mathSeq
    mathMap.set(id, { tex: String(tex).trim(), display: Boolean(display) })
    return '\uE000' + id + '\uE001'
  }
  const extractMath = (s) => String(s || '').replace(/\$\$([\s\S]*?)\$\$|\$([^$\n]+?)\$/g,
    (m, a, b) => mathToken(a !== undefined ? a : b, a !== undefined))
  function typesetMath(root) {
    if (!window.katex) return
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const nodes = []
    while (walker.nextNode()) if (/\uE000\d+\uE001/.test(walker.currentNode.nodeValue || '')) nodes.push(walker.currentNode)
    for (const node of nodes) {
      const s = node.nodeValue
      const frag = document.createDocumentFragment()
      const re = /\uE000(\d+)\uE001/g
      let m, last = 0
      while ((m = re.exec(s))) {
        if (m.index > last) frag.append(document.createTextNode(s.slice(last, m.index)))
        const entry = mathMap.get(Number(m[1]))
        const span = document.createElement('span')
        span.className = entry && entry.display ? 'md-math md-math-display' : 'md-math'
        if (entry) {
          try { window.katex.render(entry.tex, span, { displayMode: entry.display, throwOnError: false, strict: 'ignore' }) }
          catch { span.textContent = (entry.display ? '$$' : '$') + entry.tex + (entry.display ? '$$' : '$') }
        }
        frag.append(span)
        last = re.lastIndex
      }
      if (last < s.length) frag.append(document.createTextNode(s.slice(last)))
      node.parentNode?.replaceChild(frag, node)
    }
  }
  const HL_ALIASES = Object.assign(Object.create(null), {
    'c#': 'csharp', cs: 'csharp', ps1: 'powershell', pwsh: 'powershell', ps: 'powershell',
    sh: 'bash', shell: 'bash', zsh: 'bash', ts: 'typescript', tsx: 'typescript',
    js: 'javascript', jsx: 'javascript', yml: 'yaml', htm: 'xml', html: 'xml',
    md: 'markdown', text: 'plaintext', txt: 'plaintext', 'c++': 'cpp', cplusplus: 'cpp',
  })
  function highlightCode(code, lang, allowAuto) {
    const raw = String(code ?? '')
    const h = window.hljs
    if (!h) return escHtml(raw)
    let key = String(lang || '').trim().toLowerCase().replace(/^language-/, '')
    if (HL_ALIASES[key]) key = HL_ALIASES[key]
    try {
      if (key && key !== 'plaintext' && key !== 'text' && h.getLanguage(key)) {
        return h.highlight(raw, { language: key, ignoreIllegals: true }).value
      }
      if (!key && allowAuto !== false && raw.length < 16000) {
        const auto = h.highlightAuto(raw)
        if (auto && auto.value) return auto.value
      }
    } catch { }
    return escHtml(raw)
  }
  function codeBlockHtml(code, lang, label) {
    const l = String(lang || '').trim()
    const lab = label !== undefined ? label : (l || '代码')
    return '<div class="codeblock"><div class="cb-head"><span class="cb-lang">' + escHtml(lab)
      + '</span><button type="button" class="cb-copy" data-copy-code>复制</button></div><pre class="code"><code class="hljs">'
      + highlightCode(code, l) + '</code></pre></div>'
  }
  function codeBlockNode(title, code, lang, opts) {
    const wrap = el('div', 'codeblock' + (opts && opts.terminal ? ' terminal' : '') + (opts && opts.error ? ' error' : ''))
    const head = el('div', 'cb-head')
    head.append(el('span', 'cb-lang', title || '代码'))
    const cp = el('button', 'cb-copy', '复制')
    cp.type = 'button'
    cp.setAttribute('data-copy-code', '')
    head.append(cp)
    wrap.append(head)
    const pre = el('pre', 'code')
    const codeEl = el('code', 'hljs')
    codeEl.innerHTML = highlightCode(code, lang)
    pre.append(codeEl)
    wrap.append(pre)
    return wrap
  }
  function parseToolArgs(it) {
    try {
      const v = JSON.parse(it.args || '{}')
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null
    } catch { return null }
  }
  const EXT_LANG = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
    json: 'json', py: 'python', ps1: 'powershell', sh: 'bash', css: 'css', html: 'xml', htm: 'xml', xml: 'xml',
    md: 'markdown', yml: 'yaml', yaml: 'yaml', cs: 'csharp', cpp: 'cpp', cc: 'cpp', c: 'c', h: 'c', java: 'java',
    go: 'go', rs: 'rust', sql: 'sql', bat: 'dos', cmd: 'dos', toml: 'ini', ini: 'ini', txt: '',
  }
  function langFromPath(path) {
    const m = String(path || '').toLowerCase().match(/\.([a-z0-9]+)$/)
    return m ? (EXT_LANG[m[1]] || '') : ''
  }
  function guessOutputLang(text) {
    const s = String(text || '').trim()
    if (!s) return 'plaintext'
    if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
      try { JSON.parse(s); return 'json' } catch { }
    }
    return 'plaintext'
  }
  function mdToHtml(src) {
    const parts = String(src || '').split(/```/)
    let out = ''
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 1) {
        const raw = parts[i]
        const nl = raw.indexOf('\n')
        let info = '', code = raw
        if (nl >= 0) { info = raw.slice(0, nl).trim(); code = raw.slice(nl + 1) }
        const lang = info.split(/\s+/)[0] || ''
        out += codeBlockHtml(code, lang, lang || '代码')
        continue
      }
      const lines = extractMath(parts[i]).split(/\n/)
      let inList = false
      for (const raw of lines) {
        const line = raw.replace(/\s+$/, '')
        const li = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/)
        if (li) {
          if (!inList) { out += '<ul>'; inList = true }
          out += '<li>' + mdInline(li[1]) + '</li>'
          continue
        }
        if (inList) { out += '</ul>'; inList = false }
        if (!line.trim()) continue
        const h = line.match(/^(#{1,4})\s+(.*)$/)
        if (h) { out += '<h' + h[1].length + '>' + mdInline(h[2]) + '</h' + h[1].length + '>' }
        else out += '<p>' + mdInline(line) + '</p>'
      }
      if (inList) out += '</ul>'
    }
    return out
  }

  const TOOL_META = {
    pwsh: { kind: 'terminal', label: '终端', lang: 'powershell' },
    powershell: { kind: 'terminal', label: '终端', lang: 'powershell' },
    bash: { kind: 'terminal', label: '终端', lang: 'bash' },
    shell: { kind: 'terminal', label: '终端', lang: 'bash' },
    sh: { kind: 'terminal', label: '终端', lang: 'bash' },
    read: { kind: 'read', label: '读取文件' },
    read_file: { kind: 'read', label: '读取文件' },
    read_image: { kind: 'image', label: '读取图片' },
    modlens_read_image: { kind: 'image', label: '读取图片' },
    write: { kind: 'write', label: '写入文件' },
    write_file: { kind: 'write', label: '写入文件' },
    edit: { kind: 'edit', label: '编辑文件' },
    edit_file: { kind: 'edit', label: '编辑文件' },
    apply_patch: { kind: 'patch', label: '应用补丁' },
    grep: { kind: 'grep', label: '内容搜索' },
    glob: { kind: 'glob', label: '文件匹配' },
    web_search: { kind: 'websearch', label: '网页搜索' },
    web_fetch: { kind: 'webfetch', label: '网页读取' },
    screen_look: { kind: 'screen', label: '识屏' },
    screen_hud: { kind: 'hud', label: '桌面小伙伴' },
    screen_act_check: { kind: 'screen', label: '环境自检' },
    screen_act_voice: { kind: 'screen', label: '语音' },
    screen_act_background: { kind: 'screen', label: '后台任务' },
    ask_user_question: { kind: 'question', label: '提问' },
  }
  function toolMeta(name) {
    return TOOL_META[String(name || '').toLowerCase()] || { kind: 'generic', label: String(name || '工具') }
  }
  function baseName(path) {
    const p = String(path || '').replace(/\\/g, '/')
    return p.split('/').filter(Boolean).pop() || p
  }
  function toolDetail(it, meta, a) {
    const arg = a || {}
    if (meta.kind === 'terminal') return arg.description || firstLine(arg.command || arg.script || '') || it.summary || ''
    if (meta.kind === 'read' || meta.kind === 'write' || meta.kind === 'edit') return baseName(arg.file_path || arg.path || '') || it.summary || ''
    if (meta.kind === 'patch') return it.summary || ''
    if (meta.kind === 'grep') return firstLine(arg.pattern || '') || it.summary || ''
    if (meta.kind === 'glob') return firstLine(arg.pattern || '') || it.summary || ''
    if (meta.kind === 'websearch') return firstLine(Array.isArray(arg.queries) ? arg.queries.join(' · ') : (arg.query || '')) || it.summary || ''
    if (meta.kind === 'webfetch') return firstLine(arg.url || '') || it.summary || ''
    if (meta.kind === 'hud') return firstLine(arg.action || '') || it.summary || ''
    if (meta.kind === 'screen') return firstLine(arg.query || arg.shot || arg.action || '') || it.summary || ''
    return it.summary || ''
  }
  function pathRowNode(path, extra) {
    const row = el('div', 'path-row')
    row.append(el('span', 'path-icon', '▤'))
    const p = el('span', 'path-text', String(path))
    p.setAttribute('data-tip', String(path))
    row.append(p)
    if (extra) row.append(el('span', 'path-meta', extra))
    return row
  }
  function rawArgsNode(argsText) {
    const d = el('details', 'raw-args')
    d.append(el('summary', '', '完整参数'))
    d.append(codeBlockNode('JSON', argsText || '', 'json'))
    return d
  }
  function buildToolBody(it, meta, a) {
    const nodes = []
    const result = it.result
    const hasResult = result !== undefined
    const done = (title, lang) => {
      if (hasResult) nodes.push(codeBlockNode(title || (it.isError ? '结果 · 出错' : '结果'), result, lang || guessOutputLang(result), { error: !!it.isError }))
      else nodes.push(el('div', 'cap', '运行中…'))
    }
    if (meta.kind === 'terminal') {
      const arg = a || {}
      const cmd = typeof arg.command === 'string' ? arg.command : (typeof arg.script === 'string' ? arg.script : '')
      if (arg.description) nodes.push(el('div', 'tool-note', String(arg.description)))
      if (cmd) nodes.push(codeBlockNode(meta.lang === 'powershell' ? 'PowerShell 命令' : '命令', cmd, meta.lang, { terminal: true }))
      if (hasResult) nodes.push(codeBlockNode(it.isError ? '输出 · 出错' : '输出', result, 'plaintext', { error: !!it.isError, terminal: true }))
      else nodes.push(el('div', 'cap', '运行中…'))
      if (!cmd && it.args) nodes.push(codeBlockNode('参数', it.args, 'json'))
      else if (it.args) nodes.push(rawArgsNode(it.args))
      return nodes
    }
    if (meta.kind === 'read') {
      const arg = a || {}
      const path = String(arg.file_path || arg.path || '')
      if (path) nodes.push(pathRowNode(path, arg.offset || arg.limit ? '起始 ' + (arg.offset || 1) + (arg.limit ? ' · ' + arg.limit + ' 行' : '') : ''))
      if (hasResult) nodes.push(codeBlockNode('内容', result, langFromPath(path) || 'plaintext'))
      else nodes.push(el('div', 'cap', '读取中…'))
      if (it.args) nodes.push(rawArgsNode(it.args))
      return nodes
    }
    if (meta.kind === 'write' || meta.kind === 'edit') {
      const arg = a || {}
      const path = String(arg.file_path || arg.path || '')
      const lang = langFromPath(path) || 'plaintext'
      if (path) nodes.push(pathRowNode(path))
      if (meta.kind === 'edit') {
        if (typeof arg.old_string === 'string' && arg.old_string !== '') nodes.push(codeBlockNode('− 替换前', arg.old_string, lang))
        if (typeof arg.new_string === 'string' && arg.new_string !== '') nodes.push(codeBlockNode('＋ 替换后', arg.new_string, lang))
      } else if (typeof arg.content === 'string' && arg.content !== '') {
        nodes.push(codeBlockNode('写入内容', arg.content, lang))
      }
      if (hasResult) nodes.push(codeBlockNode(it.isError ? '结果 · 出错' : '结果', result, 'plaintext', { error: !!it.isError }))
      else nodes.push(el('div', 'cap', '写入中…'))
      if (it.args) nodes.push(rawArgsNode(it.args))
      return nodes
    }
    if (meta.kind === 'patch') {
      if (it.args) nodes.push(rawArgsNode(it.args))
      if (hasResult) {
        const isDiff = /^(?:diff --git|@@|\+\+\+|---|\*\*\*)/m.test(String(result))
        nodes.push(codeBlockNode('变更', result, isDiff ? 'diff' : 'plaintext', { error: !!it.isError }))
      } else nodes.push(el('div', 'cap', '处理中…'))
      return nodes
    }
    if (meta.kind === 'grep' || meta.kind === 'glob') {
      const arg = a || {}
      if (arg.pattern) nodes.push(el('div', 'tool-note', '查找：' + String(arg.pattern)))
      if (arg.path) nodes.push(el('div', 'tool-note dim', '范围：' + String(arg.path)))
      done('匹配结果', 'plaintext')
      if (it.args) nodes.push(rawArgsNode(it.args))
      return nodes
    }
    if (meta.kind === 'websearch') {
      const arg = a || {}
      const q = Array.isArray(arg.queries) ? arg.queries.join(' · ') : (arg.query || '')
      if (q) nodes.push(el('div', 'tool-note', String(q)))
      done('搜索结果', 'plaintext')
      if (it.args) nodes.push(rawArgsNode(it.args))
      return nodes
    }
    if (meta.kind === 'webfetch') {
      const arg = a || {}
      if (arg.url) nodes.push(el('div', 'tool-note', String(arg.url)))
      done('网页内容', 'plaintext')
      if (it.args) nodes.push(rawArgsNode(it.args))
      return nodes
    }
    if ((meta.kind === 'hud' || meta.kind === 'screen') && a) {
      if (meta.kind === 'screen' && a.query) nodes.push(el('div', 'tool-note', '查找：' + String(a.query)))
      if (meta.kind === 'screen' && a.region) nodes.push(el('div', 'tool-note dim', '区域：' + JSON.stringify(a.region)))
      if (meta.kind === 'hud' && a.label) nodes.push(el('div', 'tool-note', String(a.label)))
      if (meta.kind === 'hud' && a.text) nodes.push(el('div', 'tool-note', String(a.text)))
    }
    if (it.args) nodes.push(codeBlockNode('参数', it.args, 'json'))
    done('结果', guessOutputLang(result))
    return nodes
  }

  function attachRowOpen(details, key) {
    details.addEventListener('toggle', () => {
      if (details.open) openRows.add(key); else openRows.delete(key)
    })
  }

  function addProcess(container, group, live) {
    if (!group.length) return
    const hasTool = group.some((x) => x.kind === 'tool')
    const start = group[0].time || 0
    let end = start
    for (const it of group) end = Math.max(end, itemEnd(it))
    const secs = Math.max(0, Math.round((end - start) / 1000))
    const details = document.createElement('details')
    details.className = 'process'
    const key = 'p:' + (group[0].key || group[0].time || 'process')
    details.dataset.key = key
    details.open = live || openRows.has(key)
    attachRowOpen(details, key)
    const summary = el('summary')
    summary.append(el('span', '', (hasTool ? '已调用工具' : '思考中') + (secs > 0 ? '，用时 ' + secs + ' 秒' : '')), el('span', 'chev', '▾'))
    details.append(summary)
    const body = el('div', 'process-body')
    details.append(body)
    for (const it of group) {
      const d = document.createElement('details')
      d.className = 'row ' + (it.kind === 'tool' ? 'tool' : 'think')
      const rkey = it.key || ('row:' + (it.time || 0) + (it.kind || ''))
      d.dataset.key = rkey
      d.open = openRows.has(rkey)
      attachRowOpen(d, rkey)
      const sm = el('summary')
      if (it.kind === 'tool') {
        const meta = toolMeta(it.name)
        const argsObj = parseToolArgs(it)
        const detail = toolDetail(it, meta, argsObj)
        const icon = meta.kind === 'terminal' ? '❯' : (meta.kind === 'read' || meta.kind === 'write' || meta.kind === 'edit' || meta.kind === 'patch') ? '▤'
          : (meta.kind === 'websearch' || meta.kind === 'webfetch') ? '◎' : (meta.kind === 'screen' || meta.kind === 'hud') ? '◉' : '✦'
        sm.append(el('span', 'ricon', icon), el('span', 'rlabel', meta.label), el('span', 'rsum', detail ? '· ' + detail : ''), el('span', 'rchev', '›'))
        d.append(sm)
        const b = el('div', 'row-body tool-body kind-' + meta.kind)
        for (const node of buildToolBody(it, meta, argsObj)) b.append(node)
        if (Array.isArray(it.images) && it.images.length) b.append(mediaGridNode(it.images))
        if (Array.isArray(it.files) && it.files.length) b.append(filesNode(it.files))
        d.append(b)
      } else {
        sm.append(el('span', 'ricon', '✧'), el('span', 'rlabel', '思考'), el('span', 'rsum', '· ' + firstLine(it.text).slice(0, 220)), el('span', 'rchev', '›'))
        d.append(sm)
        d.append(el('div', 'row-body', it.text || ''))
      }
      body.append(d)
    }
    container.append(details)
  }

  function showDrawerToast(text) {
    let node = $('drawerToast')
    if (!node) {
      node = el('div', '', '')
      node.id = 'drawerToast'
      node.setAttribute('role', 'status')
      document.body.append(node)
    }
    node.textContent = text
    node.classList.add('show')
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toastTimer = 0; node.classList.remove('show') }, 1800)
  }
  async function copyText(text) {
    const s = String(text ?? '')
    if (!s) return false
    try { await navigator.clipboard.writeText(s); return true } catch { }
    try {
      const ta = document.createElement('textarea')
      ta.value = s
      ta.style.position = 'fixed'
      ta.style.left = '-9999px'
      ta.style.top = '0'
      document.body.append(ta)
      ta.focus()
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch { return false }
  }
  function humanBytes(n) {
    const v = Number(n) || 0
    if (!v) return ''
    if (v < 1024) return v + ' B'
    if (v < 1024 * 1024) return (v / 1024).toFixed(v < 10240 ? 1 : 0).replace(/\.0$/, '') + ' KB'
    return (v / 1024 / 1024).toFixed(1).replace(/\.0$/, '') + ' MB'
  }
  function mediaGridNode(images, extraClass) {
    const grid = el('div', 'media-grid' + (images.length === 1 ? ' single' : '') + (extraClass ? ' ' + extraClass : ''))
    for (const img of images) {
      const btn = el('button', 'media-item')
      btn.type = 'button'
      btn.dataset.openImage = img.attachmentId
      const src = assetMap.get(img.attachmentId)
      if (src) {
        const im = document.createElement('img')
        im.src = src
        im.alt = img.name || '图片附件'
        im.draggable = false
        btn.append(im)
      } else {
        btn.classList.add(img.status === 'error' ? 'failed' : 'loading')
        btn.append(el('span', 'media-placeholder', img.status === 'error' ? '图片无法预览' : '正在载入图片…'))
      }
      const meta = el('span', 'media-meta', img.width && img.height ? img.width + ' × ' + img.height : '图片')
      btn.append(meta)
      btn.setAttribute('aria-label', '查看图片' + (img.name ? '：' + img.name : ''))
      grid.append(btn)
    }
    return grid
  }
  function filesNode(files) {
    const list = el('div', 'file-list')
    for (const f of files) {
      const btn = el('button', 'file-chip')
      btn.type = 'button'
      btn.dataset.openFile = f.attachmentId
      const ext = (String(f.name || '').match(/\.([a-z0-9]{1,5})$/i) || [, 'FILE'])[1].toUpperCase().slice(0, 4)
      btn.append(el('span', 'file-ext', ext))
      const text = el('span', 'file-text')
      text.append(el('span', 'file-name', f.name || '附件'))
      if (f.bytes) text.append(el('span', 'file-size', humanBytes(f.bytes)))
      btn.append(text)
      btn.append(el('span', 'file-open', '↗'))
      btn.setAttribute('data-tip', '打开附件：' + (f.name || ''))
      btn.setAttribute('aria-label', '打开附件：' + (f.name || ''))
      list.append(btn)
    }
    return list
  }
  function messageActionsNode(role, text, key) {
    const bar = el('div', 'msg-actions')
    if (text) {
      const cp = el('button', 'msg-act', '复制')
      cp.type = 'button'
      cp.setAttribute('aria-label', '复制这条消息')
      cp.addEventListener('click', async () => {
        const ok = await copyText(text)
        if (ok) {
          const old = cp.textContent
          cp.textContent = '已复制'
          cp.classList.add('done')
          showDrawerToast('已复制')
          setTimeout(() => { if (cp.isConnected) { cp.textContent = old; cp.classList.remove('done') } }, 1200)
        } else {
          showDrawerToast('复制失败，请直接选中文字复制')
        }
      })
      bar.append(cp)
      if (role === 'assistant') {
        const fu = el('button', 'msg-act', '追问')
        fu.type = 'button'
        fu.setAttribute('aria-label', '追问这条回复')
        fu.addEventListener('click', () => startFollowUp(text))
        bar.append(fu)
      }
    }
    return bar
  }
  function startFollowUp(text) {
    const snippet = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 170)
    if (!snippet) return
    replyTo = { snippet }
    replySnippet.textContent = snippet
    replyContext.hidden = false
    prompt.placeholder = '追问这条回复…'
    prompt.focus()
    hideTip()
  }
  function clearReplyTo() {
    replyTo = null
    replyContext.hidden = true
    prompt.placeholder = '发送消息'
  }
  function openImageLightbox(id) {
    let img = null
    for (const it of (Array.isArray(state.items) ? state.items : [])) {
      if (Array.isArray(it.images)) for (const x of it.images) if (x.attachmentId === id) { img = x; break }
      if (img) break
    }
    const src = assetMap.get(id)
    if (!src) { showDrawerToast('图片还在载入…'); return }
    const box = el('div', 'lightbox')
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', '图片预览')
    const stage = el('div', 'lightbox-stage')
    const image = document.createElement('img')
    image.src = src
    image.alt = img?.name || '图片附件'
    image.draggable = false
    stage.append(image)
    const foot = el('div', 'lightbox-foot')
    foot.append(el('span', 'lightbox-name', (img?.name || '图片') + (img?.width && img?.height ? ' · ' + img.width + '×' + img.height : '')))
    const close = el('button', 'lightbox-close', '关闭')
    close.type = 'button'
    foot.append(close)
    box.append(stage, foot)
    const dismiss = () => { box.remove(); document.removeEventListener('keydown', onKey) }
    const onKey = (ev) => { if (ev.key === 'Escape') dismiss() }
    close.addEventListener('click', dismiss)
    box.addEventListener('click', (ev) => { if (ev.target === box || ev.target === stage) dismiss() })
    document.addEventListener('keydown', onKey)
    document.body.append(box)
  }

  function parseRecommended(label) {
    const s = String(label || '')
    const m = s.match(/^(.*?)\s*[（(]Recommended[）)]\s*$/i)
    return m ? { label: m[1], recommended: true } : { label: s, recommended: false }
  }
  function draftAnswered(d) {
    return Boolean(d && (d.selected.length > 0 || String(d.custom || '').trim() !== ''))
  }
  function postChatAction(action) {
    try { window.chrome.webview.postMessage('action|' + b64(JSON.stringify(action))) } catch { }
  }
  function gateDismissButton(onClick, tip, ariaLabel) {
    const btn = el('button', 'gate-close', '×')
    btn.type = 'button'
    btn.dataset.tip = tip
    btn.setAttribute('aria-label', ariaLabel || tip)
    btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); onClick() })
    return btn
  }
  function syncQuestionUi() {
    const q = state.question
    if (!q || !Array.isArray(q.questions) || !q.questions.length) { questionUi = null; return }
    if (!questionUi || questionUi.id !== q.id) {
      questionUi = {
        id: q.id, questions: q.questions,
        drafts: q.questions.map(() => ({ selected: [], custom: '' })),
        index: 0, busy: false, error: '', hostError: '',
      }
    } else {
      questionUi.questions = q.questions
    }
    const hostError = typeof q.error === 'string' ? q.error : ''
    if (hostError && hostError !== questionUi.hostError) {
      questionUi.error = hostError
      questionUi.busy = false
    }
    questionUi.hostError = hostError
  }
  function renderQuestionCard(force) {
    const q = state.question
    if (!q || !questionUi || !questionUi.questions.length) {
      questionCard.hidden = true
      questionCard.replaceChildren()
      questionCardKey = ''
      dismissedQuestionId = ''
      return
    }
    if (dismissedQuestionId === questionUi.id) {
      questionCard.hidden = true
      questionCard.replaceChildren()
      questionCardKey = ''
      return
    }
    const hostErr = typeof q.error === 'string' ? q.error : ''
    const key = [questionUi.id, questionUi.index, questionUi.busy ? 1 : 0, questionUi.error || '', hostErr, questionUi.questions.length].join('|')
    if (!force && key === questionCardKey) return
    questionCardKey = key
    questionCard.hidden = false
    const items = questionUi.questions
    const idx = Math.max(0, Math.min(items.length - 1, questionUi.index))
    questionUi.index = idx
    const item = items[idx]
    const draft = questionUi.drafts[idx]
    const question = el('div', 'gate-inner')
    const top = el('div', 'gate-top')
    top.append(el('span', 'gate-icon', '?'), el('span', 'gate-kicker', item.intentKind === 'plan-review' ? '需要你确认方案' : '需要你的回答'),
      el('span', 'gate-progress', items.length > 1 ? (idx + 1) + ' / ' + items.length : '待回答'))
    top.append(gateDismissButton(() => {
      if (!questionUi) return
      dismissedQuestionId = questionUi.id
      renderQuestionCard(true)
    }, '关闭提问提示（不提交答案；可在 DSH 原生卡处理）', '关闭提问提示'))
    question.append(top)
    if (item.header) question.append(el('div', 'gate-header', item.header))
    question.append(el('div', 'gate-question', item.question))
    if (item.detail) question.append(el('div', 'gate-detail', item.detail))
    const opts = Array.isArray(item.options) ? item.options : []
    if (opts.length) {
      const box = el('div', 'q-options')
      box.setAttribute('role', item.multiSelect === true ? 'group' : 'radiogroup')
      opts.forEach((o, oi) => {
        const selected = draft.selected.includes(o.label)
        const btn = el('button', 'q-option' + (selected ? ' selected' : ''))
        btn.type = 'button'
        btn.setAttribute('role', item.multiSelect === true ? 'checkbox' : 'radio')
        btn.setAttribute('aria-checked', String(selected))
        btn.dataset.label = o.label
        btn.disabled = questionUi.busy
        btn.append(el('span', 'q-mark', item.multiSelect === true ? (selected ? '✓' : '') : String(oi + 1)))
        const copy = el('span', 'q-copy')
        const parsedLabel = parseRecommended(o.label)
        btn.setAttribute('aria-label', '选项：' + parsedLabel.label + (o.description ? ' — ' + o.description : ''))
        const labelRow = el('span', 'q-label-row')
        labelRow.append(el('span', 'q-label', parsedLabel.label))
        if (parsedLabel.recommended) labelRow.append(el('span', 'q-recommended', '推荐'))
        copy.append(labelRow)
        if (o.description) copy.append(el('span', 'q-desc', o.description))
        btn.append(copy)
        btn.addEventListener('click', () => {
          if (!questionUi || questionUi.busy) return
          if (item.multiSelect === true) {
            draft.selected = draft.selected.includes(o.label) ? draft.selected.filter((x) => x !== o.label) : [...draft.selected, o.label]
          } else {
            draft.selected = draft.selected.includes(o.label) ? [] : [o.label]
            draft.custom = ''
          }
          questionUi.error = ''
          renderQuestionCard(true)
        })
        box.append(btn)
      })
      question.append(box)
    }
    const custom = el('textarea', 'q-custom')
    custom.rows = 2
    custom.value = draft.custom || ''
    custom.placeholder = opts.length ? '或者自己写一个回答…' : '写出你的回答…'
    custom.setAttribute('aria-label', '自定义回答')
    custom.disabled = questionUi.busy
    custom.addEventListener('input', () => {
      draft.custom = custom.value
      if (item.multiSelect !== true && custom.value.trim()) {
        draft.selected = []
        for (const b of questionCard.querySelectorAll('.q-option')) {
          b.classList.remove('selected')
          b.setAttribute('aria-checked', 'false')
        }
      }
      questionUi.error = ''
      const err = questionCard.querySelector('.q-error')
      if (err) { err.hidden = true; err.textContent = '' }
    })
    question.append(custom)
    if (questionUi.error) question.append(el('div', 'q-error', questionUi.error))
    const foot = el('div', 'gate-actions')
    const cancel = el('button', 'gate-quiet', '取消')
    cancel.type = 'button'
    cancel.disabled = questionUi.busy
    cancel.addEventListener('click', () => {
      if (!questionUi || questionUi.busy) return
      const id = questionUi.id
      questionUi.busy = true
      renderQuestionCard(true)
      postChatAction({ type: 'question-cancel', id })
    })
    foot.append(cancel, el('span', 'gate-spacer'))
    if (idx > 0) {
      const prev = el('button', 'gate-nav', '上一题')
      prev.type = 'button'
      prev.disabled = questionUi.busy
      prev.addEventListener('click', () => { if (!questionUi) return; questionUi.index = idx - 1; questionUi.error = ''; renderQuestionCard(true) })
      foot.append(prev)
    }
    const last = idx === items.length - 1
    const go = el('button', 'gate-primary', questionUi.busy ? '提交中…' : (last ? '提交回答' : '下一题'))
    go.type = 'button'
    go.disabled = questionUi.busy
    go.addEventListener('click', () => {
      if (!questionUi || questionUi.busy) return
      if (!draftAnswered(draft)) { questionUi.error = '先选一个选项，或者写一句回答。'; renderQuestionCard(true); return }
      if (!last) { questionUi.index = idx + 1; questionUi.error = ''; renderQuestionCard(true); return }
      const missing = questionUi.drafts.findIndex((d) => !draftAnswered(d))
      if (missing >= 0) { questionUi.index = missing; questionUi.error = '还有题目没有回答。'; renderQuestionCard(true); return }
      const answers = questionUi.questions.map((qq, i) => {
        const d = questionUi.drafts[i]
        const ct = String(d.custom || '').trim()
        let selected = d.selected.slice()
        if (ct && qq.multiSelect !== true) selected = []
        return { id: qq.id, selected, ...(ct ? { custom: ct } : {}) }
      })
      questionUi.busy = true
      questionUi.error = ''
      questionUi.hostError = ''
      const id = questionUi.id
      renderQuestionCard(true)
      postChatAction({ type: 'question-answer', id, answers })
    })
    foot.append(go)
    question.append(foot)
    questionCard.replaceChildren(question)
  }
  function queueAction(type, id) {
    if (queueActionPending) return
    queueActionPending = id
    renderQueueCard(true)
    setTimeout(() => { queueActionPending = ''; renderQueueCard(true) }, 1500)
    postChatAction({ type, id })
  }

  function renderQueueCard(force) {
    const q = Array.isArray(state.queue) ? state.queue : []
    if (!q.length) {
      queueCard.hidden = true
      queueCard.replaceChildren()
      queueCard.classList.remove('is-collapsed')
      queueCardKey = ''
      queueCollapsed = false
      return
    }
    const key = (queueCollapsed ? 'c|' : 'e|') + JSON.stringify(q.map(x => [x.id, x.text, x.canSteer ? 1 : 0]))
    if (!force && key === queueCardKey) return
    queueCardKey = key
    queueCard.hidden = false
    queueCard.classList.toggle('is-collapsed', queueCollapsed)
    const card = el('div', 'gate-inner')
    const top = el('div', 'gate-top')
    top.append(el('span', 'gate-icon', '…'), el('span', 'gate-kicker', '消息排队中'), el('span', 'gate-progress', q.length + ' 条'))
    const toggle = el('button', 'gate-toggle', queueCollapsed ? '展开' : '收起')
    toggle.type = 'button'
    toggle.setAttribute('aria-expanded', String(!queueCollapsed))
    toggle.setAttribute('aria-label', queueCollapsed ? '展开排队消息' : '收起排队消息')
    toggle.dataset.tip = queueCollapsed ? '展开排队消息' : '先收起排队消息，继续看会话'
    toggle.addEventListener('click', () => { queueCollapsed = !queueCollapsed; renderQueueCard(true) })
    top.append(toggle)
    card.append(top)
    if (queueCollapsed) {
      queueCard.replaceChildren(card)
      return
    }
    for (const it of q) {
      const row = el('div', 'q-queue-row')
      const state = el('span', 'q-state')
      state.setAttribute('data-tip', '等待发送')
      state.append(el('i', 'q-dot'), el('span', null, '等待'))
      row.append(state)
      row.append(el('div', 'q-queue-text', String(it.text || '（空消息）')))
      const act = el('div', 'q-queue-actions')
      const pending = queueActionPending === it.id
      if (it.canSteer) {
        const b = el('button', 'gate-primary', pending ? '…' : '置顶')
        b.type = 'button'
        b.disabled = pending || !!queueActionPending
        b.setAttribute('data-tip', '立即插到当前处理中（steer）')
        b.addEventListener('click', () => queueAction('queue-steer', it.id))
        act.append(b)
      }
      const d = el('button', 'gate-danger', pending ? '…' : '删除')
      d.type = 'button'
      d.disabled = pending || !!queueActionPending
      d.setAttribute('data-tip', '删除这条排队消息')
      d.addEventListener('click', () => queueAction('queue-remove', it.id))
      act.append(d)
      row.append(act)
      card.append(row)
    }
    queueCard.replaceChildren(card)
  }

  function renderAuthNotice(force) {
    const n = state.authNotice
    if (!n || !n.title) {
      authNotice.hidden = true
      authNotice.replaceChildren()
      authNoticeKey = ''
      dismissedAuthKey = ''
      return
    }
    const key = [n.kind || '', n.title || '', n.detail || '', n.questionId || '', n.approve || '', n.reject || '', n.approveText || '', n.id || ''].join('|')
    if (!force && key === authNoticeKey) return
    authNoticeKey = key
    if (dismissedAuthKey === key) {
      authNotice.hidden = true
      authNotice.replaceChildren()
      return
    }
    authNotice.hidden = false
    const card = el('div', 'gate-inner')
    const top = el('div', 'gate-top')
    top.append(el('span', 'gate-icon warn', '!'), el('span', 'gate-kicker', '需要你的授权'), el('span', 'gate-progress', '等待确认'))
    top.append(gateDismissButton(() => { dismissedAuthKey = key; renderAuthNotice(true) },
      '关闭授权提示（不提交，也不会替你拒绝）', '关闭授权提示'))
    card.append(top)
    card.append(el('div', 'approval-text', n.title || ''))
    if (n.detail) {
      const d = el('div', 'approval-text', n.detail)
      d.style.fontSize = '11.5px'
      d.style.color = 'var(--muted)'
      d.style.marginTop = '3px'
      card.append(d)
    }
    if (n.questionId && n.approve && n.reject) {
      const foot = el('div', 'gate-actions')
      foot.append(el('span', 'gate-spacer'))
      const reject = el('button', 'gate-danger', '拒绝')
      reject.type = 'button'
      reject.addEventListener('click', () => {
        postChatAction({ type: 'question-answer', id: n.id, answers: [{ id: n.questionId, selected: [n.reject] }] })
      })
      const allow = el('button', 'gate-primary', n.approveText || '允许')
      allow.type = 'button'
      allow.addEventListener('click', () => {
        postChatAction({ type: 'question-answer', id: n.id, answers: [{ id: n.questionId, selected: [n.approve] }] })
      })
      foot.append(reject, allow)
      card.append(foot)
    } else {
      const hint = el('div', 'approval-text', '请到 DSH 的授权卡上选择「允许」或「拒绝」，处理后这里会自动消失。')
      hint.style.fontSize = '11.5px'
      hint.style.color = 'var(--muted)'
      hint.style.marginTop = '6px'
      card.append(hint)
    }
    authNotice.replaceChildren(card)
  }

  function renderApprovalCard(force) {
    const a = state.approval
    if (!a) {
      approvalCard.hidden = true
      approvalCard.replaceChildren()
      approvalCardKey = ''
      approvalBusy = false
      approvalSeenId = ''
      dismissedApprovalId = ''
      return
    }
    if (a.id !== approvalSeenId) { approvalSeenId = a.id; approvalBusy = false }
    if (dismissedApprovalId === a.id) {
      approvalCard.hidden = true
      approvalCard.replaceChildren()
      approvalCardKey = ''
      return
    }
    const key = a.id + '|' + (approvalBusy ? 1 : 0)
    if (!force && key === approvalCardKey) return
    approvalCardKey = key
    approvalCard.hidden = false
    const card = el('div', 'gate-inner')
    const top = el('div', 'gate-top')
    top.append(el('span', 'gate-icon warn', '!'), el('span', 'gate-kicker', '需要你的批准'), el('span', 'gate-progress', '待确认'))
    top.append(gateDismissButton(() => { dismissedApprovalId = a.id; renderApprovalCard(true) },
      '关闭审批提示（不提交决定；可在 DSH 原生卡处理）', '关闭审批提示'))
    card.append(top)
    const tool = el('div', 'approval-tool')
    tool.append(el('span', 'approval-tool-label', '工具'), el('code', 'approval-tool-name', a.toolName || '工具'))
    card.append(tool)
    card.append(el('div', 'approval-text', a.text || ''))
    const foot = el('div', 'gate-actions')
    foot.append(el('span', 'gate-spacer'))
    const reject = el('button', 'gate-danger', '拒绝')
    reject.type = 'button'
    reject.disabled = approvalBusy
    reject.addEventListener('click', () => answerApproval('rejected'))
    const allow = el('button', 'gate-primary', approvalBusy ? '处理中…' : '允许本次')
    allow.type = 'button'
    allow.disabled = approvalBusy
    allow.addEventListener('click', () => answerApproval('allowed-once'))
    foot.append(reject, allow)
    card.append(foot)
    approvalCard.replaceChildren(card)
  }
  function answerApproval(outcome) {
    const a = state.approval
    if (!a || approvalBusy) return
    approvalBusy = true
    renderApprovalCard(true)
    postChatAction({ type: 'approval-answer', id: a.id, outcome })
  }
  function updateJumpButton() {
    const gap = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight
    jumpBottom.hidden = transcript.clientHeight < 140 || gap <= 60
  }
  function scrollToBottom(smooth) {
    followBottom = true
    scrollGuardUntil = performance.now() + (smooth ? 520 : 0)
    if (smooth && typeof transcript.scrollTo === 'function') transcript.scrollTo({ top: transcript.scrollHeight, behavior: 'smooth' })
    else transcript.scrollTop = transcript.scrollHeight
    updateJumpButton()
  }

  // P4: compact "this turn" action receipt; lives in the existing drawer DOM, never a second window.
  function renderTurnTrace() {
    const list = Array.isArray(state.trace) ? state.trace : []
    if (!list.length) { turnTrace.hidden = true; turnTraceActions.hidden = true; turnTraceList.replaceChildren(); return }
    turnTrace.hidden = false
    turnTraceActions.hidden = false
    const last = list[list.length - 1]
    traceRetry.hidden = !(last && (last.ok === false || last.phase === 'error' || last.phase === 'waiting'))
    const frag = document.createDocumentFragment()
    for (const item of list.slice(-12)) {
      const li = el('li', 'trace-item' + (item.phase === 'error' ? ' trace-error' : ''), String(item.text || ''))
      frag.append(li)
    }
    turnTraceList.replaceChildren(frag)
    const sum = turnTrace.querySelector('summary')
    if (sum) sum.textContent = '本轮足迹 · ' + list.length + ' 步'
  }

  function render() {
    const restState = Object.assign({}, state)
    delete restState.streaming
    delete restState.items
    const layoutSig = JSON.stringify(restState) + '|' + (state.itemsRev == null ? '' : state.itemsRev)
    if (lastLayoutSig !== null && layoutSig === lastLayoutSig) {
      renderStreamingOnly()
      return
    }
    lastLayoutSig = layoutSig
    const stick = followBottom
    const prevScrollTop = transcript.scrollTop
    // v0.33.5：顶栏只放 2–6 字的自定义短名（v0.33.7 起默认「主会话」）；完整会话名走悬停 tooltip / aria-label，永不挤压顶栏。
    const shortTitle = String(state.drawerLabel || '主会话').trim() || '主会话'
    const fullTitle = String(state.title || '').trim()
    titleEl.textContent = shortTitle
    if (fullTitle) titleEl.setAttribute('data-tip', '当前会话：' + fullTitle)
    else titleEl.removeAttribute('data-tip')
    titleEl.setAttribute('aria-label', fullTitle ? '当前会话：' + fullTitle : shortTitle)
    const perm = state.permission || { current: '', options: [] }
    const permOptions = Array.isArray(perm.options) ? perm.options : []
    const permCurrent = permOptions.find((o) => o.value === perm.current)
    const permLabel = permCurrent ? permCurrent.name : (perm.current === 'custom' ? '自定义' : (perm.current || '权限'))
    permissionName.textContent = permLabel
    permissionBtn.dataset.tip = '切换会话权限 · 当前：' + permLabel
    permissionBtn.setAttribute('aria-label', '当前会话权限：' + permLabel + '，点击切换')
    const voice = state.voiceState || 'idle'
    const voiceLabels = { listening: '在听', confirming: '快好了… 继续说就还在听', thinking: '正在识别…', speaking: '朗读中' }
    const activeText = voice !== 'idle' ? (voiceLabels[voice] || voice) : (state.busy ? '处理中' : '')
    const active = activeText.length > 0
    const listening = voice === 'listening' || voice === 'confirming'
    const spinning = voice === 'thinking' || (state.busy && voice === 'idle')
    const showDot = !active || voice === 'listening' || voice === 'speaking'
    titleEl.hidden = active
    dot.hidden = !showDot
    spinner.hidden = !spinning
    status.hidden = !active
    status.textContent = activeText
    micBtn.classList.toggle('active', voice === 'listening' || voice === 'confirming' || voice === 'thinking' || voice === 'speaking')
    micBtn.classList.toggle('listening', listening)
    const micTip = voice === 'listening' ? '停止并识别'
      : voice === 'confirming' ? '立即识别'
      : voice === 'speaking' ? '打断朗读，开始说'
        : voice === 'thinking' ? '正在识别… 要取消请点红方块' : '点一下开始录音'
    micBtn.dataset.tip = micTip
    micBtn.setAttribute('aria-label', micTip)
    composerEl.classList.toggle('listening', listening)
    voicewave.hidden = !listening
    prompt.style.visibility = listening ? 'hidden' : ''
    if (listening) { if (!voiceRaf) voiceRaf = requestAnimationFrame(waveTick) }
    prompt.placeholder = voice === 'listening' ? '正在听… 请说' : voice === 'confirming' ? '快好了… 继续说就还在听' : voice === 'thinking' ? '正在识别…' : voice === 'speaking' ? '正在朗读…' : '发送消息'
    stopBtn.hidden = !state.busy
    const speaking = voice === 'speaking'
    send.hidden = listening || speaking
    voiceStop.hidden = !(listening || voice === 'thinking')
    voiceStop.dataset.tip = '取消这次语音（不发送）'
    voiceStop.setAttribute('aria-label', '取消这次语音，不发送')
    speakStop.hidden = !speaking
    const frag = document.createDocumentFragment()
    if (loading) frag.append(el('div', 'loading', '正在载入对话…'))
    let group = []
    const flush = (live) => { addProcess(frag, group, live); group = [] }
    const items = Array.isArray(state.items) ? state.items : []
    let lastProcessIndex = -1
    for (let i = 0; i < items.length; i++) if (items[i].kind === 'thinking' || items[i].kind === 'tool') lastProcessIndex = i
    let currentIndexOfProcess = -1
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      if (!it) continue
      if (it.kind === 'thinking' || it.kind === 'tool') {
        group.push(it)
        currentIndexOfProcess = i
        continue
      }
      flush(state.busy && currentIndexOfProcess === lastProcessIndex && currentIndexOfProcess >= 0)
      currentIndexOfProcess = -1
      if (it.kind === 'user') {
        const row = el('div', 'user-row')
        const bubble = el('div', 'user-bubble' + (it.images || it.files ? ' has-media' : ''))
        if (it.text) bubble.append(el('div', 'user-text', it.text))
        if (Array.isArray(it.images) && it.images.length) bubble.append(mediaGridNode(it.images))
        if (Array.isArray(it.files) && it.files.length) bubble.append(filesNode(it.files))
        row.append(bubble)
        row.append(messageActionsNode('user', it.text || '', it.key))
        frag.append(row)
      } else if (it.kind === 'assistant') {
        const wrap = el('div', 'assistant-wrap')
        const node = el('div', 'assistant-block md')
        node.innerHTML = mdToHtml(it.text || '')
        typesetMath(node)
        if (Array.isArray(it.images) && it.images.length) node.append(mediaGridNode(it.images, 'assistant-media'))
        if (Array.isArray(it.files) && it.files.length) node.append(filesNode(it.files))
        if (it.usage) {
          const total = it.usage.totalTokens || 0
          const pill = fmtTokens(total)
          if (pill) {
            const u = el('div', 'usage')
            u.append(el('span', 'uicon', '◷'), el('span', '', pill))
            u.dataset.tip = '本轮 token 用量'
            node.append(u)
          }
        }
        wrap.append(node)
        wrap.append(messageActionsNode('assistant', it.text || '', it.key))
        frag.append(wrap)
      }
    }
    flush(state.busy && currentIndexOfProcess === lastProcessIndex && currentIndexOfProcess >= 0)
    if (state.streaming) {
      const node = el('div', 'assistant-block md streaming')
      node.innerHTML = mdToHtml(state.streaming)
      typesetMath(node)
      frag.append(node)
    }
    const backgrounds = Array.isArray(state.backgrounds) ? state.backgrounds : []
    for (const bg of backgrounds) {
      if (!bg) continue
      const row = el('div', 'bgrow')
      const stateText = bg.status === 'running' ? '运行中' : bg.status === 'done' ? '已完成' : bg.status === 'cancelled' ? '已取消' : bg.status === 'error' ? '失败' : bg.status || ''
      row.append(el('span', 'bgicon', '◈'), el('span', 'bgtext', '后台 · ' + (bg.task || '')), el('span', 'bgstate ' + bg.status, stateText))
      frag.append(row)
    }
    if (!frag.childNodes.length) frag.append(el('div', 'empty', '还没有消息。\n在下方发送消息，开始对话。'))
    transcript.replaceChildren(frag)
    renderTurnTrace()
    if (stick || state.justOpened) { transcript.scrollTop = transcript.scrollHeight; followBottom = true }
    else transcript.scrollTop = Math.max(0, Math.min(prevScrollTop, transcript.scrollHeight - transcript.clientHeight))
    renderQuestionCard(false)
    renderApprovalCard(false)
    renderAuthNotice(false)
    renderQueueCard(false)
    updateJumpButton()
    if (menuOpen) renderPermissionMenu()
  }

  function renderStreamingOnly() {
    const stick = followBottom
    let node = transcript.querySelector('.assistant-block.streaming')
    if (state.streaming) {
      if (!node) {
        node = el('div', 'assistant-block md streaming')
        transcript.append(node)
      }
      node.innerHTML = mdToHtml(state.streaming)
      typesetMath(node)
    } else if (node) {
      node.remove()
    if (!transcript.childNodes.length) transcript.append(el('div', 'empty', '还没有消息。\n在下方发送消息，开始对话。'))
    }
    if (stick) transcript.scrollTop = transcript.scrollHeight
    updateJumpButton()
  }

  function renderPermissionMenu() {
    const perm = state.permission || { current: '', options: [] }
    const list = Array.isArray(perm.options) ? perm.options : []
    menu.replaceChildren()
    if (!list.length) {
      menu.append(el('div', 'loading', '权限选项加载中…'))
      return
    }
    for (const s of list) {
      const b = el('button', 'permissionitem' + (s.value === perm.current ? ' active' : ''))
      b.type = 'button'
      b.append(el('span', 'stitle', s.name || s.value))
      if (s.description) b.append(el('span', 'smeta', s.description))
      b.addEventListener('click', () => {
        menuOpen = false
        menu.hidden = true
        permissionBtn.setAttribute('aria-expanded', 'false')
        window.chrome.webview.postMessage('perm|' + s.value)
      })
      menu.append(b)
    }
  }

  const apply = (next) => {
    if (!next || next.viewProtocol !== 2) return
    state = Object.assign({ title: '工作台', busy: false, items: [] }, next || {})
    loading = Boolean(state.loading)
    const theme = state.theme === 'dark' || state.theme === 'light'
      ? state.theme : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    document.documentElement.dataset.theme = theme
    document.body.dataset.theme = theme
    syncQuestionUi()
    render()
  }
  window.saDrawer = {
    apply,
    focusInput() { prompt.focus() },
    resetFocus() { hideTip(); lastPointerMoveAt = 0; try { const a = document.activeElement; if (a && a !== document.body) a.blur() } catch { } },
    setVoice() {},
  }
  window.chrome.webview.addEventListener('message', (ev) => {
    const data = ev.data
    if (typeof data === 'string' && data.startsWith('ASSET\t')) {
      const parts = data.split('\t')
      if (parts.length >= 3) {
        assetMap.set(parts[1], parts.slice(2).join('\t'))
        lastLayoutSig = null
        render()
      }
      return
    }
    if (data && data.type === 'state') apply(data)
    else if (data && data.type === 'voicelevel') setVoiceLevel(data.value)
  })
  send.disabled = true
  prompt.addEventListener('input', () => {
    send.disabled = prompt.value.trim().length === 0
    prompt.style.height = '34px'
    prompt.style.height = Math.min(104, Math.max(34, prompt.scrollHeight)) + 'px'
  })
  prompt.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault()
      submit()
    }
  })
  // v0.34：overlay 是 WS_EX_NOACTIVATE 的浮窗，点 WebView 里的输入框不会自动成为前台；
  // 主动请求宿主把窗口带到前台，键盘才会真正到输入框（主输入框、追问、问题卡自定义答案都适用）。
  document.addEventListener('pointerdown', (ev) => {
    try {
      const t = ev.target && ev.target.closest ? ev.target : null
      if (t && t.closest('input, textarea, select, [contenteditable="true"]')) window.chrome.webview.postMessage('focus')
    } catch { }
  }, true)
  $('composer').addEventListener('submit', (ev) => { ev.preventDefault(); submit() })
  $('close').addEventListener('click', () => window.chrome.webview.postMessage('close'))
  $('traceRetry').addEventListener('click', (ev) => { ev.stopPropagation(); postChatAction({ type: 'trace-retry' }) })
  $('traceStop').addEventListener('click', (ev) => { ev.stopPropagation(); postChatAction({ type: 'trace-stop' }) })
  $('traceHandover').addEventListener('click', (ev) => { ev.stopPropagation(); postChatAction({ type: 'trace-handover' }) })
  stopBtn.addEventListener('click', () => window.chrome.webview.postMessage('stop'))
  micBtn.addEventListener('click', () => window.chrome.webview.postMessage('voice'))
  voiceStop.addEventListener('click', () => window.chrome.webview.postMessage('voicecancel'))
  speakStop.addEventListener('click', () => window.chrome.webview.postMessage('speechstop'))
  const closePermissionMenu = () => {
    menuOpen = false
    menu.hidden = true
    permissionBtn.setAttribute('aria-expanded', 'false')
  }
  permissionBtn.addEventListener('click', () => {
    menuOpen = !menuOpen
    menu.hidden = !menuOpen
    permissionBtn.setAttribute('aria-expanded', String(menuOpen))
    if (menuOpen) { hideTip(); renderPermissionMenu() }
  })
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { hideTip(); if (menuOpen) closePermissionMenu() }
  })
  document.addEventListener('pointerdown', (ev) => {
    hideTip()
    if (menuOpen && !ev.target.closest('#permissionmenu') && !ev.target.closest('#permission')) closePermissionMenu()
  }, true)
  document.addEventListener('pointermove', () => { lastPointerMoveAt = performance.now() }, { passive: true })
  document.addEventListener('pointerover', (ev) => {
    const target = ev.target.closest && ev.target.closest('[data-tip]')
    if (target && performance.now() - lastPointerMoveAt <= 250) showTip(target)
    else if (tipFor) hideTip()
  })
  document.addEventListener('pointerout', (ev) => {
    const target = ev.target.closest && ev.target.closest('[data-tip]')
    if (target && !target.contains(ev.relatedTarget)) hideTip()
  })
  document.addEventListener('focusin', (ev) => {
    const target = ev.target.closest && ev.target.closest('[data-tip]')
    let visible = false
    try { visible = Boolean(target && target.matches(':focus-visible')) } catch { }
    if (target && visible) showTip(target)
    else hideTip()
  })
  document.addEventListener('focusout', hideTip)
  document.addEventListener('scroll', hideTip, true)
  transcript.addEventListener('scroll', () => {
    const gap = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight
    if (performance.now() >= scrollGuardUntil) followBottom = gap < 70
    if (gap < 70) followBottom = true
    updateJumpButton()
  }, { passive: true })
  jumpBottom.addEventListener('click', () => scrollToBottom(true))
  try { replyCancel.addEventListener('click', () => { clearReplyTo(); prompt.focus() }) } catch { }
  transcript.addEventListener('click', (ev) => {
    const copyBtn = ev.target && ev.target.closest ? ev.target.closest('[data-copy-code]') : null
    if (copyBtn) {
      const block = copyBtn.closest('.codeblock')
      const codeEl = block ? block.querySelector('pre.code code') : null
      if (!codeEl) return
      void copyText(codeEl.textContent || '').then((ok) => {
        if (ok) {
          const old = copyBtn.textContent
          copyBtn.textContent = '已复制'
          copyBtn.classList.add('done')
          showDrawerToast('已复制代码')
          setTimeout(() => { if (copyBtn.isConnected) { copyBtn.textContent = old; copyBtn.classList.remove('done') } }, 1200)
        } else showDrawerToast('复制失败，请直接选中文字复制')
      })
      return
    }
    const imageBtn = ev.target && ev.target.closest ? ev.target.closest('[data-open-image]') : null
    if (imageBtn) { openImageLightbox(imageBtn.dataset.openImage); return }
    const fileBtn = ev.target && ev.target.closest ? ev.target.closest('[data-open-file]') : null
    if (fileBtn) { postChatAction({ type: 'open-attachment', attachmentId: fileBtn.dataset.openFile }); return }
  })
  function submit() {
    const text = prompt.value.trim()
    if (!text) return
    let outgoing = text
    if (replyTo && replyTo.snippet) outgoing = '追问你刚才这条：\n「' + replyTo.snippet + '」\n\n' + text
    clearReplyTo()
    prompt.value = ''
    prompt.style.height = '34px'
    send.disabled = true
    window.chrome.webview.postMessage('submit|' + b64(outgoing))
    followBottom = true
    try { transcript.scrollTop = transcript.scrollHeight } catch { }
    prompt.focus()
  }
})()
