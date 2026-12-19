using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Runtime.InteropServices;


// 看屏光 · 独立的 per-pixel alpha 分层窗（v0.20.1）
// 主 overlay 用颜色键透明，半透明只能抖成像素点；这里单独用 UpdateLayeredWindow
// 画真正的平滑柔光：1px 级细芯线 + 12px 淡淡衰减 + 两道绕屏流光，不再遮挡内容。
class LookGlowForm : Form
{
    const int WS_EX_LAYERED = 0x00080000;
    const int WS_EX_TRANSPARENT = 0x20;
    const int WS_EX_NOACTIVATE = 0x08000000;
    const int WS_EX_TOOLWINDOW = 0x80;

    // v0.48 看屏光 3.0：更厚更亮——三层辉光（紧核+柔晕+薄雾）、白热彗头、星尘、呼吸。
    int glowDepth = 64;                // v0.49 可调：细/中/厚/超厚 → 24/44/64/96px
    double lapMs = 4500.0;             // v0.49 可调：slow/calm/brisk → 6500/4500/3000ms
    double glowGain = 1.0;             // v0.49 可调：soft/standard/bright → .72/1/1.25
    const double TAIL = 0.10;          // 尾迹长度（占整圈比例）
    const double BASE_LEVEL = 0.20;    // 没有流光经过处的底线亮度（略降，让彗头更跳）
    const double FADE_IN_MS = 140.0;
    const double FADE_OUT_MS = 240.0;
    const double CORE_SIGMA = 2.2;     // 贴边亮线
    const double CORE_GAIN = 0.95;
    const double HALO_LEN = 11.0;       // 中层柔光
    const double HALO_GAIN = 0.40;
    const double VEIL_LEN = 28.0;      // 内层极淡薄雾
    const double VEIL_GAIN = 0.15;
    const double BREATH_AMP = 0.10;
    // v0.33.1 看屏光分色：绿 = 本地 OCR，金 = 原生视觉（蓝 = 官方 CUA 操作窗框，不归我们）。
    const int OCR_R = 52, OCR_G = 211, OCR_B = 153;
    const int NATIVE_R = 255, NATIVE_G = 143, NATIVE_B = 181; // 原生看图=樱花粉 #FF8FB5
    // v0.43.2 提示模式：独立的紫罗兰边光，告诉用户“猫爪正在指路”。
    const int HINT_R = 194, HINT_G = 138, HINT_B = 255;
    // v0.55: 用户抢鼠标/抢操作 → 警示红看屏光
    const int TAKEOVER_R = 255, TAKEOVER_G = 77, TAKEOVER_B = 94;
    const int WAITING_R = 168, WAITING_G = 139, WAITING_B = 255;
    string glowTheme = "classic";
    string lastGlowMode = "ocr";
    int targetR = OCR_R, targetG = OCR_G, targetB = OCR_B;
    double curR = OCR_R, curG = OCR_G, curB = OCR_B;
    int packR = OCR_R, packG = OCR_G, packB = OCR_B;

