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
                case "sakura": targetR = 126; targetG = 224; targetB = 200; break;
                case "ocean": targetR = 255; targetG = 225; targetB = 150; break;
                case "aurora": targetR = 255; targetG = 152; targetB = 195; break;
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
                if (native) { r = 255; g = 209; b = 102; } else { r = 255; g = 143; b = 181; }
                break;
            case "ocean":
                if (native) { r = 255; g = 159; b = 122; } else { r = 98; g = 196; b = 238; }
                break;
            case "aurora":
                if (native) { r = 178; g = 148; b = 255; } else { r = 45; g = 226; b = 196; }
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
                RenderGlow(now, 0.0);
                Visible = true;
            }
            RenderGlow(now, 0.0);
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
        try { Visible = false; } catch { }
        base.OnFormClosed(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { try { gtimer.Stop(); } catch { } }
        base.Dispose(disposing);
    }

    void TickGlow()
    {
        if (IsDisposed || Disposing) { try { gtimer.Stop(); } catch { } return; }
        try
        {
            var now = DateTime.UtcNow;
            // v0.5 B5：按时间的颜色过渡，约 240ms 到 90%；reduceMotion 时直接切换。
            if (reduceMotion) { curR = targetR; curG = targetG; curB = targetB; }
            else {
                double tickDt = lastTickAt == DateTime.MinValue ? 30.0 : (now - lastTickAt).TotalMilliseconds;
                tickDt = Math.Max(0.0, Math.Min(80.0, tickDt));
                double k = 1.0 - Math.Exp(-tickDt / 100.0);
                curR += (targetR - curR) * k; curG += (targetG - curG) * k; curB += (targetB - curB) * k;
            }
            lastTickAt = now;
            packR = (int)Math.Round(curR); packG = (int)Math.Round(curG); packB = (int)Math.Round(curB);
            if (!Visible) { gtimer.Stop(); return; }
            if (fading)
            {
                double p = (now - fadeStart).TotalMilliseconds / FADE_OUT_MS;
                double v = fadeFrom * (1.0 - p);
                if (v <= 0.01) { currentVis = 0; gtimer.Stop(); Visible = false; return; }
                currentVis = Math.Max(0, v);
                RenderGlow(now, currentVis);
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
            RenderGlow(now, currentVis);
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
    void RenderGlow(DateTime now, double vis)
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
        int coreW = Math.Max(1, Math.Min(3, (int)Math.Round(glowDepth / 32.0)));
        double haloW = Math.Max(12.0, glowDepth / 4.0);
        double R = 16.0;
        for (int y = 0; y < gh; y++)
        {
            for (int x = 0; x < gw; x++)
            {
                double d = Math.Min(Math.Min(x, gw - 1 - x), Math.Min(y, gh - 1 - y));
                double dx = x < R ? R - x : (x > gw - 1 - R ? x - (gw - 1 - R) : 0.0);
                double dy = y < R ? R - y : (y > gh - 1 - R ? y - (gh - 1 - R) : 0.0);
                if (dx > 0.0 && dy > 0.0) d = Math.Min(d, R - Math.Sqrt(dx * dx + dy * dy));
                if (d < 0.0 || d > coreW + haloW) continue;
                double a;
                if (d <= coreW) a = 1.0;
                else
                {
                    double u = (d - coreW) / haloW;
                    a = 0.32 * (1.0 - u) * (1.0 - u);
                }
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
                    }
                }
                int alpha = (int)(255.0 * gain * a + 0.5);
                if (alpha <= 0) continue;
                if (d <= coreW)
                {
                    // 官方 shader 的 rim 是对角线渐变：边缘亮、中间略沉，再让高光有呼吸。
                    double u = ((double)x * (gw - 1) + (double)y * (gh - 1)) / Math.Max(1.0, (double)(gw - 1) * (gw - 1) + (double)(gh - 1) * (gh - 1));
                    double shade = 0.66 + 0.30 * Math.Pow(Math.Abs(2.0 * u - 1.0), 1.5);
                    // 类似官方 sheen：边框四处柔亮高光，不要硬反光。
                    double sx = (double)x / gw, sy = (double)y / gh;
                    double s1 = Math.Exp(-((sx - 0.14) * (sx - 0.14) / (2.0 * 0.09 * 0.09) + (sy - 0.06) * (sy - 0.06) / (2.0 * 0.06 * 0.06)));
                    double s2 = Math.Exp(-((sx - 0.86) * (sx - 0.86) / (2.0 * 0.09 * 0.09) + (sy - 0.94) * (sy - 0.94) / (2.0 * 0.06 * 0.06)));
                    shade = Math.Min(1.18, shade + 0.22 * s1 + 0.16 * s2);
                    gpix[y * gw + x] = PackGlowShade(alpha, shade);
                }
                else gpix[y * gw + x] = PackGlow(alpha);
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
}
