
    function useSnapshot() {
      const [, setTick] = React.useState(0)
      React.useEffect(() => {
        const fn = () => setTick(t => t + 1)
        subscribers.add(fn)
        return () => { subscribers.delete(fn) }
      }, [])
      return snapshot
    }

    async function fetchJson(url) {
      const res = await fetch(url, { cache: 'no-store' })
      const text = await res.text()
      let data = null
      try { data = text ? JSON.parse(text) : null } catch { data = null }
      if (!res.ok) throw new Error((data && (data.error || data.message)) || `HTTP ${res.status}`)
      return data
    }

    function Row(props) {
      return h('label', { className: 'sa-row' + (props.disabled ? ' disabled' : '') },
        h('span', { className: 'sa-text' },
          h('span', { className: 'sa-label' }, props.label),
          props.desc ? h('span', { className: 'sa-desc' }, props.desc) : null,
        ),
        props.control,
      )
    }

    function SettingsCard() {
      const snap = useSnapshot()
      const [error, setError] = React.useState('')
      const [sessions, setSessions] = React.useState({ loading: false, loaded: false, items: [], error: '' })
      const [check, setCheck] = React.useState({ loading: false, report: null, error: '' })
      const [diag, setDiag] = React.useState({ loading: false, path: '', error: '' })
      const [setupUi, setSetupUi] = React.useState({ loading: false, text: '', error: '' })
      const [setupProgress, setSetupProgress] = React.useState('')
      const [hotkeyInfo, setHotkeyInfo] = React.useState({ reports: {} })
      const [voiceKws, setVoiceKws] = React.useState({ status: null, error: '' })
      const value = { ...DEFAULTS, ...(snap.value || {}) }
      const writable = snap.status === 'ready' && snap.writable !== false
      const disabled = !writable
      const [scaleUi, setScaleUi] = React.useState(1)
      const [scaleText, setScaleText] = React.useState('100')
      const scaleRef = React.useRef(null)
      React.useEffect(() => {
        const v = Number(value.companionScale) || 1
        if (!scaleRef.current || document.activeElement !== scaleRef.current) { setScaleUi(v); setScaleText(String(Math.round(v * 100))) }
      }, [value.companionScale])

      // 大小滑块：单飞（single-flight）。上一次写入回来前只记最新值，回来立刻发最新值，拖动越快也不会堆积中间值。
      const scaleWantedRef = React.useRef(null)
      const scaleInflightRef = React.useRef(false)
      const pushScale = (v) => {
        scaleWantedRef.current = v
        if (scaleInflightRef.current) return
        const go = () => {
          const next = scaleWantedRef.current
          if (next == null) return
          scaleWantedRef.current = null
          scaleInflightRef.current = true
          Promise.resolve(setField('companionScale', next)).finally(() => {
            scaleInflightRef.current = false
            if (scaleWantedRef.current != null) go()
          })
        }
        go()
      }

      const loadSessions = React.useCallback(async () => {
        setSessions((prev) => ({ ...prev, loading: true, error: '' }))
        try {
          const data = await fetchJson('/screen-act/sessions')
          setSessions({ loading: false, loaded: true, error: '', items: Array.isArray(data.items) ? data.items : [] })
        } catch (err) {
          setSessions({ loading: false, loaded: true, error: String((err && err.message) || err), items: [] })
        }
      }, [])

      React.useEffect(() => {
        if (snap.status === 'ready') loadSessions()
      }, [loadSessions, snap.status, value.ownerSessionId])

      const runCheck = React.useCallback(async () => {
        setCheck({ loading: true, report: null, error: '' })
        try {
          const data = await fetchJson('/screen-act/selfcheck')
          setCheck({ loading: false, report: data, error: '' })
        } catch (err) {
          setCheck({ loading: false, report: null, error: String((err && err.message) || err) })
        }
      }, [])

      const runDiagnostics = React.useCallback(async () => {
        setDiag({ loading: true, path: '', error: '' })
        try {
          const data = await fetchJson('/screen-act/diagnostics')
          setDiag({ loading: false, path: String(data?.path || ''), error: data?.ok ? '' : String(data?.error || '导出失败') })
        } catch (err) {
          setDiag({ loading: false, path: '', error: String((err && err.message) || err) })
        }
      }, [])

      const loadVoiceKws = React.useCallback(async () => {
        try {
          const data = await fetchJson('/screen-act/voice-kws')
          setVoiceKws({ status: data, error: '' })
        } catch (err) {
          setVoiceKws((prev) => ({ status: prev.status, error: String((err && err.message) || err) }))
        }
      }, [])

      React.useEffect(() => {
        if (snap.status === 'ready') loadVoiceKws()
      }, [loadVoiceKws, snap.status])

      React.useEffect(() => {
        if (!voiceKws.status || !voiceKws.status.downloading) return
        const timer = setInterval(loadVoiceKws, 800)
        return () => clearInterval(timer)
      }, [voiceKws.status && voiceKws.status.downloading, loadVoiceKws])

      const redownloadVoiceKws = React.useCallback(async () => {
        try {
          await fetchJson('/screen-act/voice-kws?redownload=1')
          await loadVoiceKws()
        } catch (err) {
          setVoiceKws((prev) => ({ ...prev, error: String((err && err.message) || err) }))
        }
      }, [loadVoiceKws])

      const runSetupUi = React.useCallback(async () => {
        setSetupUi({ loading: true, text: '', error: '' })
        try {
          const data = await fetchJson('/screen-act/setup')
          setSetupUi({ loading: false, text: String(data?.text || ''), error: '' })
          if (data && Array.isArray(data.checks)) setCheck({ loading: false, report: data, error: '' })
        } catch (err) {
          setSetupUi({ loading: false, text: '', error: String((err && err.message) || err) })
        }
      }, [])

      React.useEffect(() => {
        if (!setupUi.loading) { setSetupProgress(''); return }
        let alive = true
        setSetupProgress('正在准备部署…')
        const tick = async () => {
          try {
            const data = await fetchJson('/screen-act/setup-progress')
            const p = data && data.progress
            if (alive && p && p.text) setSetupProgress(String(p.text) + (typeof p.percent === 'number' ? ' ' + p.percent + '%' : ''))
          } catch { }
        }
        void tick()
        const timer = setInterval(tick, 600)
        return () => { alive = false; clearInterval(timer) }
      }, [setupUi.loading])

      // v0.34：热键改动后等 overlay 注册完（~500ms）拉一次结果，在热键卡下提示占用/格式问题。
      React.useEffect(() => {
        if (snap.status !== 'ready') return
        let alive = true
        const timer = setTimeout(async () => {
          try {
            const data = await fetchJson('/screen-act/hotkeys')
            if (alive) setHotkeyInfo(data || { reports: {} })
          } catch { /* 状态读不到不打断设置 */ }
        }, 500)
        return () => { alive = false; clearTimeout(timer) }
      }, [snap.status, value.hotkeysEnabled, value.hotkeyInput, value.hotkeyVoice, value.hotkeyStop])

      const setField = (field, next) => {
        setError('')
        if (disabled) return
        const scope = scopeRef.scope
        if (!scope) { setError('配置服务不可用'); return }
        return Promise.resolve(scope.set(field, next)).catch((err) => {
          setError(String(err && err.message ? err.message : err))
        })
      }

      const ownerId = String(value.ownerSessionId || '')
      const ownerItem = sessions.items.find((s) => s.sessionId === ownerId)
      const ownerMissing = Boolean(ownerId) && sessions.loaded && !sessions.loading && !ownerItem
      const sid = (id) => String(id || '').replace(/^session-/, '').slice(0, 12)
      const ownerLabel = ownerId ? (ownerItem ? (ownerItem.title || '(未命名会话)') : (sessions.loaded ? '会话已失效' : '读取中…')) : '尚未接入'
      const voiceSummary = value.voiceEnabled === false ? '已关闭' : value.voiceMode === 'realtime' ? '实时唤醒' : '按键说话'
      const palette = COMPANION_PALETTES.find((p) => p.id === value.companionColor) || COMPANION_PALETTES[0]
      const sessionOptions = [
        h('option', { value: '', key: '__none' }, '未接入'),
        ...sessions.items.map((s) => h('option', { value: s.sessionId, key: s.sessionId },
          (s.title || '(未命名会话)') + (s.running ? ' · 运行中' : '') + ' · ' + sid(s.sessionId))),
      ]
      if (ownerMissing) sessionOptions.push(h('option', { value: ownerId, key: '__stale' }, '（已失效）' + sid(ownerId)))

      const toc = [
        ['sa-voice', '语音'], ['sa-session', '接入会话'], ['sa-check', '环境自检'], ['sa-look', '小助手形象'],
        ['sa-interface', '界面与显示'], ['sa-hotkeys', '全局热键'], ['sa-start', '启动与位置'], ['sa-front', '前端元素'],
      ]
      const jump = (id) => {
        try {
          const el = document.getElementById(id)
          if (el) el.scrollIntoView({ behavior: value.reduceMotion ? 'auto' : 'smooth', block: 'start' })
        } catch { }
      }
      const sectionHead = (num, title, note) => h('div', { className: 'sa-card-head' },
        h('span', { className: 'sa-index', 'aria-hidden': 'true' }, num),
        h('div', null,
          h('h4', { className: 'sa-heading' }, title),
          note ? h('p', { className: 'sa-note' }, note) : null,
        ),
      )
      const chip = (label, val, key) => h('span', { className: 'sa-chip', key },
        h('span', { className: 'sa-chip-k' }, label), h('b', null, val))

      const vk = voiceKws.status
      const vkPct = vk && typeof vk.percent === 'number' && vk.percent >= 0 ? ' ' + vk.percent + '%' : ''
      const vkText = voiceKws.error ? ('语音组件状态读取失败：' + voiceKws.error)
        : !vk ? '语音组件状态读取中…'
        : vk.downloading ? ('语音组件：正在下载…' + vkPct)
        : vk.installed ? ('语音组件：已安装' + (vk.version ? '（v' + vk.version + '）' : '') + (vk.bundled ? ' · 内置' : ' · ' + vk.dir) + (vk.lastError ? ' · 上次下载失败：' + vk.lastError : ''))
        : vk.lastError ? ('语音组件：未安装 · 上次失败：' + vk.lastError)
        : '语音组件：未安装（开启语音时自动下载，约 21.6MB）'

      const voiceCard = h('section', { className: 'sa-card', id: 'sa-voice' },
        sectionHead('01', '语音（实验功能 · 默认关闭）', '语音还在打磨，默认关闭；要用再到下面打开。打开后首次会下载约 20MB 的语音组件（有进度）；识别用 DSH 自带的语音服务，不用时不占麦。'),
        h('div', { className: 'sa-inline', 'aria-live': 'polite' },
          h('span', { className: 'sa-desc', role: 'status' }, vkText),
          h('button', { type: 'button', className: 'sa-btn', disabled: !vk || vk.downloading, onClick: redownloadVoiceKws, title: '重新下载语音组件（会校验 SHA-256，失败自动重试一次）' },
            vk && vk.installed ? '重新下载' : '下载语音组件'),
        ),
        h(Row, {
          label: '启用语音输入（实验功能）',
          desc: '打开后可以用语音说话：点悬浮会话框里的话筒，或按语音热键开始听；说完会自动停下并发送给当前会话。首次打开会下载语音组件（约 20MB）。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '启用语音输入', checked: value.voiceEnabled !== false, disabled, onChange: e => setField('voiceEnabled', e.target.checked) }),
        }),
        h(Row, {
          label: '语音方式',
          desc: '按键说话：每次点话筒或按热键才收音。实时唤醒：小助手一直听唤醒词，喊它就直接说；它正在干活时，再喊一次可以打断旧任务、听你新说的。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '语音方式', disabled,
            value: value.voiceMode === 'realtime' ? 'realtime' : 'button',
            onChange: e => setField('voiceMode', e.target.value),
          },
            h('option', { value: 'button', key: 'button' }, '按键说话（默认）'),
            h('option', { value: 'realtime', key: 'realtime' }, '实时唤醒'),
          ),
        }),
        h(Row, {
          label: '唤醒词',
          desc: '默认「小助手」。实时唤醒时，喊它开始说话；执行任务时，喊它也可以打断旧任务。',
          disabled,
          control: h('input', {
            type: 'text', className: 'sa-select', style: { minWidth: 120, width: 140 },
            'aria-label': '唤醒词', disabled, spellCheck: false, autoComplete: 'off',
            defaultValue: String(value.voiceInterruptKeyword ?? '小助手'),
            key: String(value.voiceInterruptKeyword ?? '小助手'),
            onBlur: e => { const t = String(e.target.value || '').trim(); if (t) setField('voiceInterruptKeyword', t) },
          }),
        }),
        h(Row, {
          label: '语音回复自动朗读',
          desc: '你用语音提问时，它会把最后的文字回答读给你听；打字提问不自动读。朗读时可以随时点红色「停止朗读」。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '语音回复自动朗读', checked: value.voiceAutoSpeak !== false, disabled, onChange: e => setField('voiceAutoSpeak', e.target.checked) }),
        }),
        h('p', { className: 'sa-desc sa-hint' }, '语音模型准备：设置 → 插件 → 语音输入。登录账号可直接用 DeepSeek 语音识别，也可以下载本地 SenseVoice（约 240 MB）。语音识别失败时，先到「环境自检」看是哪一环。'),
      )

      const sessionCard = h('section', { className: 'sa-card', id: 'sa-session' },
        sectionHead('02', '接入的会话', '小助手只跟随一个会话。圆团的气泡、悬浮会话框和状态都显示这个会话；其它会话仍可使用屏幕识别，但不会接管小助手。'),
        h('div', { className: 'sa-current' },
          h('span', { className: 'sa-pulse-dot', 'aria-hidden': 'true' }),
          h('span', { className: 'sa-current-label' }, '当前接入'),
          h('span', { className: 'sa-current-title' }, ownerLabel),
          ownerId ? h('span', { className: 'sa-current-id' }, sid(ownerId)) : null,
          ownerMissing ? h('span', { className: 'sa-warn' }, '（已失效）') : null,
        ),
        h('div', { className: 'sa-inline' },
          h('select', {
            className: 'sa-select sa-session-select', 'aria-label': '要跟随的会话',
            value: ownerId, disabled,
            onChange: e => setField('ownerSessionId', e.target.value),
          }, sessionOptions),
          h('button', { type: 'button', className: 'sa-btn', disabled: disabled || sessions.loading, onClick: loadSessions },
            sessions.loading ? '刷新中…' : '刷新列表'),
        ),
        sessions.error ? h('p', { className: 'sa-error' }, '会话列表读取失败：' + sessions.error) : null,
        ownerMissing ? h('p', { className: 'sa-warn' }, '接入的会话已不在列表里，稍后会自动解除；也可以在这里重新选择。') : null,
        h('p', { className: 'sa-desc' }, '第一次在某个会话里使用屏幕助手时会自动接入。'),
      )

      const checkCard = h('section', { className: 'sa-card', id: 'sa-check' },
        sectionHead('03', '环境自检', '第一次用，点左边「一键部署」；平时排查，点右边「重新检查」。'),
        h('div', { className: 'sa-check-actions' },
          h('button', { type: 'button', className: 'sa-check-btn', disabled: setupUi.loading, onClick: runSetupUi, title: '自动接入当前会话、拉起圆团、预热本地 OCR（首次约下载 30MB 模型）' },
            h('span', { className: 'sa-check-btn-title' }, setupUi.loading ? '正在部署…' : '一键部署'),
            h('span', { className: 'sa-check-btn-sub' }, '第一次用点这个 · 自动接入会话、拉起圆团、预热 OCR'),
          ),
          h('button', { type: 'button', className: 'sa-check-btn', disabled: check.loading, onClick: runCheck, title: '只读检查 OCR、CUA、圆团、语音与看图能力' },
            h('span', { className: 'sa-check-btn-title' }, check.loading ? '正在检查…' : '重新检查'),
            h('span', { className: 'sa-check-btn-sub' }, '平时排查 · 只读体检，不改设置'),
          ),
        ),
        setupUi.loading ? h('p', { className: 'sa-desc', role: 'status' }, setupProgress || '正在部署…') : null,
        setupUi.error ? h('p', { className: 'sa-error', role: 'alert' }, '部署失败：' + setupUi.error) : null,
        setupUi.text ? h('pre', { className: 'sa-desc', style: { whiteSpace: 'pre-wrap', margin: '6px 0 2px' } }, setupUi.text) : null,
        check.error ? h('p', { className: 'sa-error', role: 'alert' }, '自检失败：' + check.error) : null,
        check.report ? h('div', { className: 'sa-check-list', 'aria-live': 'polite' },
          h('p', { className: 'sa-note' }, check.report.summary || ''),
          ...(Array.isArray(check.report.checks) ? check.report.checks : []).map((c) => h('div', { className: 'sa-check-row', key: c.id },
            h('span', { className: 'sa-dot ' + c.status, 'aria-hidden': 'true' }),
            h('div', null,
              h('div', { className: 'sa-label' }, c.title),
              h('div', { className: 'sa-desc' }, c.detail),
            ),
          )),
          check.report.visionHelp ? h('details', { className: 'sa-vision-help' },
            h('summary', null, '模型不收图？看看怎么改'),
            h('ol', null, ...(Array.isArray(check.report.visionHelp.steps) ? check.report.visionHelp.steps : []).map((s, i) => h('li', { key: i }, s))),
            h('button', {
              type: 'button', className: 'sa-btn',
              onClick: async (ev) => {
                const btn = ev.currentTarget
                try {
                  await navigator.clipboard.writeText(String(check.report.visionHelp.copyText || ''))
                  btn.textContent = '已复制'
                  setTimeout(() => { if (btn.isConnected) btn.textContent = '复制修改提示' }, 1200)
                } catch { btn.textContent = '复制失败，请手动选择文字' }
              },
            }, '复制修改提示'),
          ) : null,
        ) : null,
        h('div', { className: 'sa-inline sa-diag-row' },
          h('button', { type: 'button', className: 'sa-btn', disabled: diag.loading, onClick: runDiagnostics, title: '把版本、系统、overlay 状态、依赖、自检结果与日志打成 zip（不含截图和 OCR 文字）' },
            diag.loading ? '正在打包…' : '导出诊断包',
          ),
          h('span', { className: 'sa-desc' }, '出问题时把这个 zip 发给作者 —— 不含截图和 OCR 文字'),
        ),
        diag.error ? h('p', { className: 'sa-error', role: 'alert' }, '导出失败：' + diag.error) : null,
        diag.path ? h('div', { className: 'sa-inline sa-diag-path' },
          h('code', { className: 'sa-diag-code', title: diag.path }, diag.path),
          h('button', { type: 'button', className: 'sa-btn', onClick: async (ev) => { try { await navigator.clipboard.writeText(diag.path); ev.currentTarget.textContent = '已复制'; setTimeout(() => { if (ev.currentTarget.isConnected) ev.currentTarget.textContent = '复制路径' }, 1200) } catch { } } }, '复制路径'),
        ) : null,
      )

      const gpal = ({
        classic: [['本地 OCR', '薄荷绿', '#34D399'], ['原生看图', '琥珀金', '#FFBC54'], ['提示', '紫罗兰', '#C28AFF'], ['接管警示', '警示红', '#FF4D5E']],
        sakura: [['本地 OCR', '樱粉', '#FF8FB5'], ['原生看图', '奶油黄', '#FFD166'], ['提示', '薄荷青', '#7EE0C8'], ['接管警示', '警示红', '#FF4D5E']],
        ocean: [['本地 OCR', '海盐蓝', '#62C4EE'], ['原生看图', '珊瑚橙', '#FF9F7A'], ['提示', '柠檬金', '#FFE196'], ['接管警示', '警示红', '#FF4D5E']],
        aurora: [['本地 OCR', '青绿', '#2DE2C4'], ['原生看图', '紫罗兰', '#B294FF'], ['提示', '樱粉', '#FF98C3'], ['接管警示', '警示红', '#FF4D5E']],
      }[value.lookGlowTheme] || [['本地 OCR', '薄荷绿', '#34D399'], ['原生看图', '琥珀金', '#FFBC54'], ['提示', '紫罗兰', '#C28AFF'], ['接管警示', '警示红', '#FF4D5E']])
      const gwidth = ['slim', 'mid', 'thick', 'ultra'].includes(value.lookGlowWidth) ? value.lookGlowWidth : 'thick'
      const gspeed = ['slow', 'calm', 'brisk'].includes(value.lookGlowSpeed) ? value.lookGlowSpeed : 'calm'
      const gstrength = ['soft', 'standard', 'bright'].includes(value.lookGlowStrength) ? value.lookGlowStrength : 'standard'
      const gvars = {
        '--sa-glow-c1': gpal[0][2], '--sa-glow-c2': gpal[1][2], '--sa-glow-c3': gpal[2][2], '--sa-glow-c4': gpal[3][2], '--sa-glow-tint': gpal[0][2],
        '--sa-glow-dur': { slow: '6.5s', calm: '4.5s', brisk: '3.0s' }[gspeed],
        '--sa-glow-ring': { slim: '1.2px', mid: '2.2px', thick: '3.2px', ultra: '4.8px' }[gwidth],
        '--sa-glow-blur': { slim: '5px', mid: '8px', thick: '12px', ultra: '18px' }[gwidth],
        '--sa-glow-op': { soft: '0.40', standard: '0.55', bright: '0.69' }[gstrength],
      }
      const shape = COMPANION_SHAPES.find((s) => s.id === value.companionShape) || COMPANION_SHAPES[0]
      const shapePalettePreview = (COMPANION_PREVIEWS[shape.id] || COMPANION_PREVIEWS.blob || {})
      const lookPreview = shapePalettePreview[palette.id] || COMPANION_PREVIEWS.blob.original
      const lookCard = h('section', { className: 'sa-card', id: 'sa-look' },
        sectionHead('04', '小助手的形象', '它最早是一颗带小泪滴的绿色圆团。现在有六位小伙伴、十套配色——最初的样子，一直留在第一格，随时可以回来。'),
        h('div', {
          className: 'sa-look-stage' + (value.reduceMotion ? ' quiet' : ''),
          style: { '--sa-palette-body': palette.body, '--sa-palette-glow': palette.glow },
        },
          h('div', { className: 'sa-look-orb' },
            h('img', { src: lookPreview, alt: '小助手的当前形象预览：' + shape.name + '，' + palette.name, draggable: false }),
          ),
          h('div', { className: 'sa-look-meta' },
            h('span', { className: 'sa-look-name' }, shape.name + ' · ' + palette.name),
            h('span', { className: 'sa-look-desc' }, shape.desc + ' ' + palette.desc),
            h('span', { className: 'sa-look-tag' }, shape.id === 'blob' && palette.id === 'original' ? '初代圆团 · 一直保留' : shape.tag),
          ),
        ),
        h('div', { className: 'sa-subhead' },
          h('span', { className: 'sa-subhead-title' }, '形象款式'),
          (shape.id !== 'blob' || palette.id !== 'original')
            ? h('button', { type: 'button', className: 'sa-linkbtn', disabled, onClick: () => { setField('companionShape', 'blob'); setField('companionColor', 'original') } }, '回到初代圆团')
            : null,
        ),
        ...['v1','v2'].flatMap((gen) => {
          const genShapes = COMPANION_SHAPES.filter((s) => (['blob','star','cloud'].includes(s.id)) === (gen === 'v1'))
          return [
            h('div', { className: 'sa-subhead', key: 'gen-head-' + gen },
              h('span', { className: 'sa-subhead-title' }, gen === 'v1' ? 'v1 形象 · 经典三款' : 'v2 形象 · 新三款'),
            ),
            h('div', { className: 'sa-shapes', role: 'group', key: 'gen-grid-' + gen, 'aria-label': (gen === 'v1' ? 'v1' : 'v2') + ' 小助手的形象款式' },
              ...genShapes.map((s) => h('button', {
                type: 'button', key: s.id,
                className: 'sa-shape' + (s.id === shape.id ? ' active' : ''),
                'aria-pressed': s.id === shape.id,
                'aria-label': '形象款式：' + s.name,
                disabled,
                onClick: () => setField('companionShape', s.id),
              },
                h('img', {
                  className: 'sa-shape-img',
                  src: ((COMPANION_PREVIEWS[s.id] || COMPANION_PREVIEWS.blob || {})[palette.id]) || COMPANION_PREVIEWS.blob.original,
                  alt: '', draggable: false,
                }),
                h('span', { className: 'sa-shape-text' },
                  h('span', { className: 'sa-shape-name' }, s.name),
                  h('span', { className: 'sa-shape-tag' }, s.tag),
                ),
              )),
            ),
          ]
        }),
        h('div', { className: 'sa-subhead' },
          h('span', { className: 'sa-subhead-title' }, '配色主题'),
          value.companionColor !== 'original'
            ? h('button', { type: 'button', className: 'sa-linkbtn', disabled, onClick: () => setField('companionColor', 'original') }, '回到初代绿')
            : null,
        ),
        h('div', { className: 'sa-swatches', role: 'group', 'aria-label': '圆团配色主题' },
          ...COMPANION_PALETTES.map((p) => h('button', {
            type: 'button', key: p.id,
            className: 'sa-swatch' + (p.id === palette.id ? ' active' : ''),
            'aria-pressed': p.id === palette.id,
            'aria-label': '圆团配色：' + p.name,
            disabled,
            onClick: () => setField('companionColor', p.id),
          },
            h('span', { className: 'sa-swatch-dot', style: { background: 'linear-gradient(140deg, ' + p.body + ', ' + p.glow + ')' } }),
            h('span', { className: 'sa-swatch-name' }, p.name),
          )),
        ),
        h('p', { className: 'sa-desc' }, 'v1 与 v2 的形象都可以换配色和光效；换色只改形象本体与光晕，眼睛、泪滴以及思考、开心、惊讶等状态表情都保持原样。'),
        h(Row, {
          label: '小伙伴大小',
          desc: '调整桌面上圆团的大小。手动输入百分比，范围 70–140（默认 100）。',
          disabled,
          control: h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('input', {
              ref: scaleRef,
              type: 'number', min: 70, max: 140, step: 5, inputMode: 'numeric',
              value: scaleText, 'aria-label': '小伙伴大小（70 到 140 百分比）',
              disabled,
              onChange: e => {
                const t = e.target.value
                setScaleText(t)
                const n = Number(t)
                if (t.trim() !== '' && Number.isFinite(n) && n >= 70 && n <= 140) {
                  const v = Math.round(n) / 100
                  setScaleUi(v)
                  pushScale(v)
                }
              },
              onBlur: e => {
                const n = Number(e.target.value)
                const pct = (e.target.value.trim() !== '' && Number.isFinite(n)) ? Math.min(140, Math.max(70, Math.round(n))) : Math.round(scaleUi * 100)
                setScaleText(String(pct))
                setScaleUi(pct / 100)
                pushScale(pct / 100)
              },
              onKeyDown: e => { if (e.key === 'Enter') e.currentTarget.blur() },
              style: { width: '68px' },
            }),
            h('span', { className: 'sa-desc' }, '% · 范围 70–140'),
          ),
        }),
        h(Row, {
          label: '环绕光晕',
          desc: '小助手身后那圈柔光，会自动跟着配色变色；也可以关掉。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '环绕光晕', disabled,
            value: ['off', 'soft', 'strong'].includes(value.glow) ? value.glow : 'soft',
            onChange: e => setField('glow', e.target.value),
          },
            h('option', { value: 'off', key: 'off' }, '关'),
            h('option', { value: 'soft', key: 'soft' }, '柔光（默认）'),
            h('option', { value: 'strong', key: 'strong' }, '亮一点'),
          ),
        }),
        h(Row, {
          label: '安静一点（减少动效）',
          desc: '关闭小助手的漂浮、回弹和悬停放大等小动作；状态、文字和悬浮会话框照常更新。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '安静一点（减少动效）', checked: value.reduceMotion === true, disabled, onChange: e => setField('reduceMotion', e.target.checked) }),
        }),
      )

      const interfaceCard = h('section', { className: 'sa-card', id: 'sa-interface' },
        sectionHead('05', '界面与显示', '悬浮会话框和状态展示在屏幕上的样子。'),
        h(Row, {
          label: '悬浮会话框主体颜色',
          desc: '白色、深色，或者跟随 DSH 的主题自动切换。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '悬浮会话框主体颜色', disabled,
            value: ['auto', 'light', 'dark'].includes(value.drawerTheme) ? value.drawerTheme : 'auto',
            onChange: e => setField('drawerTheme', e.target.value),
          },
            h('option', { value: 'auto', key: 'auto' }, '跟随 DSH'),
            h('option', { value: 'light', key: 'light' }, '白色'),
            h('option', { value: 'dark', key: 'dark' }, '深色'),
          ),
        }),
        h(Row, {
          label: '悬浮会话框显示名',
          desc: '悬浮会话框顶部显示的短名，2–6 个字；留空或不足 2 个字用默认「主会话」。完整会话名悬停在标题上可见。',
          disabled,
          control: h('input', {
            type: 'text', className: 'sa-select', style: { minWidth: 160, width: 180 },
            'aria-label': '悬浮会话框显示名', disabled, spellCheck: false, autoComplete: 'off', maxLength: 6,
            defaultValue: (() => { const s = String(value.drawerLabel ?? '主会话').replace(/\s+/g, ' ').trim(); const a = Array.from(s); return a.length >= 2 ? a.slice(0, 6).join('') : '主会话' })(),
            key: 'drawerLabel:' + String(value.drawerLabel ?? ''),
            onBlur: e => {
              const raw = String(e.target.value || '').replace(/\s+/g, ' ').trim()
              const a = Array.from(raw)
              const next = a.length >= 2 ? a.slice(0, 6).join('') : '主会话'
              e.target.value = next
              setField('drawerLabel', next)
            },
            onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } },
          }),
        }),
        h(Row, {
          label: '自动状态跟随',
          desc: '忙碌时气泡自动显示「正在处理…」，完成后自动收起；不用一直点开悬浮会话框看进度。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '自动状态跟随', checked: value.autoStatus !== false, disabled, onChange: e => setField('autoStatus', e.target.checked) }),
        }),
        h(Row, {
          label: '字号',
          desc: '让气泡和输入条的文字大一号。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '字号', disabled,
            value: value.fontSize === 'large' ? 'large' : 'standard',
            onChange: e => setField('fontSize', e.target.value),
          },
            h('option', { value: 'standard', key: 'standard' }, '标准'),
            h('option', { value: 'large', key: 'large' }, '大'),
          ),
        }),
        h(Row, {
          label: '看屏光',
          desc: '看屏时屏幕四周亮起流光，用颜色表示它在做什么：本地 OCR、原生看图、猫爪提示，以及你抢鼠标时的红色警示。关掉就没有看屏光。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '看屏光', checked: value.lookGlow !== false, disabled, onChange: e => setField('lookGlow', e.target.checked) }),
        }),
        h(Row, {
          label: '全屏让路',
          desc: '你全屏看电影、开会或玩游戏时，圆团、气泡、悬浮会话框、猫爪与看屏光主动退场；退出全屏后恢复。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '全屏让路', checked: value.fullscreenYield !== false, disabled, onChange: e => setField('fullscreenYield', e.target.checked) }),
        }),
        h(Row, {
          label: '置顶重举',
          desc: '窗口化的置顶窗口盖住圆团时，把它重新举到最上面。关掉后不抢置顶。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '置顶重举', checked: value.topmostReassert !== false, disabled, onChange: e => setField('topmostReassert', e.target.checked) }),
        }),
        h(Row, {
          label: '抢输入保护',
          desc: '调用电脑操作前，若检测到你正在用鼠标/键盘，会先停手并冒泡提示；关掉后不做这项检测。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '抢输入保护', checked: value.takeoverGuard !== false, disabled, onChange: e => setField('takeoverGuard', e.target.checked) }),
        }),
        h(Row, {
          label: '托盘状态通知',
          desc: '圆团被遮挡或让路时，在系统托盘显示处理中/已完成，并在完成时提醒。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '托盘状态通知', checked: value.trayStatus !== false, disabled, onChange: e => setField('trayStatus', e.target.checked) }),
        }),
      )

      const hotkeyInput = (field, label, desc, keyId) => h(Row, {
        label, desc, disabled,
        control: h('input', {
          type: 'text', className: 'sa-select', style: { minWidth: 160, width: 180 },
          'aria-label': label, disabled, spellCheck: false, autoComplete: 'off',
          defaultValue: String(value[field] ?? ''),
          key: keyId + ':' + String(value[field] ?? ''),
          onBlur: e => setField(field, String(e.target.value || '').trim()),
        }),
      })

      const hotkeySpecs = { input: String(value.hotkeyInput ?? ''), voice: String(value.hotkeyVoice ?? ''), stop: String(value.hotkeyStop ?? '') }
      const hotkeyNames = { input: '打开对话热键', voice: '开始听写热键', stop: '全部停止热键' }
      const hotkeyProblem = (() => {
        if (value.hotkeysEnabled === false) return null
        const reports = (hotkeyInfo && hotkeyInfo.reports) || {}
        const lines = []
        for (const key of ['input', 'voice', 'stop']) {
          const r = reports[key]
          if (!r || r.status === 'ok' || !hotkeySpecs[key] || r.spec !== hotkeySpecs[key]) continue
          if (r.status === 'bad') lines.push(`${hotkeyNames[key]}「${r.spec}」格式不对，请用 Ctrl+Alt+Space 这样的组合键。`)
          else if (r.code === 1409) lines.push(`${hotkeyNames[key]}「${r.spec}」被其他程序占用。请换一个组合键，或先关闭占用它的程序。`)
          else lines.push(`${hotkeyNames[key]}「${r.spec}」注册失败${r.code ? '（Win32 ' + r.code + '）' : ''}。请换一个组合键试试。`)
        }
        return lines.length ? lines.join(' ') : null
      })()

      const hotkeyCard = h('section', { className: 'sa-card', id: 'sa-hotkeys' },
        sectionHead('06', '全局热键', '在任何窗口里都能用。格式像 Ctrl+Alt+Space；某个输入框留空 = 关闭那一个热键，改完离开输入框立刻生效。'),
        h(Row, {
          label: '启用全局热键',
          desc: '总开关。关闭后下面三个都不生效，但悬浮会话框和圆团上的按钮仍可用。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '启用全局热键', checked: value.hotkeysEnabled !== false, disabled, onChange: e => setField('hotkeysEnabled', e.target.checked) }),
        }),
        hotkeyInput('hotkeyInput', '打开对话热键', '打开悬浮会话框，并把光标放到输入框里。', 'hinput'),
        hotkeyInput('hotkeyVoice', '开始听写热键', '开始一次语音听写，说完会自动停。', 'hvoice'),
        hotkeyInput('hotkeyStop', '全部停止热键', '停止当前任务、清空排队，也停止正在朗读的回复。', 'hstop'),
        hotkeyProblem ? h('p', { className: 'sa-error', role: 'alert' }, hotkeyProblem) : null,
      )

      const startupCard = h('section', { className: 'sa-card', id: 'sa-start' },
        sectionHead('07', '启动与位置', '小助手什么时候出现、要不要显示在画面里，以及它待的位置。'),
        h(Row, {
          label: '随 DSH 启动',
          desc: '打开 DSH 时小助手就自动出现，不用再手动启动。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '随 DSH 启动', checked: value.autoStart !== false, disabled, onChange: e => setField('autoStart', e.target.checked) }),
        }),
        h(Row, {
          label: '显示圆团',
          desc: '关掉只是不画出圆团；热键和屏幕识别不受影响。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '显示圆团', checked: value.showCompanion !== false, disabled, onChange: e => setField('showCompanion', e.target.checked) }),
        }),
        h(Row, {
          label: '在远程控制 / 屏幕共享时显示圆团',
          desc: '默认关闭：圆团会从截图和部分远程画面里隐藏。需要远程看到并操作它时打开。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '在远程控制或屏幕共享时显示圆团', checked: value.showInCapture === true, disabled, onChange: e => setField('showInCapture', e.target.checked) }),
        }),
        h('div', { className: 'sa-divider' }),
        h('div', { className: 'sa-row' + (disabled ? ' disabled' : '') },
          h('span', { className: 'sa-text' },
            h('span', { className: 'sa-label' }, '圆团位置'),
            h('span', { className: 'sa-desc' }, '把它放回屏幕右下角的默认位置。'),
          ),
          h('button', {
            type: 'button', className: 'sa-btn', disabled,
            onClick: () => setField('resetPositionToken', String(Date.now())),
          }, '重置位置'),
        ),
      )

      const frontCard = h('section', { className: 'sa-card', id: 'sa-front' },
        sectionHead('08', '前端元素', '猫爪提示、气泡材质和看屏光颜色——把屏幕上的小细节调成你的样子。'),
        h(Row, {
          label: '猫爪提示样式',
          desc: '默认是樱花猫爪，另有星芒、爱心、小花。调用 screen_hud 的 hint / point 时，它会滑到目标、落一圈涟漪并显示提示，只指路不点击。',
          disabled,
          control: h('div', { className: 'sa-paw-control' },
            h('select', {
              className: 'sa-select', 'aria-label': '猫爪提示样式', disabled,
              value: ['sakura', 'sparkle', 'heart', 'blossom'].includes(value.pawStyle) ? value.pawStyle : 'sakura',
              onChange: e => setField('pawStyle', e.target.value),
            },
              h('option', { value: 'sakura', key: 'sakura' }, '🌸 樱花猫爪（默认）'),
              h('option', { value: 'sparkle', key: 'sparkle' }, '✨ 星芒'),
              h('option', { value: 'heart', key: 'heart' }, '💗 爱心'),
              h('option', { value: 'blossom', key: 'blossom' }, '🌸 小花'),
            ),
            h('div', { className: 'sa-paw-previews', role: 'group', 'aria-label': '猫爪提示样式预览' },
              ...['sakura', 'sparkle', 'heart', 'blossom'].map((id) => {
                const names = { sakura: '樱花猫爪', sparkle: '星芒', heart: '爱心', blossom: '小花' }
                const current = ['sakura', 'sparkle', 'heart', 'blossom'].includes(value.pawStyle) ? value.pawStyle : 'sakura'
                return h('button', {
                  type: 'button', key: id, disabled,
                  className: 'sa-paw-preview' + (current === id ? ' active' : ''),
                  'aria-pressed': current === id,
                  'aria-label': '提示样式：' + names[id] + (id === 'sakura' ? '（默认）' : ''),
                  onClick: () => setField('pawStyle', id),
                },
                  h('img', { src: PAW_PREVIEWS[id], alt: '', draggable: false }),
                  h('span', null, names[id]),
                )
              }),
            ),
          ),
        }),
        h(Row, {
          label: '气泡材质',
          desc: '圆团对话、自动状态与提示胶囊的底色和描边。云白是默认；还有樱花、米纸、薄荷。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '气泡材质', disabled,
            value: ['cloud', 'sakura', 'paper', 'mint'].includes(value.bubbleMaterial) ? value.bubbleMaterial : 'cloud',
            onChange: e => setField('bubbleMaterial', e.target.value),
          },
            h('option', { value: 'cloud', key: 'cloud' }, '云白（默认）'),
            h('option', { value: 'sakura', key: 'sakura' }, '樱花'),
            h('option', { value: 'paper', key: 'paper' }, '米纸'),
            h('option', { value: 'mint', key: 'mint' }, '薄荷'),
          ),
        }),
        h(Row, {
          label: '气泡透明度',
          desc: '调低时气泡底会变透；文字始终清晰。只影响圆团气泡与提示胶囊，不影响系统 toast。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '气泡透明度', disabled,
            value: String(value.bubbleOpacity ?? 100),
            onChange: e => setField('bubbleOpacity', Number(e.target.value)),
          },
            h('option', { value: '100', key: '100' }, '100% · 实心（默认）'),
            h('option', { value: '85', key: '85' }, '85%'),
            h('option', { value: '70', key: '70' }, '70%'),
            h('option', { value: '55', key: '55' }, '55%'),
            h('option', { value: '40', key: '40' }, '40%'),
          ),
        }),
        (() => {
          const gpal = ({
            classic: [['本地 OCR', '薄荷绿', '#34D399'], ['原生看图', '琥珀金', '#FFBC54'], ['提示', '紫罗兰', '#C28AFF'], ['接管警示', '警示红', '#FF4D5E']],
            sakura: [['本地 OCR', '樱粉', '#FF8FB5'], ['原生看图', '奶油黄', '#FFD166'], ['提示', '薄荷青', '#7EE0C8'], ['接管警示', '警示红', '#FF4D5E']],
            ocean: [['本地 OCR', '海盐蓝', '#62C4EE'], ['原生看图', '珊瑚橙', '#FF9F7A'], ['提示', '柠檬金', '#FFE196'], ['接管警示', '警示红', '#FF4D5E']],
            aurora: [['本地 OCR', '青绿', '#2DE2C4'], ['原生看图', '紫罗兰', '#B294FF'], ['提示', '樱粉', '#FF98C3'], ['接管警示', '警示红', '#FF4D5E']],
          }[value.lookGlowTheme] || [['本地 OCR', '薄荷绿', '#34D399'], ['原生看图', '琥珀金', '#FFBC54'], ['提示', '紫罗兰', '#C28AFF'], ['接管警示', '警示红', '#FF4D5E']])
          const gwidth = ['slim', 'mid', 'thick', 'ultra'].includes(value.lookGlowWidth) ? value.lookGlowWidth : 'thick'
          const gspeed = ['slow', 'calm', 'brisk'].includes(value.lookGlowSpeed) ? value.lookGlowSpeed : 'calm'
          const gstrength = ['soft', 'standard', 'bright'].includes(value.lookGlowStrength) ? value.lookGlowStrength : 'standard'
          const gvars = {
            '--sa-glow-c1': gpal[0][2], '--sa-glow-c2': gpal[1][2], '--sa-glow-c3': gpal[2][2], '--sa-glow-c4': gpal[3][2], '--sa-glow-tint': gpal[0][2],
            '--sa-glow-dur': { slow: '6.5s', calm: '4.5s', brisk: '3.0s' }[gspeed],
            '--sa-glow-ring': { slim: '1.2px', mid: '2.2px', thick: '3.2px', ultra: '4.8px' }[gwidth],
            '--sa-glow-blur': { slim: '5px', mid: '8px', thick: '12px', ultra: '18px' }[gwidth],
            '--sa-glow-op': { soft: '0.40', standard: '0.55', bright: '0.69' }[gstrength],
          }
          return h(React.Fragment, null,
            h(Row, {
              label: '看屏光配色',
              desc: '看屏光用颜色告诉你 AI 在做什么：本地 OCR、原生看图、猫爪提示，还有你抢鼠标/抢操作时的红色警示。选一套主题，四种颜色一起换；整个设置面板的边框流光按它们依次各流一圈。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '看屏光配色', disabled,
                value: ['classic', 'sakura', 'ocean', 'aurora'].includes(value.lookGlowTheme) ? value.lookGlowTheme : 'classic',
                onChange: e => setField('lookGlowTheme', e.target.value),
              },
                h('option', { value: 'classic', key: 'classic' }, '经典 · 薄荷绿 / 琥珀金 / 紫罗兰 / 警示红（默认）'),
                h('option', { value: 'sakura', key: 'sakura' }, '樱花 · 樱粉 / 奶油黄 / 薄荷青 / 警示红'),
                h('option', { value: 'ocean', key: 'ocean' }, '海雾 · 海盐蓝 / 珊瑚橙 / 柠檬金 / 警示红'),
                h('option', { value: 'aurora', key: 'aurora' }, '极光 · 青绿 / 紫罗兰 / 樱粉 / 警示红'),
              ),
            }),
            h('div', { className: 'sa-glow-legend', role: 'group', 'aria-label': '当前看屏光四色：本地 OCR / 原生看图 / 提示 / 接管警示' },
              ...gpal.map(([role, name, color]) => h('span', { key: role },
                h('i', { style: { background: color } }),
                role + ' · ' + name
              )),
            ),
            h(Row, {
              label: '看屏光厚度',
              desc: '看屏光从屏幕边缘向内发光的厚度：细 24 / 中 44 / 厚 64（默认）/ 超厚 96px。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '看屏光厚度', disabled, value: gwidth,
                onChange: e => setField('lookGlowWidth', e.target.value),
              },
                h('option', { value: 'slim', key: 'slim' }, '细 · 24px'),
                h('option', { value: 'mid', key: 'mid' }, '中 · 44px'),
                h('option', { value: 'thick', key: 'thick' }, '厚 · 64px（默认）'),
                h('option', { value: 'ultra', key: 'ultra' }, '超厚 · 96px'),
              ),
            }),
            h(Row, {
              label: '看屏光速度',
              desc: '流光绕屏一圈的时间：慢 6.5 秒 / 舒缓 4.5 秒（默认）/ 轻快 3.0 秒。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '看屏光速度', disabled, value: gspeed,
                onChange: e => setField('lookGlowSpeed', e.target.value),
              },
                h('option', { value: 'slow', key: 'slow' }, '慢 · 6.5s / 圈'),
                h('option', { value: 'calm', key: 'calm' }, '舒缓 · 4.5s / 圈（默认）'),
                h('option', { value: 'brisk', key: 'brisk' }, '轻快 · 3.0s / 圈'),
              ),
            }),
            h(Row, {
              label: '看屏光强度',
              desc: '看屏光的亮度：柔和、标准（默认）、明亮。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '看屏光强度', disabled, value: gstrength,
                onChange: e => setField('lookGlowStrength', e.target.value),
              },
                h('option', { value: 'soft', key: 'soft' }, '柔和'),
                h('option', { value: 'standard', key: 'standard' }, '标准（默认）'),
                h('option', { value: 'bright', key: 'bright' }, '明亮'),
              ),
            }),
          )
        })(),
      )

      const glowFrameOn = value.lookGlow !== false
      return h('section', { className: 'sa-settings' + (glowFrameOn ? ' sa-glowframe' + (value.reduceMotion ? ' still' : '') : ''), 'aria-label': '小助手设置', style: glowFrameOn ? gvars : undefined },
        h('style', null, CSS),
        !writable && snap.status !== 'loading'
          ? h('p', { className: 'sa-warn', role: 'status' }, '当前配置暂不可编辑（只读状态）。')
          : null,
        error ? h('p', { className: 'sa-error', role: 'alert' }, error) : null,
        h('header', { className: 'sa-hero' },
          h('div', null,
            h('div', { className: 'sa-eyebrow' }, 'SCREEN-ACT · 桌面小助手'),
            h('h3', { className: 'sa-title' }, '小助手设置'),
            h('p', { className: 'sa-sub' }, '把说话、会话、看屏和形象调成你喜欢的样子。所有设置都会立即生效。'),
          ),
          h('div', { className: 'sa-chips', 'aria-label': '当前设置速览' },
            chip('当前会话', ownerLabel, 'owner'),
            chip('语音', voiceSummary, 'voice'),
            chip('形象', shape.name + (palette.id === 'original' ? '' : ' · ' + palette.name), 'look'),
          ),
        ),
        h('nav', { className: 'sa-toc', 'aria-label': '设置分类' },
          ...toc.map((it) => h('button', { type: 'button', className: 'sa-tocbtn', key: it[0], onClick: () => jump(it[0]) }, it[1])),
        ),
        voiceCard, sessionCard, checkCard, lookCard, interfaceCard, hotkeyCard, startupCard, frontCard,
        h('div', null,
          h('p', { className: 'sa-footer' }, '单击圆团可以展开或收起悬浮会话框；悬浮会话框会显示当前会话的思考、工具调用、文字回答和后台任务。'),
          h('p', { className: 'sa-footer' }, '屏幕上的猫爪只是位置提示，不会代替你点击；真正的点击由电脑操控的蓝色指针完成。'),
          h('p', { className: 'sa-footer sa-version' }, 'screen-act 0.61.1 · 设置立即保存并生效'),
        ),
      )
    }

    const scopeRef = { scope: null }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.inject(['configForms'], (raw) => {
          const forms = raw && raw.configForms
          if (!forms || typeof forms.get !== 'function' || typeof forms.whileServed !== 'function') return
          const scope = forms.get(NS)
          scopeRef.scope = scope
          pull(scope)
          ctx.effect(() => scope.subscribe(() => pull(scope)), 'screen-act: settings scope')
          // 设置主界面里的一页「小助手设置」（不是插件详情页里的配置卡）。
          ctx.effect(() => forms.whileServed([NS], () =>
            ctx.slots.inject('settings.section', () =>
              ctx.slots.register({
                name: 'settings.section', id: 'screen-act-default-look', order: 55, label: '小助手设置',
              }, SettingsCard),
            ),
          ), 'screen-act: 小助手设置 settings section')
        })
      },
    }
  },
})