    [StructLayout(LayoutKind.Sequential)]
    struct LayeredPoint { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    struct LayeredSize { public int Cx, Cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    struct BlendFunction { public byte BlendOp, BlendFlags, SourceConstantAlpha, AlphaFormat; }
    [StructLayout(LayoutKind.Sequential)]
    struct BitmapInfoHeader
    {
        public uint BiSize; public int BiWidth; public int BiHeight;
        public ushort BiPlanes; public ushort BiBitCount; public uint BiCompression;
        public uint BiSizeImage; public int BiXPelsPerMeter; public int BiYPelsPerMeter;
        public uint BiClrUsed; public uint BiClrImportant;
    }

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr hdcDst, ref LayeredPoint pptDst, ref LayeredSize psize, IntPtr hdcSrc, ref LayeredPoint pptSrc, uint crKey, ref BlendFunction pblend, uint dwFlags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hWnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("gdi32.dll", SetLastError = true)] static extern IntPtr CreateDIBSection(IntPtr hdc, ref BitmapInfoHeader bmi, uint usage, out IntPtr bits, IntPtr section, uint offset);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr hdc);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr hdc);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);

    readonly int gw, gh;
    readonly int[] gpix;
    readonly System.Windows.Forms.Timer gtimer;
    IntPtr dibMemDc, dibBitmap, dibBits;

    DateTime showStart = DateTime.UtcNow, hideAt = DateTime.MinValue, fadeStart = DateTime.MinValue;
    DateTime lastTickAt = DateTime.MinValue;
    bool reduceMotion = false;
    bool coexistNative = false;
    int[] p7Cache = null;
    string p7CacheKey = "";
    string p7DrawnKey = "";
    int p7DrawnOp = -1;
    double fadeFrom = 0, currentVis = 0;
    bool fading = false;
    bool showInCapture = false;

    public void SetCaptureVisible(bool show)
    {
        showInCapture = show;
        if (!IsHandleCreated) return;
        try { Native.SetWindowDisplayAffinity(Handle, show ? 0u : 0x11u); } catch { }
    }

    public LookGlowForm(Rectangle bounds)
    {
        gw = bounds.Width; gh = bounds.Height;
        Bounds = bounds;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.Black;
        gpix = new int[gw * gh];
        gtimer = new System.Windows.Forms.Timer { Interval = 30 };
        gtimer.Tick += (s, e) => TickGlow();
        prewarmTimer = new System.Windows.Forms.Timer { Interval = 500 };
        prewarmTimer.Tick += (s, e) =>
        {
            try { prewarmTimer.Stop(); } catch { }
            try { DoPrewarm(); } catch { }
        };
        // 32bpp top-down DIB：直接写预乘后的 BGRA 像素，再把这个 DIB 的 DC 交给 UpdateLayeredWindow。
        // 不走 Window/Graphics 的默认绘制，所以透明通道不会被 GDI+ 的绘制路径吃掉。
        IntPtr screenDc = GetDC(IntPtr.Zero);
        try
        {
            dibMemDc = CreateCompatibleDC(screenDc);
            var bi = new BitmapInfoHeader
            {
                BiSize = (uint)Marshal.SizeOf(typeof(BitmapInfoHeader)), BiWidth = gw, BiHeight = -gh,
                BiPlanes = 1, BiBitCount = 32, BiCompression = 0
            };
            dibBitmap = CreateDIBSection(screenDc, ref bi, 0, out dibBits, IntPtr.Zero, 0);
            if (dibBitmap != IntPtr.Zero) SelectObject(dibMemDc, dibBitmap);
        }
        finally { if (screenDc != IntPtr.Zero) ReleaseDC(IntPtr.Zero, screenDc); }
    }

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try { Native.SetWindowDisplayAffinity(Handle, showInCapture ? 0u : 0x11u); } catch { }
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW;
            return cp;
        }
    }

    // 内容完全由 UpdateLayeredWindow 提供；别让 WinForms 再按普通窗口画黑色背景。
    protected override void OnPaintBackground(PaintEventArgs e) { }
    protected override void OnPaint(PaintEventArgs e) { }

    public void ReassertTopMost()
    {
        if (!Visible || !IsHandleCreated) return;
        try
        {
            // SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER
            SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200);
        }
        catch { }
    }

    void SetGlowMode(string mode)
    {
        if (string.Equals(mode, "waiting", StringComparison.OrdinalIgnoreCase))
        {
            lastGlowMode = "waiting"; targetR = WAITING_R; targetG = WAITING_G; targetB = WAITING_B;
            return;
        }
        if (string.Equals(mode, "takeover", StringComparison.OrdinalIgnoreCase))
        {
            lastGlowMode = "takeover";
            targetR = TAKEOVER_R; targetG = TAKEOVER_G; targetB = TAKEOVER_B;
            return;
        }
        if (string.Equals(mode, "hint", StringComparison.OrdinalIgnoreCase))
        {
            lastGlowMode = "hint";
            switch (glowTheme)
            {
                case "sakura": targetR = 230; targetG = 241; targetB = 255; break;
                case "ocean": targetR = 195; targetG = 203; targetB = 217; break;
                case "aurora": targetR = 77; targetG = 201; targetB = 255; break;
                default: targetR = HINT_R; targetG = HINT_G; targetB = HINT_B; break;
            }
            return;
        }
        bool native = string.Equals(mode, "native", StringComparison.OrdinalIgnoreCase);
        lastGlowMode = native ? "native" : "ocr";
        int r, g, b;
        switch (glowTheme)
        {
            case "sakura":
                if (native) { r = 46; g = 211; b = 198; } else { r = 255; g = 143; b = 90; }
                break;
            case "ocean":
                if (native) { r = 197; g = 139; b = 92; } else { r = 51; g = 102; b = 255; }
                break;
            case "aurora":
                if (native) { r = 244; g = 211; b = 94; } else { r = 161; g = 124; b = 255; }
                break;
            default:
                if (native) { r = NATIVE_R; g = NATIVE_G; b = NATIVE_B; } else { r = OCR_R; g = OCR_G; b = OCR_B; }
                break;
        }
        targetR = r; targetG = g; targetB = b;
    }

    // v0.49 设置页可调的光效外观：厚度、速度、强度
    public void SetAppearance(string width, string speed, string strength)
    {
        switch (width)
        {
            case "slim": glowDepth = 24; break;
            case "mid": glowDepth = 44; break;
            case "ultra": glowDepth = 96; break;
            default: glowDepth = 64; break;
        }
        int cap = Math.Max(8, Math.Min(gw, gh) / 2 - 2);
        if (glowDepth > cap) glowDepth = cap;
        switch (speed)
        {
            case "slow": lapMs = 6500.0; break;
            case "brisk": lapMs = 3000.0; break;
            default: lapMs = 4500.0; break;
        }
        switch (strength)
        {
            case "soft": glowGain = 0.72; break;
            case "bright": glowGain = 1.25; break;
            default: glowGain = 1.0; break;
        }
    }

    public void SetReduceMotion(bool v) { reduceMotion = v; }

    // P13：配置变化后稍等片刻（不阻塞 CONFIG 的 UI 处理），
    // 再按当前主题/厚度/强度算好官方定格帧并放进缓存，首亮时直接命中 p7Cache。
    System.Windows.Forms.Timer prewarmTimer = null;
    public void PrewarmIfIdle()
    {
        if (Visible || prewarmTimer == null) return;
        try { prewarmTimer.Stop(); prewarmTimer.Start(); } catch { }
    }
    void DoPrewarm()
    {
        if (Visible || IsDisposed || Disposing) return;
        curR = targetR; curG = targetG; curB = targetB;
        packR = (int)Math.Round(curR); packG = (int)Math.Round(curG); packB = (int)Math.Round(curB);
        try { RenderGlowOfficial(DateTime.UtcNow, 0.0); } catch { }
    }

    // 原生 DSH CUA 钻蓝边框正在亮时，状态光效内缩为内圈，把屏幕最外沿留给原生外圈。
    public void SetCuaCoexistence(bool on)
    {
        if (coexistNative == on) return;
        coexistNative = on;
        try { if (Visible && !IsDisposed && !fading) RenderGlowOfficial(DateTime.UtcNow, currentVis); }
        catch { }
    }

    public void SetTheme(string theme)
    {
        glowTheme = string.IsNullOrEmpty(theme) ? "classic" : theme;
        SetGlowMode(lastGlowMode);
    }

    // v0.33.1：两种看屏方式——OCR=薄荷绿；NATIVE=樱花粉。
    // 已经在亮（不是淡出中）时只平滑换色并续时，不重置亮度和相位，所以切换不会闪。
    public void ShowLook(string mode, int ttlMs)
    {
        var now = DateTime.UtcNow;
        SetGlowMode(mode);
        hideAt = now.AddMilliseconds(Math.Max(200, ttlMs));
        if (!Visible || fading)
        {
            showStart = now;
            curR = targetR; curG = targetG; curB = targetB;
            packR = targetR; packG = targetG; packB = targetB;
            fading = false;
            fadeStart = DateTime.MinValue;
            currentVis = 0;
            if (!Visible)
            {
                // 分层窗在第一次 UpdateLayeredWindow 前不会显示；先铺全透明面再 Show，避免黑屏闪一下。
                RenderGlowOfficial(now, 0.0);
                Visible = true;
            }
            RenderGlowOfficial(now, 0.0);
        }
        if (!gtimer.Enabled) gtimer.Start();
        ReassertTopMost();
    }

    public void StartOcr(int ttlMs)
    {
        ShowLook("ocr", ttlMs);
    }

    public void StopOcr()
    {
        if (!Visible || fading) return;
        fading = true;
        fadeStart = DateTime.UtcNow;
        fadeFrom = currentVis;
    }

    public void StopHint()
    {
        if (lastGlowMode == "hint") StopOcr();
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        // Close()  Dispose() 前先停 30ms 定时器：否则旧 timer 可能在窗体释放后继续 Tick。
        try { gtimer.Stop(); } catch { }
        try { prewarmTimer.Stop(); } catch { }
        try { Visible = false; } catch { }
        base.OnFormClosed(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { try { gtimer.Stop(); } catch { } try { prewarmTimer.Stop(); } catch { } }
        base.Dispose(disposing);
    }

    void TickGlow()
    {
        if (IsDisposed || Disposing) { try { gtimer.Stop(); } catch { } return; }
        try
        {
            var now = DateTime.UtcNow;
            // P8：直接切到目标色，避免颜色渐变期间缓存 key 每帧失效、重新跑全屏官方公式。
            // 颜色切换本来就发生在模式切换的瞬间；静态画面则一秒以下就对准新色。
            curR = targetR; curG = targetG; curB = targetB;
            lastTickAt = now;
            packR = (int)Math.Round(curR); packG = (int)Math.Round(curG); packB = (int)Math.Round(curB);
            if (!Visible) { gtimer.Stop(); return; }
            if (fading)
            {
                double p = (now - fadeStart).TotalMilliseconds / FADE_OUT_MS;
                double v = fadeFrom * (1.0 - p);
                if (v <= 0.01) { currentVis = 0; gtimer.Stop(); Visible = false; return; }
                currentVis = Math.Max(0, v);
                RenderGlowOfficial(now, currentVis);
                return;
            }
            if (now >= hideAt)
            {
                if (reduceMotion) { currentVis = 0; Visible = false; gtimer.Stop(); return; }
                fading = true; fadeStart = now; fadeFrom = currentVis;
                return;
            }
            double inP = reduceMotion ? 1.0 : (now - showStart).TotalMilliseconds / FADE_IN_MS;
            currentVis = Math.Max(0, Math.Min(1, inP));
            RenderGlowOfficial(now, currentVis);
        }
        catch (Exception ex)
        {
            // 不让 30ms timer 的异常变成 WinForms 未处理异常弹窗/崩溃；隐藏光效并把原因留在临时日志里。
            try { gtimer.Stop(); } catch { }
            try { Visible = false; } catch { }
            try
            {
                File.AppendAllText(Path.Combine(Path.GetTempPath(), "screen-act-glow-error.log"),
                    DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " TickGlow: " + ex.ToString() + "\r\n");
            }
            catch { }
        }
    }

    static double Lobe(double t, double phase)
    {
        double d = phase - t;
        d -= Math.Floor(d);
        return Math.Exp(-d / TAIL);
    }

    int PackGlow(int a)
    {
        if (a <= 0) return 0;
        if (a > 255) a = 255;
        int r = (packR * a) / 255;
        int g = (packG * a) / 255;
        int b = (packB * a) / 255;
        return (a << 24) | (r << 16) | (g << 8) | b;
    }

    int PackGlowShade(int a, double shade)
    {
        if (a <= 0) return 0;
        if (a > 255) a = 255;
        if (shade < 0) shade = 0; else if (shade > 1.25) shade = 1.25;
        int r = (int)(packR * shade * a / 255.0), g = (int)(packG * shade * a / 255.0), b = (int)(packB * shade * a / 255.0);
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
        return (a << 24) | (r << 16) | (g << 8) | b;
    }

    int PackGlowHot(int a, double hot)
    {
        if (a <= 0) return 0;
        if (a > 255) a = 255;
        if (hot < 0) hot = 0; else if (hot > 1) hot = 1;
        int r = (int)((packR + (255 - packR) * hot) * a / 255.0);
        int g = (int)((packG + (255 - packG) * hot) * a / 255.0);
        int b = (int)((packB + (255 - packB) * hot) * a / 255.0);
        return (a << 24) | (r << 16) | (g << 8) | b;
    }

    // v0.48 星尘：在流光尾巴上点一颗 5x5 的高斯光点（叠加在已有辉光上）
    void AddSparkle(int cx, int cy, double inten)
    {
        for (int dy = -2; dy <= 2; dy++)
        {
            int y = cy + dy;
            if (y < 0 || y >= gh) continue;
            for (int dx = -2; dx <= 2; dx++)
            {
                int x = cx + dx;
                if (x < 0 || x >= gw) continue;
                double w = Math.Exp(-(dx * dx + dy * dy) / 1.6);
                int add = (int)(255.0 * inten * w + 0.5);
                if (add <= 0) continue;
                int idx = y * gw + x;
                int old = (gpix[idx] >> 24) & 255;
                int na = Math.Min(255, old + add);
                gpix[idx] = PackGlowHot(na, 0.72);
            }
        }
    }

    // B6/B5：像官方 CUA 操作时的窗框——细实线 + 极窄柔晕、圆角、无流动光和星尘。
    void RenderGlowLegacy(DateTime now, double vis)
    {
        Array.Clear(gpix, 0, gpix.Length);
        double nowSec = now.TimeOfDay.TotalSeconds;
        double breathe = 1.0;
        if (!reduceMotion)
        {
            if (lastGlowMode == "waiting")
            {
                double hb = nowSec % 1.5;
                breathe = 1.0 + 0.14 * Math.Exp(-Math.Pow((hb - 0.12) / 0.08, 2.0)) + 0.08 * Math.Exp(-Math.Pow((hb - 0.36) / 0.10, 2.0));
            }
            else if (lastGlowMode == "hint")
                breathe = 1.0 + 0.075 * Math.Sin(nowSec * 2.0 * Math.PI / Math.Max(1.4, 2.1 * lapMs / 4500.0));
            else if (lastGlowMode == "takeover")
                breathe = 1.0;
            else
                breathe = 1.0 + 0.07 * Math.Sin(nowSec * 2.0 * Math.PI / Math.Max(2.6, lapMs / 1000.0 * 1.2));
        }
        double modeGain = lastGlowMode == "hint" ? 1.10 : 1.0;
        double gain = vis * glowGain * modeGain * breathe;
        // 清晰亮芯随厚度从 2px 到 4px；bloom 用三层指数衰减覆盖所选厚度。
        int coreW = Math.Max(1, Math.Min(4, (int)Math.Round(1.2 + glowDepth / 36.0)));
        // 原生 CUA 边框在外沿时，状态光效内缩成内圈。内缩量随厚度变化 14–28px。
        double inset = coexistNative ? Math.Max(14.0, Math.Min(28.0, glowDepth * 0.28)) : 0.0;
        double reach = Math.Max(8.0, glowDepth - inset);
        double[] haloAlpha = null;
        if (reach > coreW)
        {
            haloAlpha = new double[257];
            double n = Math.Max(1.0, reach - coreW);
            for (int i = 0; i <= 256; i++)
            {
                double u = i / 256.0;
                double e = u * n;
                double a = 0.52 * Math.Exp(-e / (n * 0.12))
                         + 0.22 * Math.Exp(-e / (n * 0.34))
                         + 0.12 * Math.Exp(-e / (n * 0.72));
                a = Math.Min(1.0, a + 0.14 * (1.0 - u) * (1.0 - u));
                haloAlpha[i] = a * (1.0 - u * u);
            }
        }
        double flowPhase = (nowSec * 1000.0 / Math.Max(1000.0, lapMs)) % 1.0;
        double R = 16.0;
        for (int y = 0; y < gh; y++)
        {
            for (int x = 0; x < gw; x++)
            {
                double d = Math.Min(Math.Min(x, gw - 1 - x), Math.Min(y, gh - 1 - y));
                double dx = x < R ? R - x : (x > gw - 1 - R ? x - (gw - 1 - R) : 0.0);
                double dy = y < R ? R - y : (y > gh - 1 - R ? y - (gh - 1 - R) : 0.0);
                if (dx > 0.0 && dy > 0.0) d = Math.Min(d, R - Math.Sqrt(dx * dx + dy * dy));
                if (d < 0.0) continue;
                double depth = d - inset;
                if (depth < 0.0 || depth > reach) continue;
                double reveal = 1.0;
                // 官方 CUA：入场先从左右边中点向上下中心画开，而不是整圈同时出现。
                if (!reduceMotion)
                {
                    double ageS = Math.Max(0.0, (now - showStart).TotalMilliseconds / 1000.0);
                    if (ageS < 1.3)
                    {
                        double tp = ageS / 1.3;
                        double prog = 0.5 * tp * tp * (3.0 - 2.0 * tp);
                        double ax = Math.Abs(x - (gw - 1) * 0.5), ay = Math.Abs(y - (gh - 1) * 0.5);
                        double nx = ax / (gw * 0.5), ny = ay / (gh * 0.5);
                        double arc = nx > ny ? 0.5 * ny : 0.5 * (1.0 - nx);
                        if (arc > prog + 0.004) continue;
                        reveal = Math.Max(0.0, Math.Min(1.0, (prog + 0.004 - arc) / 0.008));
                    }
                }
                double sx = (double)x / gw, sy = (double)y / gh;
                double diag = ((double)x * (gw - 1) + (double)y * (gh - 1)) / Math.Max(1.0, (double)(gw - 1) * (gw - 1) + (double)(gh - 1) * (gh - 1));
                double flow = 0.0;
                if (!reduceMotion)
                {
                    double ang = Math.Atan2(y - (gh - 1) * 0.5, x - (gw - 1) * 0.5) / (2.0 * Math.PI) + 0.5;
                    double phase2 = flowPhase + 0.5;
                    if (phase2 >= 1.0) phase2 -= 1.0;
                    flow = Math.Max(Lobe(ang, flowPhase), Lobe(ang, phase2));
                }
                if (depth <= coreW)
                {
                    // 官方 rim：对角线渐变 + 四处柔亮 sheen（不硬反光）。
                    double shade = 0.66 + 0.30 * Math.Pow(Math.Abs(2.0 * diag - 1.0), 1.5);
                    double s1 = Math.Exp(-((sx - 0.14) * (sx - 0.14) / (2.0 * 0.09 * 0.09) + (sy - 0.06) * (sy - 0.06) / (2.0 * 0.06 * 0.06)));
                    double s2 = Math.Exp(-((sx - 0.86) * (sx - 0.86) / (2.0 * 0.09 * 0.09) + (sy - 0.94) * (sy - 0.94) / (2.0 * 0.06 * 0.06)));
                    double s3 = Math.Exp(-((sx - 0.90) * (sx - 0.90) / (2.0 * 0.10 * 0.10) + (sy - 0.18) * (sy - 0.18) / (2.0 * 0.07 * 0.07)));
                    double s4 = Math.Exp(-((sx - 0.12) * (sx - 0.12) / (2.0 * 0.10 * 0.10) + (sy - 0.84) * (sy - 0.84) / (2.0 * 0.07 * 0.07)));
                    shade = Math.Min(1.25, shade + 0.26 * s1 + 0.20 * s2 + 0.12 * s3 + 0.10 * s4 + 0.16 * flow);
                    int alpha = (int)(255.0 * gain * reveal + 0.5);
                    if (alpha > 0) gpix[y * gw + x] = PackGlowShade(alpha, shade);
                }
                else
                {
                    int idx = (int)((depth - coreW) / Math.Max(1.0, reach - coreW) * 256.0);
                    if (idx < 0) idx = 0; if (idx > 256) idx = 256;
                    double a = haloAlpha == null ? 0.0 : haloAlpha[idx];
                    int alpha = (int)(255.0 * gain * a * reveal + 0.5);
                    if (alpha <= 0) continue;
                    double shade = Math.Min(1.25, 0.88 + 0.24 * Math.Pow(Math.Abs(2.0 * diag - 1.0), 1.5) + 0.20 * flow);
                    gpix[y * gw + x] = PackGlowShade(alpha, shade);
                }
            }
        }
        Marshal.Copy(gpix, 0, dibBits, gpix.Length);
        IntPtr screenDc = GetDC(IntPtr.Zero);
        try
        {
            var dst = new LayeredPoint { X = Bounds.X, Y = Bounds.Y };
            var src = new LayeredPoint { X = 0, Y = 0 };
            var size = new LayeredSize { Cx = gw, Cy = gh };
            var blend = new BlendFunction { BlendOp = 0, BlendFlags = 0, SourceConstantAlpha = 255, AlphaFormat = 1 };
            UpdateLayeredWindow(Handle, screenDc, ref dst, ref size, dibMemDc, ref src, 0, ref blend, 2);
        }
        finally
        {
            if (screenDc != IntPtr.Zero) ReleaseDC(IntPtr.Zero, screenDc);
        }
    }

    // -------------------------------------------------------------------------
    // P7 official-grade port. Adapted from @deepseek-ai/dsh-cua-animations
    // (MIT License, Copyright (c) 2026 DeepSeek), native/window-border/BorderColor.h.
    // The exact settled/entrance geometry, Gaussian shadow/glow, light falloff,
    // sheen, rim, bloom and surge are kept; colors are derived from the active
    // screen-act state color so OCR / native / hint / takeover keep their hues.
    // -------------------------------------------------------------------------
    struct GlowColor { public double R, G, B, A; }
    static GlowColor GZero() { return new GlowColor(); }
    static GlowColor GRgb(double r, double g, double b, double a) { GlowColor c = new GlowColor(); c.R = r; c.G = g; c.B = b; c.A = a; return c; }
    static GlowColor GScale(GlowColor c, double s) { return GRgb(c.R * s, c.G * s, c.B * s, c.A * s); }
    static GlowColor GOver(GlowColor f, GlowColor b) { return GRgb(f.R + (1 - f.A) * b.R, f.G + (1 - f.A) * b.G, f.B + (1 - f.A) * b.B, f.A + (1 - f.A) * b.A); }
    static GlowColor GMix(GlowColor a, GlowColor b, double u) { return GRgb(a.R + (b.R - a.R) * u, a.G + (b.G - a.G) * u, a.B + (b.B - a.B) * u, a.A + (b.A - a.A) * u); }
    static double GClip(double v) { return Math.Min(1.0, Math.Max(0.0, v)); }
    static double GSmooth(double e0, double e1, double x) { double t = GClip((x - e0) / (e1 - e0)); return t * t * (3.0 - 2.0 * t); }
    static double GShadow(double depth, double blur)
    {
        double x = Math.Max(0.0, depth) * 1.41421356 / blur;
        double t = 1.0 / (1.0 + 0.3275911 * x);
        double p = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
        return 0.5 * p * Math.Exp(-x * x);
    }
    static double GGlow(double ex, double ey, double depth, double radius, double blur)
    {
        double farther = Math.Max(ex, ey);
        if (farther >= 3.0 * blur) return GShadow(depth, blur);
        double fit = GClip(2.0 - radius / (1.5 * blur));
        double u = 0.25 * blur * blur + 0.0145 * radius * radius;
        double v = 0.25 * blur * blur + 0.0558 * radius * radius;
        double p = ex + ey - 0.4467 * radius, q = ex - ey;
        double cutout = 0.03416 * radius * radius * (1.0 / Math.Sqrt(u * v)) * Math.Exp(-0.25 * (p * p / u + q * q / v));
        double nearer = depth + fit * (Math.Min(ex, ey) - depth);
        return 1.0 - (1.0 - GShadow(nearer, blur)) * (1.0 - GShadow(farther, blur)) + fit * cutout;
    }
    static GlowColor GLight(double distance, double strength, GlowColor peak, GlowColor middle, GlowColor basec)
    {
        if (distance >= 1.0) return GZero();
        if (distance < 0.35) return GScale(GMix(GScale(peak, 0.6), GScale(middle, 0.27), distance / 0.35), strength);
        if (distance < 0.72) return GScale(GMix(GScale(middle, 0.27), GScale(basec, 0.072), (distance - 0.35) / 0.37), strength);
        return GScale(basec, strength * 0.072 * (1.0 - distance) / 0.28);
    }
    static double GProgress(double seconds)
    {
        if (seconds >= 1.3) return 0.5;
        double low = 0.0, high = 1.0;
        for (int i = 0; i < 20; i++)
        {
            double t = 0.5 * (low + high);
            if (t * (0.84 + t * (1.42 * t - 1.26)) < seconds / 1.3) low = t; else high = t;
        }
        double eased = 0.5 * (low + high);
        return 0.5 * eased * eased * (3.0 - 2.0 * eased);
    }
    static double GArrival(double arc)
    {
        return 1.3 * (0.5 - Math.Sin(Math.Asin(1.0 - 2.0 * GClip(0.5 + 2.0 * arc)) / 3.0)) * (0.84 + (0.5 - Math.Sin(Math.Asin(1.0 - 2.0 * GClip(0.5 + 2.0 * arc)) / 3.0)) * (1.42 * (0.5 - Math.Sin(Math.Asin(1.0 - 2.0 * GClip(0.5 + 2.0 * arc)) / 3.0)) - 1.26));
    }
    static double[] GMetrics0(double w, double h, double seconds)
    {
        double diag = Math.Sqrt(w * w + h * h);
        return new double[] { GProgress(seconds), 1.0 / (0.36 * diag), 1.0 / (0.38 * diag), 1.0 / (0.30 * diag) };
    }
    static double[] GMetrics1(double w, double h, double radius)
    {
        double turn = Math.Max(0.0, radius - 1.5);
        double spanX = w - 3.0 - 2.0 * turn, spanY = h - 3.0 - 2.0 * turn;
        double quarter = 1.57079633 * turn;
        return new double[] { 1.0 / (w * w + h * h), turn, quarter, 2.0 * (spanX + spanY) + 4.0 * quarter };
    }
    static GlowColor GBorderPixel(double x, double y, double w, double h, double radius, double scale, double seconds, double[] m0, double[] m1, GlowColor basec, GlowColor mid, GlowColor accent, double th)
    {
        double dx = radius - Math.Min(x, w - x);
        double dy = radius - Math.Min(y, h - y);
        double depth = radius - Math.Sqrt(Math.Max(dx, 0.0) * Math.Max(dx, 0.0) + Math.Max(dy, 0.0) * Math.Max(dy, 0.0)) - Math.Min(Math.Max(dx, dy), 0.0);
        double coverage = GClip(0.5 + depth * scale);
        if (coverage == 0.0) return GZero();
        double ex = radius - dx, ey = radius - dy;
        GlowColor bloom = GOver(GScale(mid, 0.6 * GGlow(ex, ey, depth, radius, 12.0 * th)),
            GOver(GScale(mid, 0.27 * GGlow(ex, ey, depth, radius, 14.4 * th)), GScale(basec, 0.6 * GGlow(ex, ey, depth, radius, 24.0 * th))));
        GlowColor sheen = GLight(Math.Sqrt((x - 0.14 * w) * (x - 0.14 * w) + (y - 0.06 * h) * (y - 0.06 * h)) * m0[1], 0.72, accent, mid, basec);
        sheen = GOver(GLight(Math.Sqrt((x - 0.86 * w) * (x - 0.86 * w) + (y - 0.94 * h) * (y - 0.94 * h)) * m0[2], 0.64, accent, mid, basec), sheen);
        sheen = GOver(GLight(Math.Sqrt((x - 0.90 * w) * (x - 0.90 * w) + (y - 0.18 * h) * (y - 0.18 * h)) * m0[3], 0.42, mid, mid, basec), sheen);
        sheen = GOver(GLight(Math.Sqrt((x - 0.12 * w) * (x - 0.12 * w) + (y - 0.84 * h) * (y - 0.84 * h)) * m0[3], 0.36, mid, mid, basec), sheen);
        double mask = Math.Max(GClip(0.5 + (2.5 * th - depth) * scale), 1.0 - (1.0 - GGlow(ex, ey, depth, radius, 34.8 * th)) * (1.0 - 0.9 * GGlow(ex, ey, depth, radius, 15.66 * th)));
        double u = (x * w + y * h) * m1[0];
        GlowColor rim;
        if (u < 0.28) rim = GMix(GScale(accent, 0.72), GScale(mid, 0.54), u / 0.28);
        else if (u < 0.5) rim = GMix(GScale(mid, 0.54), GScale(basec, 0.432), (u - 0.28) / 0.22);
        else if (u < 0.74) rim = GMix(GScale(basec, 0.432), GScale(mid, 0.552), (u - 0.5) / 0.24);
        else rim = GMix(GScale(mid, 0.552), GScale(accent, 0.69), (u - 0.74) / 0.26);
        GlowColor stroke = GScale(rim, GClip(0.5 + (3.0 * th - depth) * scale));
        GlowColor glow = GOver(GScale(sheen, mask), bloom);
        if (seconds >= 2.0) return GScale(GOver(stroke, glow), coverage);
        double progress = m0[0], turn = m1[1], quarter = m1[2], outline = m1[3];
        double spanX = w - 3.0 - 2.0 * turn, spanY = h - 3.0 - 2.0 * turn;
        double cx = Math.Abs(x - 0.5 * w), cy = Math.Abs(y - 0.5 * h);
        double along = cx;
        if (cx > 0.5 * spanX && cy > 0.5 * spanY) along = 0.5 * spanX + turn * Math.Atan2(cx - 0.5 * spanX, cy - 0.5 * spanY);
        else if (Math.Min(x, w - x) + 1e-4 < Math.Min(y, h - y)) along = 0.5 * spanX + quarter + Math.Max(0.0, 0.5 * spanY - cy);
        double arc = Math.Min(0.25, along / outline);
        double strokeMask = GSmooth(0.0, 0.05, seconds);
        if (progress < 0.25) strokeMask *= GSmooth(-6.0, 6.0, (progress - 0.25 + arc) * outline + 7.0);
        double front = Math.Min(0.25, (cx + (quarter + ex + ey - 3.0 - 2.0 * turn) * GSmooth(-0.5, 0.5, (ey - ex) / (ex + ey))) / outline);
        double spread = Math.Max(0.0, progress - 0.25);
        double glowMask = 0.0;
        if (spread > 0.0)
        {
            glowMask = GSmooth(-28.0, 28.0, (spread - front) * outline + 40.0);
            glowMask += (1.0 - glowMask) * GSmooth(0.242, 0.25, spread);
        }
        double age = (seconds - GArrival(front)) / 0.7;
        double pulse = GSmooth(0.0, 0.16, age) * (1.0 - GSmooth(0.28, 1.0, age));
        GlowColor surge = GOver(GScale(accent, 0.26 * GGlow(ex, ey, depth, radius, 18.0 * th)),
            GOver(GScale(mid, 0.42 * GGlow(ex, ey, depth, radius, 34.0 * th)), GScale(basec, 0.56 * GGlow(ex, ey, depth, radius, 54.0 * th))));
        return GScale(GOver(GScale(stroke, strokeMask), GOver(GScale(glow, glowMask), GScale(surge, 0.96 * pulse))), coverage);
    }
    static int GPackPremul(GlowColor c)
    {
        int a = (int)Math.Round(255.0 * GClip(c.A));
        if (a <= 0) return 0;
        int r = (int)Math.Round(255.0 * GClip(c.R));
        int g = (int)Math.Round(255.0 * GClip(c.G));
        int b = (int)Math.Round(255.0 * GClip(c.B));
        return (a << 24) | (r << 16) | (g << 8) | b;
    }
    void RenderGlowOfficial(DateTime now, double vis)
    {
        double dpiScale = 1.0;
        try { using (var gr = Graphics.FromHwnd(Handle)) dpiScale = Math.Max(1.0, gr.DpiX / 96.0); } catch { }
        double gain = glowGain * (lastGlowMode == "hint" ? 1.10 : 1.0);
        double midR = packR / 255.0, midG = packG / 255.0, midB = packB / 255.0;
        GlowColor mid = GRgb(midR, midG, midB, 1.0);
        GlowColor basec = GRgb(midR * 0.72, midG * 0.72, midB * 0.72, 1.0);
        GlowColor accent = GRgb(midR + (1.0 - midR) * 0.26, midG + (1.0 - midG) * 0.26, midB + (1.0 - midB) * 0.26, 1.0);
        double th = Math.Max(0.25, glowDepth / 64.0);
        double inset = coexistNative ? Math.Max(14.0, Math.Min(28.0, glowDepth * 0.28)) : 0.0;
        double lw = (gw - 2.0 * inset) / dpiScale, lh = (gh - 2.0 * inset) / dpiScale;
        double radius = 16.0;
        double seconds = reduceMotion ? 2.0 : Math.Max(0.0, (now - showStart).TotalMilliseconds / 1000.0) / (Math.Max(1000.0, lapMs) / 4500.0);
        // P8：渲染官方 seconds>=2 的定格帧并缓存；入场只做官方 border_progress 曲线淡入。
        // 官方完整入场是 GPU 上逐帧算的；CPU 逐帧搬运会占满多核并造成鼠标卡顿，所以
        // 这里不再每帧跑 GBorderPixel。定格局部的几何/色阶/高光/柔光仍是逐项官方公式。
        double[] m0 = GMetrics0(lw, lh, 2.0);
        double[] m1 = GMetrics1(lw, lh, radius);
        string cacheKey = gw + "x" + gh + "|" + glowDepth + "|" + packR + "," + packG + "," + packB + "|" + (coexistNative ? 1 : 0) + "|" + glowGain.ToString("0.###", CultureInfo.InvariantCulture) + "|" + (lastGlowMode == "hint" ? 1 : 0);
        bool cacheHit = p7Cache != null && p7Cache.Length == gpix.Length && p7CacheKey == cacheKey;
        double reveal = reduceMotion ? 1.0 : Math.Min(1.0, 2.0 * GProgress(seconds));
        int drawOp = (int)Math.Round(Math.Min(1.0, vis * reveal) * 32.0);
        if (cacheHit && p7DrawnKey == cacheKey && p7DrawnOp == drawOp) return;
        if (cacheHit) Array.Copy(p7Cache, gpix, gpix.Length);
        else
        {
            Array.Clear(gpix, 0, gpix.Length);
            var p8po = new System.Threading.Tasks.ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, Math.Min(8, Environment.ProcessorCount / 2)) };
            System.Threading.Tasks.Parallel.For(0, gh, p8po, y =>
            {
                for (int x = 0; x < gw; x++)
                {
                    if (inset > 0.0 && (x < inset || x >= gw - inset || y < inset || y >= gh - inset)) continue;
                    double lx = (x - inset) / dpiScale, ly = (y - inset) / dpiScale;
                    GlowColor c = GBorderPixel(lx, ly, lw, lh, radius, dpiScale, 2.0, m0, m1, basec, mid, accent, th);
                    int packed = GPackPremul(GScale(c, gain));
                    if (packed != 0) gpix[y * gw + x] = packed;
                }
            });
            if (p7Cache == null || p7Cache.Length != gpix.Length) p7Cache = new int[gpix.Length];
            Array.Copy(gpix, p7Cache, gpix.Length);
            p7CacheKey = cacheKey;
        }
        double opacity = drawOp / 32.0;
        if (opacity <= 0.0) Array.Clear(gpix, 0, gpix.Length);
        else if (opacity < 0.999)
        {
            for (int i = 0; i < gpix.Length; i++)
            {
                int c = gpix[i];
                if (c == 0) continue;
                int a = (int)Math.Round(((c >> 24) & 255) * opacity);
                int rr = (int)Math.Round(((c >> 16) & 255) * opacity);
                int gg = (int)Math.Round(((c >> 8) & 255) * opacity);
                int bb = (int)Math.Round((c & 255) * opacity);
                gpix[i] = (a << 24) | (rr << 16) | (gg << 8) | bb;
            }
        }
        Marshal.Copy(gpix, 0, dibBits, gpix.Length);
        IntPtr screenDc = GetDC(IntPtr.Zero);
        try
        {
            var dst = new LayeredPoint { X = Bounds.X, Y = Bounds.Y };
            var src = new LayeredPoint { X = 0, Y = 0 };
            var size = new LayeredSize { Cx = gw, Cy = gh };
            var blend = new BlendFunction { BlendOp = 0, BlendFlags = 0, SourceConstantAlpha = 255, AlphaFormat = 1 };
            UpdateLayeredWindow(Handle, screenDc, ref dst, ref size, dibMemDc, ref src, 0, ref blend, 2);
        }
        finally { if (screenDc != IntPtr.Zero) ReleaseDC(IntPtr.Zero, screenDc); }
        p7DrawnKey = cacheKey;
        p7DrawnOp = drawOp;
    }
}
