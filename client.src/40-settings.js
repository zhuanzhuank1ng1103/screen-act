
    const DOLL_SHAPE_IDS = ['doll_red', 'doll_gray', 'doll_plum']

    function TintPreview(props) {
      const [url, setUrl] = React.useState('')
      React.useEffect(() => {
        if (DOLL_SHAPE_IDS.includes(props.shapeId)) { setUrl(props.src); return undefined }
        let alive = true
        try {
          const img = new Image()
          img.onload = () => {
            if (!alive) return
            try {
              const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
              const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
              const im = ctx.getImageData(0, 0, c.width, c.height), d = im.data
              const n = parseInt(String(props.hex || '#67CDB4').slice(1), 16), tr = (n >> 16) & 255, tg = (n >> 8) & 255, tb = n & 255
              const hsv = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d0 = mx - mn; let h = 0; if (d0) { if (mx === r) h = ((g - b) / d0) % 6; else if (mx === g) h = (b - r) / d0 + 2; else h = (r - g) / d0 + 4; h *= 60; if (h < 0) h += 360 } return [h, mx === 0 ? 0 : d0 / mx, mx] }
              const rgb = (h, s, v) => { h = ((h % 360) + 360) % 360; const c0 = v * s, x = c0 * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c0; let r = 0, g = 0, b = 0; if (h < 60) { r = c0; g = x } else if (h < 120) { r = x; g = c0 } else if (h < 180) { g = c0; b = x } else if (h < 240) { g = x; b = c0 } else if (h < 300) { r = x; b = c0 } else { r = c0; b = x } return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)] }
              const [th, ts, tv] = hsv(tr, tg, tb)
              const v2r = Math.round(tr * .75 + 255 * .25), v2g = Math.round(tg * .75 + 255 * .25), v2b = Math.round(tb * .75 + 255 * .25)
      const kindV2 = ['cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth'].includes(props.shapeId)
              for (let i = 0; i < d.length; i += 4) {
                const a0 = d[i + 3]; if (!a0) continue
                const r = d[i], g = d[i + 1], b = d[i + 2]
                if (kindV2) {
const avg = (r + g + b) / 3, warm = r - b, w = Math.max(0, Math.min(1, (avg - 120) / 70)) * Math.max(0, Math.min(1, (34 - warm) / 12)) * Math.max(0, Math.min(1, warm / 8)); if (w > 0) { const lum = avg / 247.7; d[i] = Math.round(r + (Math.min(255, v2r * lum) - r) * w); d[i + 1] = Math.round(g + (Math.min(255, v2g * lum) - g) * w); d[i + 2] = Math.round(b + (Math.min(255, v2b * lum) - b) * w) } else if (tv < .8 && warm >= 18 && avg >= 65 && avg < 240) { const k = Math.max(.3, Math.min(.75, avg / 200)); d[i] = Math.round(v2r * k); d[i + 1] = Math.round(v2g * k); d[i + 2] = Math.round(v2b * k) }
                } else if (g > r + 5 && g >= b + 5) {
                  const [h0, s0, v0] = hsv(r, g, b); const [nr, ng, nb] = rgb(h0 - 142.2 + th, Math.min(1, s0 * (ts / .712)), Math.min(1, v0 * (tv / .639))); d[i] = nr; d[i + 1] = ng; d[i + 2] = nb
                }
              }
              ctx.putImageData(im, 0, 0); if (alive) setUrl(c.toDataURL('image/png'))
            } catch { if (alive) setUrl(props.src) }
          }
          img.onerror = () => { if (alive) setUrl(props.src) }
          img.src = props.src
        } catch { setUrl(props.src) }
        return () => { alive = false }
      }, [props.src, props.hex, props.shapeId])
      return h('img', { className: props.className, src: url || props.src, alt: props.alt || '', draggable: false })
    }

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
      const desc = props.desc ? String(props.desc) : ''
      return h('label', { className: 'sa-row' + (props.disabled ? ' disabled' : '') },
        h('span', { className: 'sa-text' },
          h('span', { className: 'sa-label' }, props.label),
          desc ? h('span', {
            className: 'sa-desc' + (desc.length > 44 ? ' sa-desc-long' : ''),
            title: desc,
            tabIndex: desc.length > 44 ? 0 : undefined,
          }, desc) : null,
        ),
        props.control,
      )
    }

    function SettingsCard() {
      const snap = useSnapshot()
      const [error, setError] = React.useState('')
      const [sessions, setSessions] = React.useState({ loading: false, loaded: false, items: [], error: '' })
      const [check, setCheck] = React.useState({ loading: false, report: null, error: '' })
      const [diag, setDiag] = React.useState({ loading: false, path: '', error: '', preview: null, totalBytes: 0, privacy: '' })
      const [setupUi, setSetupUi] = React.useState({ loading: false, text: '', error: '' })
      const [setupProgress, setSetupProgress] = React.useState('')
      const [hotkeyInfo, setHotkeyInfo] = React.useState({ reports: {} })
      const [voiceKws, setVoiceKws] = React.useState({ status: null, error: '' })
      const [wakeMsg, setWakeMsg] = React.useState('')
      const [voiceTestMsg, setVoiceTestMsg] = React.useState('')
      const [voiceTestBusy, setVoiceTestBusy] = React.useState(false)
      const value = { ...DEFAULTS, ...(snap.value || {}) }
      const writable = snap.status === 'ready' && snap.writable !== false
      const disabled = !writable
      // 形象款式按代际分页：一代一页。以后加 v4 / v5 只往 SHAPE_PAGES 里补一页，版面不会越长越挤。
      const SHAPE_PAGES = [
        { id: 'v1', title: 'v1 形象 · 经典三款', ids: ['blob', 'star', 'cloud'] },
        { id: 'v2', title: 'v2 形象 · 奶白软团三只', ids: ['cat', 'ghost', 'pig'] },
        { id: 'v3', title: 'v3 形象 · 困困毛绒三只', ids: ['sheep', 'hamster', 'sloth'] },
        { id: 'v4', title: 'v4 形象 · 玩偶系列', ids: ['doll_red', 'doll_gray', 'doll_plum'] },
      ]
      const [shapePage, setShapePage] = React.useState(0)
      React.useEffect(() => {
        const cur = String(value.companionShape || 'doll_red')
        const idx = SHAPE_PAGES.findIndex((p) => p.ids.includes(cur))
        if (idx >= 0) setShapePage(idx)
      }, [value.companionShape])
      const [scaleUi, setScaleUi] = React.useState(1)
      const [scaleText, setScaleText] = React.useState('100')
      const [customDraft, setCustomDraft] = React.useState('')
      const customColorTimerRef = React.useRef(0)
      const scaleRef = React.useRef(null)
      React.useEffect(() => {
        const v = Number(value.companionScale) || 1.2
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
          const data = await fetchJson('/screen-act/check-heal')
          setCheck({ loading: false, report: data, error: '' })
        } catch (err) {
          setCheck({ loading: false, report: null, error: String((err && err.message) || err) })
        }
      }, [])

      const runDiagnostics = React.useCallback(async () => {
        setDiag({ loading: true, path: '', error: '', preview: null, totalBytes: 0, privacy: '' })
        try {
          const data = await fetchJson('/screen-act/diagnostics?preview=1')
          setDiag({ loading: false, path: '', error: data?.ok ? '' : String(data?.error || '预览失败'), preview: Array.isArray(data?.preview) ? data.preview : null, totalBytes: Number(data?.totalBytes) || 0, privacy: String(data?.privacy || '') })
        } catch (err) {
          setDiag({ loading: false, path: '', error: String((err && err.message) || err), preview: null, totalBytes: 0, privacy: '' })
        }
      }, [])

      const confirmDiagnostics = React.useCallback(async () => {
        setDiag((prev) => ({ ...prev, loading: true, error: '' }))
        try {
          const data = await fetchJson('/screen-act/diagnostics')
          setDiag({ loading: false, path: String(data?.path || ''), error: data?.ok ? '' : String(data?.error || '导出失败'), preview: null, totalBytes: 0, privacy: '' })
        } catch (err) {
          setDiag((prev) => ({ ...prev, loading: false, error: String((err && err.message) || err) }))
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
      const _customHex = /^#[0-9a-fA-F]{6}$/.test(customDraft) ? customDraft : (/^#[0-9a-fA-F]{6}$/.test(String(value.companionCustomColor || '')) ? String(value.companionCustomColor) : '#67CDB4')
      const _hsl = (hex) => { const n = parseInt(hex.slice(1), 16); let r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, sat = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; sat = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)); else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60 } return [h, sat, l] }
      const _orig = _hsl('#2fa35a'), _origV2 = _hsl('#FFF9EF'), _cust = _hsl(_customHex)
      const _customFilter = value.companionColor === 'custom' ? 'hue-rotate(' + Math.round(_cust[0] - _orig[0]) + 'deg) saturate(' + Math.round(_cust[1] / Math.max(.01, _orig[1]) * 100) + '%) brightness(' + Math.round(_cust[2] / Math.max(.01, _orig[2]) * 100) + '%)' : ''
      const _customFilterV2 = value.companionColor === 'custom' ? 'hue-rotate(' + Math.round(_cust[0] - _origV2[0]) + 'deg) saturate(' + Math.round(_cust[1] / Math.max(.01, _origV2[1]) * 100) + '%) brightness(' + Math.round(_cust[2] / Math.max(.01, _origV2[2]) * 100) + '%)' : ''
      const _filterForShape = (id) => _customFilter // v2 HSL filter wrong on near-white base; temp fallback
      const queueCustomColor = (hex, immediate) => {
        if (!/^#[0-9a-fA-F]{6}$/.test(String(hex || ''))) return
        setCustomDraft(hex)
        if (customColorTimerRef.current) clearTimeout(customColorTimerRef.current)
        const commit = () => { customColorTimerRef.current = 0; if (value.companionColor !== 'custom') setField('companionColor', 'custom'); setField('companionCustomColor', hex) }
        if (immediate) commit()
        else customColorTimerRef.current = setTimeout(commit, 60)
      }
      const isDollShape = DOLL_SHAPE_IDS.includes(String(value.companionShape || 'doll_red'))
      const paletteId = isDollShape && value.companionColor === 'custom' ? 'original' : value.companionColor
      const palette = paletteId === 'custom' ? { id: 'custom', name: '自选色', desc: '你刚刚调出来的颜色。', body: _customHex, glow: _customHex } : (COMPANION_PALETTES.find((p) => p.id === paletteId) || COMPANION_PALETTES[0])
      const sessionOptions = [
        h('option', { value: '', key: '__none' }, '未接入'),
        ...sessions.items.map((s) => h('option', { value: s.sessionId, key: s.sessionId },
          (s.title || '(未命名会话)') + (s.running ? ' · 运行中' : '') + ' · ' + sid(s.sessionId))),
      ]
      if (ownerMissing) sessionOptions.push(h('option', { value: ownerId, key: '__stale' }, '（已失效）' + sid(ownerId)))

      const toc = [
        ['sa-look', '小伙伴形象'], ['sa-check', '环境部署'], ['sa-front', '个性外观'], ['sa-session', '接入会话'],
        ['sa-voice', '语音'], ['sa-interface', '界面与显示'], ['sa-start', '启动与设置'], ['sa-hotkeys', '全局热键'],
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
      const vkText = voiceKwsStatusText(vk, voiceKws.error)
      const wake = vk && vk.wake
      const wakeLive = !wake ? '' : wake.error ? '上次唤醒失败：' + wake.error
        : wake.ready ? '在听：' + (wake.keyword || value.voiceInterruptKeyword || '小伙伴')
          : (value.voiceEnabled && value.voiceMode === 'realtime' ? '唤醒词正在准备…' : '唤醒词只在「实时唤醒」方式下生效')
      const selectedProvider = vk && vk.voice && vk.voice.selection ? String(vk.voice.selection.providerId || '') : ''
      const selectedProviderLabel = selectedProvider === 'sensevoice-local' ? '本地 SenseVoice'
        : selectedProvider === 'deepseek-asr' ? 'DeepSeek 云端识别'
          : selectedProvider
      const friendlyVoiceError = (text) => {
        const e = String(text || '')
        if (/Insufficient Balance|HTTP 402/i.test(e)) return '云端语音识别余额不足（HTTP 402）——到 设置 → 插件 → 语音输入 换成本地 SenseVoice，或给当前账号充值'
        return e || '没听到'
      }

      const voiceTestListen = async () => {
        if (voiceTestBusy) return
        setVoiceTestBusy(true)
        setVoiceTestMsg('正在听你说（这句不会发送到会话）…')
        try {
          const r = await fetchJson('/screen-act/voice-test-listen')
          if (!r || r.ok !== true) { setVoiceTestMsg(String((r && r.error) || '试说启动失败')); setVoiceTestBusy(false); return }
          for (let i = 0; i < 32; i++) {
            await new Promise((resolve) => setTimeout(resolve, 600))
            let st = null
            try { st = await fetchJson('/screen-act/voice-kws') } catch { continue }
            const v = st && st.voice
            if (v && v.state === 'idle' && v.lastTiming) {
              const t = v.lastTiming
              if (t.ok) setVoiceTestMsg('听写结果：' + (v.lastText || '（空）') + ' · 识别 ' + (t.asrMs || 0) + ' ms · 总计 ' + (t.totalMs || 0) + ' ms')
              else setVoiceTestMsg('试说没成功：' + friendlyVoiceError(t.error))
              setVoiceTestBusy(false)
              return
            }
          }
          setVoiceTestMsg('还没等到结果，请再试一次（也可以看 环境部署 → 一键检查）')
        } catch (err) {
          setVoiceTestMsg('试说失败：' + String((err && err.message) || err))
        }
        setVoiceTestBusy(false)
      }
      const voiceTestSpeak = async () => {
        setVoiceTestMsg('正在试听…')
        try {
          const r = await fetchJson('/screen-act/voice-test-speak')
          setVoiceTestMsg(r && r.ok ? '正在朗读试听句…' : '试听失败：' + String((r && r.error) || '请检查 设置 → 插件 → 语音朗读'))
        } catch (err) {
          setVoiceTestMsg('试听失败：' + String((err && err.message) || err))
        }
      }

      const voiceCard = h('section', { className: 'sa-card', id: 'sa-voice' },
        sectionHead('05', '语音', '语音组件（约 22MB）已随安装包附带。识别用 DSH 自带的语音服务，不用时不占麦。'),
        h('div', { className: 'sa-inline', 'aria-live': 'polite' },
          h('span', { className: 'sa-desc', role: 'status' }, vkText),
        ),
        h(Row, {
          label: '启用语音输入',
          desc: '打开后可以用语音说话：点悬浮会话框里的话筒，或按语音热键开始听；说完会自动停下并发送给当前会话。语音组件已随安装包附带。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '启用语音输入', checked: value.voiceEnabled !== false, disabled, onChange: e => setField('voiceEnabled', e.target.checked) }),
        }),
        h(Row, {
          label: '语音方式',
          desc: '按键说话：每次点话筒或按热键才收音。实时唤醒：小伙伴一直听唤醒词，喊它就直接说；它正在干活时，再喊一次可以打断旧任务、听你新说的。',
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
          label: '说完后等多久自动停',
          desc: '说完后多久没有声音就当作这一句说完了。默认 1.5 秒；想词慢可以选 2.5 秒。任何时候点「停止听写」都会立刻结束录音去识别。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '说完后等多久自动停', disabled,
            value: [1000, 1500, 2500].includes(Number(value.voiceEndSilenceMs)) ? String(value.voiceEndSilenceMs) : '1500',
            onChange: e => setField('voiceEndSilenceMs', Number(e.target.value)),
          },
            h('option', { value: '1000', key: '1000' }, '快一点 · 1 秒'),
            h('option', { value: '1500', key: '1500' }, '标准 · 1.5 秒（默认）'),
            h('option', { value: '2500', key: '2500' }, '慢一点 · 2.5 秒'),
          ),
        }),
        h(Row, {
          label: '连续对话',
          desc: '回答结束后，自动再等你 20 秒接着说下一句，不用再点话筒；说「退下吧」会停止等待。实时唤醒模式已经有唤醒词，不叠加这个窗口。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '连续对话', checked: value.voiceContinuous === true, disabled, onChange: e => setField('voiceContinuous', e.target.checked) }),
        }),
        h(Row, {
          label: '唤醒词',
          desc: '默认「小伙伴」。实时唤醒时，喊它开始说话；执行任务时，喊它也可以打断旧任务。建议 3–4 个字，避开日常口头禅；保存前会检查能不能读出来。',
          disabled,
          control: h('input', {
            type: 'text', className: 'sa-select', style: { minWidth: 120, width: 140 },
            'aria-label': '唤醒词', disabled, spellCheck: false, autoComplete: 'off',
            defaultValue: String(value.voiceInterruptKeyword ?? '小伙伴'),
            key: String(value.voiceInterruptKeyword ?? '小伙伴'),
            onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } },
            onBlur: async e => {
              const t = String(e.target.value || '').trim()
              if (!t || t === String(value.voiceInterruptKeyword ?? '小伙伴')) { setWakeMsg(''); return }
              setWakeMsg('正在检查这个唤醒词…')
              try {
                const r = await fetchJson('/screen-act/voice-wake-check?text=' + encodeURIComponent(t))
                if (!r || r.ok !== true) { setWakeMsg(String(r?.error || '这个唤醒词读不出来，换一个')); return }
                await setField('voiceInterruptKeyword', t)
                setWakeMsg('已换成「' + t + '」；正在用新唤醒词重启…')
                setTimeout(() => { loadVoiceKws(); setWakeMsg('') }, 900)
              } catch (err) {
                setWakeMsg('唤醒词检查失败：' + String((err && err.message) || err))
              }
            },
          }),
        }),
        h(Row, {
          label: '唤醒灵敏度',
          desc: '阈值越低越容易唤醒，也更容易被旁人提到同一个词时叫醒。默认「更灵敏」（0.15）；自己设的冷门唤醒词可以试「最灵敏」（0.08）；误唤醒多就调回标准/更稳。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '唤醒灵敏度', disabled,
            value: ['strict', 'standard', 'high', 'max'].includes(value.voiceWakeSensitivity) ? value.voiceWakeSensitivity : 'high',
            onChange: e => setField('voiceWakeSensitivity', e.target.value),
          },
            h('option', { value: 'strict', key: 'strict' }, '更稳 · 0.35'),
            h('option', { value: 'standard', key: 'standard' }, '标准 · 0.25'),
            h('option', { value: 'high', key: 'high' }, '更灵敏 · 0.15（默认）'),
            h('option', { value: 'max', key: 'max' }, '最灵敏 · 0.08'),
          ),
        }),
        (wakeMsg || wakeLive) ? h('p', { className: 'sa-desc sa-hint', role: 'status' }, wakeMsg || wakeLive) : null,
        h(Row, {
          label: '语音回复自动朗读',
          desc: '你用语音提问时，它会把最后的文字回答读给你听；打字提问不自动读。开始新的语音输入时，朗读会立刻停下；说话过程中上一轮的回答也不会抢着朗读。朗读时可以随时点红色「停止朗读」。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '语音回复自动朗读', checked: value.voiceAutoSpeak !== false, disabled, onChange: e => setField('voiceAutoSpeak', e.target.checked) }),
        }),
        h('p', { className: 'sa-desc sa-hint' }, '识别器在 DSH 的 设置 → 插件 → 语音输入 里选，云端和本地都可以，screen-act 跟随你选的那个：DeepSeek 云端识别（登录账号；余额/额度由账号决定）或 本地 SenseVoice（下载约 240 MB，本地识别、不花云端额度）。'),
        h('p', { className: 'sa-desc sa-hint' },
          (selectedProviderLabel ? '当前 DSH 语音识别器：' + selectedProviderLabel + '。' : '')
          + '如果试说提示「HTTP 402: Insufficient Balance」，就是云端账号余额不足——换成本地 SenseVoice，或充值后再试。语音识别失败时，也可以到「环境部署」看是哪一环。'),
        h('div', { className: 'sa-inline' },
          h('button', { type: 'button', className: 'sa-btn', disabled: disabled || voiceTestBusy || value.voiceEnabled === false, onClick: voiceTestListen },
            voiceTestBusy ? '听取中…' : '试说一句'),
          h('button', { type: 'button', className: 'sa-btn', disabled, onClick: voiceTestSpeak }, '试听朗读'),
        ),
        voiceTestMsg ? h('p', { className: 'sa-desc sa-hint', role: 'status' }, voiceTestMsg) : null,
      )

      const sessionCard = h('section', { className: 'sa-card', id: 'sa-session' },
        sectionHead('04', '接入的会话', '小伙伴只跟随一个会话。圆团的气泡、悬浮会话框和状态只显示这个会话；其它会话仍可使用 screen_action（同样受让路保护），但不会接管小伙伴。'),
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
        h('p', { className: 'sa-desc' }, '第一次在某个会话里使用 screen_action 时会自动接入；也可以在这里手动切换。'),
      )

      const checkCard = h('section', { className: 'sa-card', id: 'sa-check' },
        sectionHead('02', '环境部署', '第一次用，点「一键部署」——会检查 screen-act unified 模式、拉起圆团、准备可选的本地 OCR。平时排查点「一键检查并修复」，能自动补齐的会直接部署。'),
        h('div', { className: 'sa-check-actions' },
          h('button', { type: 'button', className: 'sa-check-btn', disabled: setupUi.loading, onClick: runSetupUi, title: '检查 screen-act unified 模式、接入当前会话、拉起圆团、准备可选本地 OCR（首次约下载 30MB）' },
            h('span', { className: 'sa-check-btn-title' }, setupUi.loading ? '正在部署…' : '一键部署'),
            h('span', { className: 'sa-check-btn-sub' }, '第一次用点这个 · 检查 unified 模式、拉起圆团、准备 OCR'),
          ),
          h('button', { type: 'button', className: 'sa-check-btn', disabled: check.loading, onClick: runCheck, title: '先只读检查 screen-act unified 模式、OCR、圆团、语音与看图能力；能自动补齐的（圆团 / OCR 模型）会直接部署再检查' },
            h('span', { className: 'sa-check-btn-title' }, check.loading ? '正在检查并修复…' : '一键检查并修复'),
            h('span', { className: 'sa-check-btn-sub' }, '平时排查 · 先检查，能自动部署的直接补齐（圆团 / OCR 模型）'),
          ),
        ),
        setupUi.loading ? h('p', { className: 'sa-desc', role: 'status' }, setupProgress || '正在部署…') : null,
        setupUi.error ? h('p', { className: 'sa-error', role: 'alert' }, '部署失败：' + setupUi.error) : null,
        setupUi.text ? h('pre', { className: 'sa-desc', style: { whiteSpace: 'pre-wrap', margin: '6px 0 2px' } }, setupUi.text) : null,
        check.error ? h('p', { className: 'sa-error', role: 'alert' }, '自检失败：' + check.error) : null,
        check.report ? h('div', { className: 'sa-check-list', 'aria-live': 'polite' },
          h('p', { className: 'sa-note' }, check.report.summary || ''),
          Array.isArray(check.report.healed) && check.report.healed.length ? h('p', { className: 'sa-note' }, '已自动补齐：' + check.report.healed.join('、')) : null,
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
          h('button', { type: 'button', className: 'sa-btn', disabled: diag.loading, onClick: diag.preview ? confirmDiagnostics : runDiagnostics, title: '先预览即将打包的文件与大小，再确认把版本、unified 状态、最近动作/阶段、系统、overlay 状态、依赖、自检结果与日志打成 zip（不含截图、OCR 文字或输入值）' },
            diag.loading ? (diag.preview ? '正在打包…' : '正在预览…') : (diag.preview ? '确认打包' : '预览诊断包'),
          ),
          h('span', { className: 'sa-desc' }, '遇到小状况时，把这个 zip 发给作者就好：451499867@qq.com —— v3 诊断包含 unified 最近动作/阶段，不含截图、OCR 文字或输入值'),
        ),
        diag.preview ? h('div', { className: 'sa-desc' },
          h('p', null, '即将打包（' + diag.totalBytes + ' 字节）：' + diag.preview.map((x) => x.name + ' ' + x.bytes + 'b').join(' · ')),
          h('p', null, diag.privacy || ''),
          h('button', { type: 'button', className: 'sa-btn', onClick: () => setDiag({ loading: false, path: '', error: '', preview: null, totalBytes: 0, privacy: '' }) }, '取消'),
        ) : null,
        diag.error ? h('p', { className: 'sa-error', role: 'alert' }, '导出失败：' + diag.error) : null,
        diag.path ? h('div', { className: 'sa-inline sa-diag-path' },
          h('code', { className: 'sa-diag-code', title: diag.path }, diag.path),
          h('button', { type: 'button', className: 'sa-btn', onClick: async (ev) => { try { await navigator.clipboard.writeText(diag.path); ev.currentTarget.textContent = '已复制'; setTimeout(() => { if (ev.currentTarget.isConnected) ev.currentTarget.textContent = '复制路径' }, 1200) } catch { } } }, '复制路径'),
        ) : null,
      )

      const gpal = ({
        classic: [['看 · 观察', '薄荷绿', '#34D399'], ['动 · 操作', '樱花粉', '#FF8FB5'], ['成 · 完成', '紫罗兰', '#C28AFF'], ['错 · 接管', '警示红', '#FF4D5E']],
        sakura: [['看 · 观察', '晚霞橙', '#FF8F5A'], ['动 · 操作', '湖光青', '#2ED3C6'], ['成 · 完成', '月光白', '#E6F1FF'], ['错 · 接管', '警示红', '#FF4D5E']],
        ocean: [['看 · 观察', '海盐蓝', '#3366FF'], ['动 · 操作', '琥珀棕', '#C58B5C'], ['成 · 完成', '银雾灰', '#C3CBD9'], ['错 · 接管', '警示红', '#FF4D5E']],
        aurora: [['看 · 观察', '星云紫', '#A17CFF'], ['动 · 操作', '柠檬黄', '#F4D35E'], ['成 · 完成', '晴空蓝', '#4DC9FF'], ['错 · 接管', '警示红', '#FF4D5E']],
      }[value.lookGlowTheme] || [['看 · 观察', '薄荷绿', '#34D399'], ['动 · 操作', '樱花粉', '#FF8FB5'], ['成 · 完成', '紫罗兰', '#C28AFF'], ['错 · 接管', '警示红', '#FF4D5E']])
      const gwidth = ['slim', 'mid', 'thick', 'ultra'].includes(value.lookGlowWidth) ? value.lookGlowWidth : 'thick'
      const gspeed = ['slow', 'calm', 'brisk'].includes(value.lookGlowSpeed) ? value.lookGlowSpeed : 'calm'
      const gstrength = ['soft', 'standard', 'bright'].includes(value.lookGlowStrength) ? value.lookGlowStrength : 'standard'
      const gvars = {
        '--sa-glow-c1': gpal[0][2], '--sa-glow-c2': gpal[1][2], '--sa-glow-c3': gpal[2][2], '--sa-glow-c4': gpal[3][2], '--sa-glow-tint': gpal[0][2],
        '--sa-glow-dur': { slow: '6.5s', calm: '4.5s', brisk: '3.0s' }[gspeed],
        '--sa-glow-ring': { slim: '1.6px', mid: '2.2px', thick: '3.2px', ultra: '4.2px' }[gwidth],
        '--sa-glow-blur': { slim: '6px', mid: '10px', thick: '16px', ultra: '24px' }[gwidth],
        '--sa-glow-op': { soft: '0.41', standard: '0.60', bright: '0.78' }[gstrength],
      }
      const shape = COMPANION_SHAPES.find((s) => s.id === value.companionShape) || COMPANION_SHAPES[0]
      const shapePalettePreview = (COMPANION_PREVIEWS[shape.id] || COMPANION_PREVIEWS.blob || {})
      const _previewFilter = isDollShape ? '' : _filterForShape(shape.id)
      const lookPreview = isDollShape ? shapePalettePreview.original : (shapePalettePreview[palette.id === 'custom' ? 'original' : palette.id] || COMPANION_PREVIEWS.blob.original)
      const lookCard = h('section', { className: 'sa-card', id: 'sa-look' },
        sectionHead('01', '小伙伴的形象', '它最早是一颗带小泪滴的绿色圆团。现在来了许多小伙伴（v1 / v2 / v3 / v4 玩偶系列）；较早几代有六套主打色，玩偶系列保留原画配色、可以单独调光效颜色——最初的样子，一直留在第一格，随时可以回来。'),
        h('div', {
          className: 'sa-look-stage' + (value.reduceMotion ? ' quiet' : ''),
          style: { '--sa-palette-body': palette.body, '--sa-palette-glow': palette.glow },
        },
          h('div', { className: 'sa-look-orb' },
            (!isDollShape && value.companionColor === 'custom') ? h(TintPreview, { src: lookPreview, shapeId: shape.id, hex: _customHex, alt: '小伙伴的当前形象预览：' + shape.name + '，' + palette.name }) : h('img', { src: lookPreview, alt: '小伙伴的当前形象预览：' + shape.name + '，' + (isDollShape ? shape.tag : palette.name), draggable: false, style: _previewFilter ? { filter: _previewFilter } : undefined }),
          ),
          h('div', { className: 'sa-look-meta' },
            h('span', { className: 'sa-look-name' }, isDollShape ? shape.name + ' · ' + shape.tag.replace('玩偶系列 · ', '') : shape.name + ' · ' + palette.name),
            h('span', { className: 'sa-look-desc' }, isDollShape ? shape.desc : shape.desc + ' ' + palette.desc),
            h('span', { className: 'sa-look-tag' }, shape.id === 'blob' && palette.id === 'original' ? '初代圆团 · 一直保留' : shape.tag),
          ),
        ),
        h('details', { className: 'sa-fold' },
          h('summary', null, '换形象 / 换颜色'),
                  h('div', { className: 'sa-subhead', key: 'shape-head' },
                    h('span', { className: 'sa-subhead-title' }, '形象款式'),
                    (shape.id !== 'blob' || palette.id !== 'original')
                      ? h('button', { type: 'button', className: 'sa-linkbtn', disabled, onClick: () => { setField('companionShape', 'blob'); setField('companionColor', 'original') } }, '回到初代圆团')
                      : null,
                  ),
                  (() => {
                    const page = SHAPE_PAGES[shapePage] || SHAPE_PAGES[0]
                    const pageCount = SHAPE_PAGES.length
                    const pageShapes = COMPANION_SHAPES.filter((s) => page.ids.includes(s.id))
                    return [
                      h('div', { className: 'sa-shape-pager', key: 'shape-pager' },
                        h('button', {
                          type: 'button', className: 'sa-pagebtn', title: '上一页',
                          disabled: disabled || shapePage <= 0,
                          'aria-label': '上一页形象',
                          onClick: () => setShapePage((p) => Math.max(0, p - 1)),
                        }, '‹'),
                        h('div', { className: 'sa-pageinfo', 'aria-live': 'polite' },
                          h('span', { className: 'sa-page-title' }, page.title),
                          h('span', { className: 'sa-page-count' }, (shapePage + 1) + ' / ' + pageCount),
                        ),
                        h('button', {
                          type: 'button', className: 'sa-pagebtn', title: '下一页',
                          disabled: disabled || shapePage >= pageCount - 1,
                          'aria-label': '下一页形象',
                          onClick: () => setShapePage((p) => Math.min(pageCount - 1, p + 1)),
                        }, '›'),
                      ),
                      h('div', { className: 'sa-shapes', role: 'group', key: 'shape-grid-' + page.id, 'aria-label': page.title + ' 的小伙伴形象款式' },
                        ...pageShapes.map((s) => h('button', {
                          type: 'button', key: s.id,
                          className: 'sa-shape' + (s.id === shape.id ? ' active' : ''),
                          'aria-pressed': s.id === shape.id,
                          'aria-label': '形象款式：' + s.name,
                          disabled,
                          onClick: () => { setField('companionShape', s.id); if (DOLL_SHAPE_IDS.includes(s.id) && value.companionColor === 'custom') setField('companionColor', 'original') },
                        },
                          (value.companionColor === 'custom' && !DOLL_SHAPE_IDS.includes(s.id)) ? h(TintPreview, { className: 'sa-shape-img', src: ((COMPANION_PREVIEWS[s.id] || COMPANION_PREVIEWS.blob || {})['original']) || COMPANION_PREVIEWS.blob.original, shapeId: s.id, hex: _customHex, alt: '' }) : h('img', {
                            className: 'sa-shape-img',
                            src: (DOLL_SHAPE_IDS.includes(s.id) ? ((COMPANION_PREVIEWS[s.id] || {}).original) : ((COMPANION_PREVIEWS[s.id] || COMPANION_PREVIEWS.blob || {})[palette.id === 'custom' ? 'original' : palette.id])) || COMPANION_PREVIEWS.blob.original,
                            style: (!DOLL_SHAPE_IDS.includes(s.id) && _filterForShape(s.id)) ? { filter: _filterForShape(s.id) } : undefined,
                            alt: '', draggable: false,
                          }),
                          h('span', { className: 'sa-shape-text' },
                            h('span', { className: 'sa-shape-name' }, s.name),
                            h('span', { className: 'sa-shape-tag' }, s.tag),
                          ),
                        )),
                      ),
                    ]
                  })(),
                  ...(isDollShape ? [
                    h('div', { className: 'sa-subhead', key: 'doll-glow-head' },
                      h('span', { className: 'sa-subhead-title' }, '光效颜色 · 主打色'),
                      value.companionColor !== 'original'
                        ? h('button', { type: 'button', className: 'sa-linkbtn', disabled, onClick: () => setField('companionColor', 'original') }, '恢复初始光效')
                        : null,
                    ),
                    h('div', { className: 'sa-swatches sa-glowboard', role: 'group', 'aria-label': '玩偶系列光效颜色', key: 'doll-glow-swatches' },
                      ...COMPANION_PALETTES.map((p) => h('button', {
                        type: 'button', key: p.id,
                        className: 'sa-swatch' + (p.id === palette.id ? ' active' : ''),
                        'aria-pressed': p.id === palette.id,
                        'aria-label': '光效颜色：' + p.name,
                        disabled,
                        onClick: () => setField('companionColor', p.id),
                      },
                        h('span', { className: 'sa-swatch-dot', style: { background: 'radial-gradient(circle at 35% 30%, #fff 0%, ' + p.glow + ' 45%, ' + p.body + ' 100%)' } }),
                        h('span', { className: 'sa-swatch-name' }, p.name),
                      )),
                    ),
                    h('p', { className: 'sa-desc', key: 'doll-glow-note' }, '光效板只调整身后的光晕颜色；三只垂耳兔的原画配色不变。'),
                  ] : [
                  h('div', { className: 'sa-subhead', key: 'palette-head' },
                    h('span', { className: 'sa-subhead-title' }, '配色主题'),
                    value.companionColor !== 'original'
                      ? h('button', { type: 'button', className: 'sa-linkbtn', disabled, onClick: () => setField('companionColor', 'original') }, '回到初代色')
                      : null,
                  ),
                  h('div', { className: 'sa-swatches', role: 'group', 'aria-label': '圆团配色主题', key: 'palette-swatches' },
                    ...COMPANION_PALETTES.map((p) => h('button', {
                      type: 'button', key: p.id,
                      className: 'sa-swatch' + (p.id === palette.id ? ' active' : ''),
                      'aria-pressed': p.id === palette.id,
                      'aria-label': '圆团配色：' + p.name,
                      disabled,
                      onClick: () => setField('companionColor', p.id),
                    },
                      h('span', { className: 'sa-swatch-dot' + (p.id === 'original' ? ' sa-swatch-dot-original' : ''), style: p.id === 'original' ? undefined : { background: 'linear-gradient(140deg, ' + p.body + ', ' + p.glow + ')' } }),
                      h('span', { className: 'sa-swatch-name' }, p.name),
                    )),
                  ),
                  h('div', { className: 'sa-custompalette' + (value.companionColor === 'custom' ? ' active' : ''), key: 'palette-custom' },
          h('button', { type: 'button', className: 'sa-palette-btn', disabled, onClick: () => setField('companionColor', 'custom') },
            h('span', { className: 'sa-palette-art', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: "<svg viewBox=\"0 0 64 64\" width=\"34\" height=\"34\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M32 5C17 5 5 15 5 30c0 13 9 22 20 22 6 0 8-4 5-9-2-4 1-8 6-8h5c8 0 13-4 13-13C54 13 44 5 32 5z\" fill=\"#ffd6e4\" stroke=\"#9a5d72\" stroke-width=\"2.2\"/><circle cx=\"18\" cy=\"21\" r=\"4\" fill=\"#67cdb4\"/><circle cx=\"30\" cy=\"14\" r=\"4\" fill=\"#ffbc54\"/><circle cx=\"43\" cy=\"20\" r=\"4\" fill=\"#c28aff\"/><circle cx=\"47\" cy=\"32\" r=\"3.5\" fill=\"#5aa8ee\"/><circle cx=\"23\" cy=\"38\" r=\"2.2\" fill=\"#3a2e39\"/><circle cx=\"35\" cy=\"38\" r=\"2.2\" fill=\"#3a2e39\"/><path d=\"M26 44q4 4 8 0\" stroke=\"#9a5d72\" stroke-width=\"1.8\" fill=\"none\" stroke-linecap=\"round\"/><circle cx=\"17\" cy=\"43\" r=\"2.5\" fill=\"#ff9fb8\" opacity=\".8\"/><circle cx=\"43\" cy=\"43\" r=\"2.5\" fill=\"#ff9fb8\" opacity=\".8\"/></svg>" } }),
            h('span', { className: 'sa-palette-text' }, h('span', { className: 'sa-palette-name' }, '自选色 · Q 版调色板'), h('span', { className: 'sa-palette-desc' }, '点这里，调一个只属于它的颜色')),
          ),
          h('input', { type: 'color', className: 'sa-palette-color', value: _customHex, disabled, 'aria-label': '自选颜色', onChange: e => queueCustomColor(e.target.value, false) }),
        ),
        ]),
        h('p', { className: 'sa-desc' }, 'v1、v2 与 v3 的形象都可以换配色和光效；换色只改形象本体与光晕，眼睛、泪滴以及思考、开心、惊讶等状态表情都保持原样。v4 玩偶系列保留原画配色，不调本体颜色；用上面的光效板单独调光晕。'),
        ),

        h(Row, {
          label: '小伙伴大小',
          desc: '调整桌面上圆团的大小。手动输入百分比，范围 120–240（默认 120）。',
          disabled,
          control: h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('input', {
              ref: scaleRef,
              type: 'number', min: 120, max: 240, step: 5, inputMode: 'numeric',
              value: scaleText, 'aria-label': '小伙伴大小（120 到 240 百分比）',
              disabled,
              onChange: e => {
                const t = e.target.value
                setScaleText(t)
                const n = Number(t)
                if (t.trim() !== '' && Number.isFinite(n) && n >= 120 && n <= 240) {
                  const v = Math.round(n) / 100
                  setScaleUi(v)
                  pushScale(v)
                }
              },
              onBlur: e => {
                const n = Number(e.target.value)
                const pct = (e.target.value.trim() !== '' && Number.isFinite(n)) ? Math.min(240, Math.max(120, Math.round(n))) : Math.round(scaleUi * 100)
                setScaleText(String(pct))
                setScaleUi(pct / 100)
                pushScale(pct / 100)
              },
              onKeyDown: e => { if (e.key === 'Enter') e.currentTarget.blur() },
              style: { width: '68px' },
            }),
            h('span', { className: 'sa-desc' }, '% · 范围 120–240'),
          ),
        }),
        h(Row, {
          label: '环绕光晕',
          desc: isDollShape ? '小伙伴身后那圈柔光，颜色跟上面的光效板走；也可以关掉。' : '小伙伴身后那圈柔光，会自动跟着配色变色；也可以关掉。',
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
          label: '表情丰富度',
          desc: '标准：会眨眼、猪团偶尔扇翅膀，开心和惊讶有轻微动作；安静：只换表情，不主动动。开启「安静一点」时始终静止。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '表情丰富度', disabled,
            value: value.moodRichness === 'quiet' ? 'quiet' : 'standard',
            onChange: e => setField('moodRichness', e.target.value),
          },
            h('option', { value: 'standard', key: 'standard' }, '标准（默认）'),
            h('option', { value: 'quiet', key: 'quiet' }, '安静 · 只换表情'),
          ),
        }),
        h(Row, {
          label: '安静一点（减少动效）',
          desc: '关闭小伙伴的漂浮、回弹和悬停放大等小动作；状态、文字和悬浮会话框照常更新。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '安静一点（减少动效）', checked: value.reduceMotion === true, disabled, onChange: e => setField('reduceMotion', e.target.checked) }),
        }),
      )

      const interfaceCard = h('section', { className: 'sa-card', id: 'sa-interface' },
        sectionHead('06', '界面与显示', '悬浮会话框和状态展示在屏幕上的样子。'),
        h(Row, {
          label: '悬浮会话框显示名',
          desc: '顶栏短名 2–6 字；悬停看全名。',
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
          desc: '忙碌时自动显示进度，完成后收起。',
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
          label: '反馈组合',
          desc: '任务反馈：任务阶段光环、气泡，或者一起。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '任务阶段光环与气泡反馈方式', disabled,
            value: ['both','glow','bubble'].includes(value.lookFeedback) ? value.lookFeedback : 'both',
            onChange: e => setField('lookFeedback', e.target.value),
          },
            h('option', { value: 'both', key: 'both' }, '任务阶段光环 + 气泡（默认）'),
            h('option', { value: 'glow', key: 'glow' }, '仅任务阶段光环'),
            h('option', { value: 'bubble', key: 'bubble' }, '仅气泡'),
          ),
        }),
        h(Row, {
          label: '任务阶段光环',
          desc: '四周流光，颜色表示当前状态。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '任务阶段光环', checked: value.lookGlow !== false, disabled, onChange: e => setField('lookGlow', e.target.checked) }),
        }),
        h(Row, {
          label: '气泡话密度',
          desc: '安静：只在等待/出错时说话；标准：每个阶段一句；详细：每句前带「第 N 步」。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '任务阶段气泡话密度', disabled,
            value: ['quiet', 'normal', 'detailed'].includes(value.feedbackDensity) ? value.feedbackDensity : 'normal',
            onChange: e => setField('feedbackDensity', e.target.value),
          },
            h('option', { value: 'quiet', key: 'quiet' }, '安静'),
            h('option', { value: 'normal', key: 'normal' }, '标准（默认）'),
            h('option', { value: 'detailed', key: 'detailed' }, '详细 · 带第 N 步'),
          ),
        }),
        h(Row, {
          label: '气泡语音朗读',
          desc: '可选、默认关。开启后用现有语音朗读组件念出阶段气泡短句（需要先在 DSH 语音朗读里准备）；与语音输入互不替代。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '气泡语音朗读', checked: value.narrateBubbles === true, disabled, onChange: e => setField('narrateBubbles', e.target.checked) }),
        }),
        h(Row, {
          label: '全屏让路',
          desc: '全屏时自动隐藏，退出后恢复。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '全屏让路', checked: value.fullscreenYield !== false, disabled, onChange: e => setField('fullscreenYield', e.target.checked) }),
        }),
        h(Row, {
          label: '置顶重举',
          desc: '被置顶窗口挡住时重新举到最上。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '置顶重举', checked: value.topmostReassert !== false, disabled, onChange: e => setField('topmostReassert', e.target.checked) }),
        }),
        h(Row, {
          label: '抢输入保护',
          desc: '你用键鼠时先让路：动作前最多等一下；执行中动键鼠会停下当前这一步。关掉后仍可在悬浮窗里用「停手 / 交给我」手动管理。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '抢输入保护', checked: value.takeoverGuard !== false, disabled, onChange: e => setField('takeoverGuard', e.target.checked) }),
        }),
        h(Row, {
          label: '让路等待',
          desc: '用户还在动键鼠时，screen_action 在动作前最多等多久（停手了就继续）。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '让路等待时间', disabled,
            value: Number(value.yieldWaitMs) === 1000 || Number(value.yieldWaitMs) === 1500 ? '1000' : ([3000, 5000].includes(Number(value.yieldWaitMs)) ? String(value.yieldWaitMs) : '5000'),
            onChange: e => setField('yieldWaitMs', Number(e.target.value)),
          },
            h('option', { value: '1000', key: '1000' }, '短 · 1 秒'),
            h('option', { value: '3000', key: '3000' }, '标准 · 3 秒'),
            h('option', { value: '5000', key: '5000' }, '长 · 5 秒（默认）'),
          ),
        }),
        h(Row, {
          label: '托盘状态通知',
          desc: '后台运行时在托盘显示进度，完成后提醒。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '托盘状态通知', checked: value.trayStatus === true, disabled, onChange: e => setField('trayStatus', e.target.checked) }),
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
        sectionHead('08', '全局热键', '在任何窗口里都能用。格式像 Ctrl+Alt+Space；某个输入框留空 = 关闭那一个热键，改完离开输入框立刻生效。'),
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
        sectionHead('07', '启动与设置', '小伙伴什么时候出现、要不要显示在画面里，以及它待的位置。'),
        h(Row, {
          label: '随 DSH 启动',
          desc: '打开 DSH 时小伙伴就自动出现，不用再手动启动。',
          disabled,
          control: h('input', { type: 'checkbox', className: 'sa-check', 'aria-label': '随 DSH 启动', checked: value.autoStart !== false, disabled, onChange: e => setField('autoStart', e.target.checked) }),
        }),
        h(Row, {
          label: '显示圆团',
          desc: '关掉只是不画出圆团；热键和 screen_action 不受影响。',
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
        sectionHead('03', '个性外观', '气泡材质和任务阶段光环颜色——把屏幕上的小细节调成你的样子。'),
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
          label: '气泡材质',
          desc: '圆团对话、自动状态与阶段气泡的底色和描边。奶白是默认的 react-fukidashi 软气泡；DSH 深浅是同一形态的鲸尾气泡；樱花、米纸、薄荷是同一套纯色气泡。',
          disabled,
          control: h('select', {
            className: 'sa-select', 'aria-label': '气泡材质', disabled,
            value: ['cloud', 'dsh', 'dshlight', 'sakura', 'paper', 'mint'].includes(value.bubbleMaterial) ? value.bubbleMaterial : 'cloud',
            onChange: e => setField('bubbleMaterial', e.target.value),
          },
            h('option', { value: 'cloud', key: 'cloud' }, '奶白 · 软气泡（默认）'),
            h('option', { value: 'dsh', key: 'dsh' }, 'DSH 原生 · 深色鲸尾'),
            h('option', { value: 'dshlight', key: 'dshlight' }, 'DSH 原生 · 浅色鲸尾'),
            h('option', { value: 'sakura', key: 'sakura' }, '樱花'),
            h('option', { value: 'paper', key: 'paper' }, '米纸'),
            h('option', { value: 'mint', key: 'mint' }, '薄荷'),
          ),
        }),
        h(Row, {
          label: '气泡透明度',
          desc: '调低时气泡底会变透；文字始终清晰。只影响圆团气泡与阶段气泡，不影响系统 toast；DSH 原生固定实色。',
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
            classic: [['看 · 观察', '薄荷绿', '#34D399'], ['动 · 操作', '樱花粉', '#FF8FB5'], ['成 · 完成', '紫罗兰', '#C28AFF'], ['错 · 接管', '警示红', '#FF4D5E']],
            sakura: [['看 · 观察', '晚霞橙', '#FF8F5A'], ['动 · 操作', '湖光青', '#2ED3C6'], ['成 · 完成', '月光白', '#E6F1FF'], ['错 · 接管', '警示红', '#FF4D5E']],
            ocean: [['看 · 观察', '海盐蓝', '#3366FF'], ['动 · 操作', '琥珀棕', '#C58B5C'], ['成 · 完成', '银雾灰', '#C3CBD9'], ['错 · 接管', '警示红', '#FF4D5E']],
            aurora: [['看 · 观察', '星云紫', '#A17CFF'], ['动 · 操作', '柠檬黄', '#F4D35E'], ['成 · 完成', '晴空蓝', '#4DC9FF'], ['错 · 接管', '警示红', '#FF4D5E']],
          }[value.lookGlowTheme] || [['看 · 观察', '薄荷绿', '#34D399'], ['动 · 操作', '樱花粉', '#FF8FB5'], ['成 · 完成', '紫罗兰', '#C28AFF'], ['错 · 接管', '警示红', '#FF4D5E']])
          const gwidth = ['slim', 'mid', 'thick', 'ultra'].includes(value.lookGlowWidth) ? value.lookGlowWidth : 'thick'
          const gspeed = ['slow', 'calm', 'brisk'].includes(value.lookGlowSpeed) ? value.lookGlowSpeed : 'calm'
          const gstrength = ['soft', 'standard', 'bright'].includes(value.lookGlowStrength) ? value.lookGlowStrength : 'standard'
          const gvars = {
            '--sa-glow-c1': gpal[0][2], '--sa-glow-c2': gpal[1][2], '--sa-glow-c3': gpal[2][2], '--sa-glow-c4': gpal[3][2], '--sa-glow-tint': gpal[0][2],
            '--sa-glow-dur': { slow: '6.5s', calm: '4.5s', brisk: '3.0s' }[gspeed],
            '--sa-glow-ring': { slim: '1.6px', mid: '2.2px', thick: '3.2px', ultra: '4.2px' }[gwidth],
            '--sa-glow-blur': { slim: '6px', mid: '10px', thick: '16px', ultra: '24px' }[gwidth],
            '--sa-glow-op': { soft: '0.41', standard: '0.60', bright: '0.78' }[gstrength],
          }
          return h(React.Fragment, null,
            h(Row, {
              label: '任务阶段光环配色',
              desc: '设置面板四周的预览会按当前主题依次显示 看 · 观察 / 动 · 操作 / 成 · 完成 / 错 · 接管 四种颜色（等 沿用等待提醒色），并随厚度、速度、强度实时变化。关闭任务阶段光环时，预览也一起关闭。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '任务阶段光环配色', disabled,
                value: ['classic', 'sakura', 'ocean', 'aurora'].includes(value.lookGlowTheme) ? value.lookGlowTheme : 'classic',
                onChange: e => setField('lookGlowTheme', e.target.value),
              },
                h('option', { value: 'classic', key: 'classic' }, '经典 · 看 薄荷绿 / 动 樱花粉 / 成 紫罗兰 / 错 警示红（默认）'),
                h('option', { value: 'sakura', key: 'sakura' }, '樱花 · 看 晚霞橙 / 动 湖光青 / 成 月光白 / 错 警示红'),
                h('option', { value: 'ocean', key: 'ocean' }, '海雾 · 看 海盐蓝 / 动 琥珀棕 / 成 银雾灰 / 错 警示红'),
                h('option', { value: 'aurora', key: 'aurora' }, '极光 · 看 星云紫 / 动 柠檬黄 / 成 晴空蓝 / 错 警示红'),
              ),
            }),
            h('div', { className: 'sa-glow-legend', role: 'group', 'aria-label': '当前任务阶段光环四色：看 · 观察 / 动 · 操作 / 成 · 完成 / 错 · 接管' },
              ...gpal.map(([role, name, color]) => h('span', { key: role },
                h('i', { style: { background: color } }),
                role + ' · ' + name
              )),
            ),
            h(Row, {
              label: '任务阶段光环厚度',
              desc: '任务阶段光环从屏幕边缘向内发光的厚度：细 24 / 中 44 / 厚 64（默认）/ 超厚 96px。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '任务阶段光环厚度', disabled, value: gwidth,
                onChange: e => setField('lookGlowWidth', e.target.value),
              },
                h('option', { value: 'slim', key: 'slim' }, '细 · 24px'),
                h('option', { value: 'mid', key: 'mid' }, '中 · 44px'),
                h('option', { value: 'thick', key: 'thick' }, '厚 · 64px（默认）'),
                h('option', { value: 'ultra', key: 'ultra' }, '超厚 · 96px'),
              ),
            }),
            h(Row, {
              label: '任务阶段光环速度',
              desc: '亮起时展开的快慢：慢约 1.9 秒 / 舒缓约 1.3 秒（默认）/ 轻快约 0.9 秒。亮起后保持稳定。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '任务阶段光环速度', disabled, value: gspeed,
                onChange: e => setField('lookGlowSpeed', e.target.value),
              },
                h('option', { value: 'slow', key: 'slow' }, '慢 · 约 1.9s'),
                h('option', { value: 'calm', key: 'calm' }, '舒缓 · 约 1.3s（默认）'),
                h('option', { value: 'brisk', key: 'brisk' }, '轻快 · 约 0.9s'),
              ),
            }),
            h(Row, {
              label: '任务阶段光环强度',
              desc: '任务阶段光环的亮度：柔和、标准（默认）、明亮。',
              disabled,
              control: h('select', {
                className: 'sa-select', 'aria-label': '任务阶段光环强度', disabled, value: gstrength,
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
      return h('section', { className: 'sa-settings' + (glowFrameOn ? ' sa-glowframe' + (value.reduceMotion ? ' still' : '') : ''), 'aria-label': '小伙伴设置', style: glowFrameOn ? gvars : undefined },
        h('style', null, CSS),
        glowFrameOn ? h(GlowPreviewCanvas, {
          themeKey: value.lookGlowTheme,
          colors: gpal.map((x) => x[2]),
          width: gwidth,
          speed: gspeed,
          strength: gstrength,
          reduceMotion: value.reduceMotion === true,
        }) : null,
        !writable && snap.status !== 'loading'
          ? h('p', { className: 'sa-warn', role: 'status' }, '当前配置暂不可编辑（只读状态）。')
          : null,
        error ? h('p', { className: 'sa-error', role: 'alert' }, error) : null,
        h('header', { className: 'sa-hero' },
          h('div', null,
            h('div', { className: 'sa-eyebrow' }, 'SCREEN-ACT · 桌面小伙伴'),
            h('h3', { className: 'sa-title' }, '小伙伴设置'),
            h('p', { className: 'sa-sub' }, '把说话、会话、让路和形象调成你喜欢的样子。所有设置都会立即生效。'),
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
        lookCard, checkCard, frontCard, sessionCard, voiceCard, interfaceCard, startupCard, hotkeyCard,
        h('div', null,
          h('p', { className: 'sa-footer' }, '点圆团，开合悬浮会话框；思考、工具、回答和后台任务都在里面。'),
          h('p', { className: 'sa-footer' }, 'AI 在桌面上动手时，会通过任务阶段光环告诉你进度；你动键鼠时它会先让路，也随时可以发新消息打断它。'),
          h('p', { className: 'sa-footer sa-version' }, 'screen-act ' + SCREEN_ACT_VERSION + ' · 设置立即保存并生效'),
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
          // 设置主界面里的一页「小伙伴设置」（不是插件详情页里的配置卡）。
          ctx.effect(() => forms.whileServed([NS], () =>
            ctx.slots.inject('settings.section', () =>
              ctx.slots.register({
                name: 'settings.section', id: 'screen-act-default-look', order: 55, label: '小伙伴设置',
              }, SettingsCard),
            ),
          ), 'screen-act: 小伙伴设置 settings section')
        })
      },
    }
  },
})
