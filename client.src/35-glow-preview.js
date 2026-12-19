    // P10: settings-page preview of the P8 status glow.  The static frame is
    // ported from the official @deepseek-ai/dsh-cua-animations BorderColor.h
    // (MIT, Copyright (c) 2026 DeepSeek) — the same shadow/glow/light/sheen/rim
    // formulas used by lib/overlay/LookGlowForm.cs.  It renders at a reduced
    // sample density and upscales, so opening the settings page stays cheap.
    function saGClip(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
    function saGShadow(depth, blur) {
      const x = Math.max(0, depth) * 1.41421356 / blur
      const t = 1 / (1 + 0.3275911 * x)
      const p = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
      return 0.5 * p * Math.exp(-x * x)
    }
    function saGGlow(ex, ey, depth, radius, blur) {
      const farther = Math.max(ex, ey)
      if (farther >= 3 * blur) return saGShadow(depth, blur)
      const fit = saGClip(2 - radius / (1.5 * blur))
      const u = 0.25 * blur * blur + 0.0145 * radius * radius
      const v = 0.25 * blur * blur + 0.0558 * radius * radius
      const p = ex + ey - 0.4467 * radius, q = ex - ey
      const cutout = 0.03416 * radius * radius * (1 / Math.sqrt(u * v)) * Math.exp(-0.25 * (p * p / u + q * q / v))
      const nearer = depth + fit * (Math.min(ex, ey) - depth)
      return 1 - (1 - saGShadow(nearer, blur)) * (1 - saGShadow(farther, blur)) + fit * cutout
    }
    function saGOver(f, b) {
      const k = 1 - f[3]
      return [f[0] + k * b[0], f[1] + k * b[1], f[2] + k * b[2], f[3] + k * b[3]]
    }
    function saGScale(c, s) { return [c[0] * s, c[1] * s, c[2] * s, c[3] * s] }
    function saGMix(a, b, u) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u] }
    function saGLight(distance, strength, peak, middle, base) {
      if (distance >= 1) return [0, 0, 0, 0]
      if (distance < 0.35) return saGScale(saGMix(saGScale(peak, 0.6), saGScale(middle, 0.27), distance / 0.35), strength)
      if (distance < 0.72) return saGScale(saGMix(saGScale(middle, 0.27), saGScale(base, 0.072), (distance - 0.35) / 0.37), strength)
      return saGScale(base, strength * 0.072 * (1 - distance) / 0.28)
    }
    function saGProgress(seconds) {
      if (seconds >= 1.3) return 0.5
      let low = 0, high = 1
      for (let i = 0; i < 20; i++) {
        const t = 0.5 * (low + high)
        if (t * (0.84 + t * (1.42 * t - 1.26)) < seconds / 1.3) low = t; else high = t
      }
      const eased = 0.5 * (low + high)
      return 0.5 * eased * eased * (3 - 2 * eased)
    }
    function saGBorderPixel(x, y, w, h, radius, scale, base, mid, accent, th) {
      const dx = radius - Math.min(x, w - x), dy = radius - Math.min(y, h - y)
      const depth = radius - Math.sqrt(Math.max(dx, 0) * Math.max(dx, 0) + Math.max(dy, 0) * Math.max(dy, 0)) - Math.min(Math.max(dx, dy), 0)
      const coverage = saGClip(0.5 + depth * scale)
      if (coverage === 0) return [0, 0, 0, 0]
      const ex = radius - dx, ey = radius - dy
      const bl12 = 12 * th, bl144 = 14.4 * th, bl24 = 24 * th
      const bloom = saGOver(saGScale(mid, 0.6 * saGGlow(ex, ey, depth, radius, bl12)),
        saGOver(saGScale(mid, 0.27 * saGGlow(ex, ey, depth, radius, bl144)), saGScale(base, 0.6 * saGGlow(ex, ey, depth, radius, bl24))))
      const dg = Math.sqrt(w * w + h * h)
      const m1 = 1 / (0.36 * dg), m2 = 1 / (0.38 * dg), m3 = 1 / (0.30 * dg)
      let sheen = saGLight(Math.sqrt((x - 0.14 * w) * (x - 0.14 * w) + (y - 0.06 * h) * (y - 0.06 * h)) * m1, 0.72, accent, mid, base)
      sheen = saGOver(saGLight(Math.sqrt((x - 0.86 * w) * (x - 0.86 * w) + (y - 0.94 * h) * (y - 0.94 * h)) * m2, 0.64, accent, mid, base), sheen)
      sheen = saGOver(saGLight(Math.sqrt((x - 0.90 * w) * (x - 0.90 * w) + (y - 0.18 * h) * (y - 0.18 * h)) * m3, 0.42, mid, mid, base), sheen)
      sheen = saGOver(saGLight(Math.sqrt((x - 0.12 * w) * (x - 0.12 * w) + (y - 0.84 * h) * (y - 0.84 * h)) * m3, 0.36, mid, mid, base), sheen)
      const mask = Math.max(saGClip(0.5 + (2.5 * th - depth) * scale),
        1 - (1 - saGGlow(ex, ey, depth, radius, 34.8 * th)) * (1 - 0.9 * saGGlow(ex, ey, depth, radius, 15.66 * th)))
      const u = (x * w + y * h) / (w * w + h * h)
      let rim
      if (u < 0.28) rim = saGMix(saGScale(accent, 0.72), saGScale(mid, 0.54), u / 0.28)
      else if (u < 0.5) rim = saGMix(saGScale(mid, 0.54), saGScale(base, 0.432), (u - 0.28) / 0.22)
      else if (u < 0.74) rim = saGMix(saGScale(base, 0.432), saGScale(mid, 0.552), (u - 0.5) / 0.24)
      else rim = saGMix(saGScale(mid, 0.552), saGScale(accent, 0.69), (u - 0.74) / 0.26)
      const stroke = saGScale(rim, saGClip(0.5 + (3 * th - depth) * scale))
      const glow = saGOver(saGScale(sheen, mask), bloom)
      return saGScale(saGOver(stroke, glow), coverage)
    }
    function saGHexRgb(hex) {
      const n = parseInt(String(hex || '#34D399').replace('#', ''), 16)
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
    }
    function saGBuildGlowFrame(cw, ch, ds, w, h, hex, th, gain, hintBoost) {
      const rgb = saGHexRgb(hex), mid = [rgb[0], rgb[1], rgb[2], 1]
      const base = [rgb[0] * 0.72, rgb[1] * 0.72, rgb[2] * 0.72, 1]
      const accent = [rgb[0] + (1 - rgb[0]) * 0.26, rgb[1] + (1 - rgb[1]) * 0.26, rgb[2] + (1 - rgb[2]) * 0.26, 1]
      const canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch
      const ctx = canvas.getContext('2d'); const image = ctx.createImageData(cw, ch); const d = image.data
      const radius = 18, scale = 1 / ds
      const maxDepth = 56 * th + 2
      for (let py = 0; py < ch; py++) {
        const y = (py + 0.5) * ds
        const dy = Math.min(y, h - y)
        for (let px = 0; px < cw; px++) {
          const x = (px + 0.5) * ds
          // P13：实测 alpha 只在离边 ≤48×th 的范围内非零（th1.5 时 ≤73px）；其余像素跳过。
          if (Math.min(x, w - x, dy) > maxDepth) continue
          const c = saGBorderPixel(x, y, w, h, radius, scale, base, mid, accent, th)
          let a = c[3]; if (a <= 0) continue
          const g = gain * (hintBoost || 1)
          a = Math.min(1, a * g)
          if (a <= 0) continue
          const i = (py * cw + px) * 4
          d[i] = Math.round(255 * Math.min(1, c[0] / c[3]))
          d[i + 1] = Math.round(255 * Math.min(1, c[1] / c[3]))
          d[i + 2] = Math.round(255 * Math.min(1, c[2] / c[3]))
          d[i + 3] = Math.round(255 * a)
        }
      }
      ctx.putImageData(image, 0, 0)
      return canvas
    }
    function GlowPreviewCanvas(props) {
      const ref = React.useRef(null)
      React.useEffect(() => {
        const cv = ref.current
        if (!cv || !cv.parentElement) return
        const host = cv.parentElement
        const colors = (props.colors && props.colors.length ? props.colors : ['#34D399', '#FF8FB5', '#C28AFF', '#FF4D5E']).slice(0, 4)
        const th = { slim: 0.375, mid: 0.6875, thick: 1, ultra: 1.5 }[props.width] || 1
        const gain = { soft: 0.72, standard: 1, bright: 1.25 }[props.strength] || 1
        const lapMs = { slow: 6500, calm: 4500, brisk: 3000 }[props.speed] || 4500
        const reduced = props.reduceMotion === true
        const PHASE_MS = 4500
        let alive = true, raf = 0, started = performance.now()
        let phase = -1, frames = [], dims = { w: 0, h: 0, ds: 0, cw: 0, ch: 0 }
        const clearFrames = () => { phase = -1; frames = [] }
        const rebuild = () => {
          const r = host.getBoundingClientRect()
          if (r.width < 10 || r.height < 10) return
          const ds = Math.max(2, Math.min(4, Math.sqrt(r.width * r.height / 80000)))
          if (Math.abs(dims.w - r.width) < 0.5 && Math.abs(dims.h - r.height) < 0.5 && dims.ds === ds) return
          dims = { w: r.width, h: r.height, ds, cw: Math.max(1, Math.ceil(r.width / ds)), ch: Math.max(1, Math.ceil(r.height / ds)) }
          cv.width = dims.cw; cv.height = dims.ch
          clearFrames()
        }
        const show = (idx) => {
          if (idx === phase && frames[idx]) return
          rebuild()
          if (dims.cw < 1) return
          let frame = frames[idx]
          if (!frame) frame = frames[idx] = saGBuildGlowFrame(dims.cw, dims.ch, dims.ds, dims.w, dims.h, colors[idx % colors.length], th, gain, idx === 2 ? 1.1 : 1)
          const ctx = cv.getContext('2d')
          if (ctx) ctx.drawImage(frame, 0, 0)
          phase = idx
        }
        const tick = (now) => {
          if (!alive) return
          rebuild()
          if (dims.cw < 1) { raf = requestAnimationFrame(tick); return }
          const elapsed = Math.max(0, now - started)
          if (reduced) {
            show(0)
            cv.style.opacity = '1'
          } else {
            const idx = Math.floor(elapsed / PHASE_MS) % colors.length
            const within = elapsed % PHASE_MS
            const sec = within / (Math.max(1000, lapMs) / 4500)
            cv.style.opacity = String(Math.min(1, 2 * saGProgress(sec)))
            show(idx)
          }
          raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => clearFrames()) : null
        if (ro) ro.observe(host)
        const onResize = () => clearFrames()
        window.addEventListener('resize', onResize)
        return () => { alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect(); window.removeEventListener('resize', onResize) }
      }, [props.themeKey, props.width, props.speed, props.strength, props.reduceMotion, (props.colors || []).join('|')])
      return h('canvas', { ref, className: 'sa-glow-canvas', 'aria-hidden': 'true' })
    }
