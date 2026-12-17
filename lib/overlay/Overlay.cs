// screen-act overlay · 透明 / 点击穿透 / 不抢焦点
// 行协议（stdin, UTF-8）：
//   POINT x y [label]        猫爪光标滑到 (x,y) 并闪一下 + 小字
//   RIPPLE x y               只画涟漪
//   STATUS <icon>|<text>     可选 icon：spin / ok / warn / chat / hand
//   SAY <mood>|<emoji>|<text>  圆团说话；mood：neutral happy thinking joyful surprised grateful；emoji：happy think shy idea wave cheer 或 -
//   MOOD <mood>              只换圆团表情
//   COMPANION <x> <y>        移动圆团（屏幕像素，圆心）；不传则回右下角
//   HIDE / SHOW              隐藏 / 显示圆团
//   CLEAR                    清掉光标/气泡/状态
//   QUIT                     退出
// 参数：argv[0] = 素材目录（lib/overlay/assets）
//
// 渲染：主 overlay 用 UpdateLayeredWindow 逐像素 alpha（每帧渲染到 Format32bppPArgb 离屏位图再提交），
// 圆团边缘保留真抗锯齿，光晕是连续半透明渐变；计时器直接驱动 RenderFrame，不依赖 layered window 的 WM_PAINT。
// 素材：Twemoji（CC-BY 4.0）、Phosphor Icons（MIT）、auki-zy/dsh-cursor-theme paw（MIT）、
//       dhri-yama/blobmates（MIT，seed=piplup#1 生成的形象）。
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

[assembly: System.Reflection.AssemblyTitle("screen-act")]
[assembly: System.Reflection.AssemblyProduct("screen-act")]
[assembly: System.Reflection.AssemblyCompany("screen-act")]
[assembly: System.Reflection.AssemblyDescription("screen-act 桌面小助手")]
[assembly: System.Reflection.AssemblyFileVersion("0.36.1.0")]
[assembly: System.Reflection.AssemblyVersion("0.36.1.0")]

static class Native
{
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
    [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsChild(IntPtr hWndParent, IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);
    [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO info);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder buffer, int max);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    public delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentProcessId();
    [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr hIcon);
    [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr SetWindowsHookEx(int idHook, HookProc lpfn, IntPtr hMod, uint threadId);
    [DllImport("user32.dll")] public static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string lpModuleName);
    [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out int value, int size);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint dwAffinity);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, string lParam);
    [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
    [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr hdc);
    [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr hdc);
    [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
    [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll", SetLastError = true)] public static extern IntPtr CreateDIBSection(IntPtr hdc, ref BITMAPINFOHEADER bmi, uint usage, out IntPtr bits, IntPtr section, uint offset);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr hdcDst, ref POINT pptDst, ref SIZE psize, IntPtr hdcSrc, ref POINT pptSrc, uint crKey, ref BLENDFUNCTION pblend, uint dwFlags);
    [DllImport("msvcrt.dll", EntryPoint = "memcpy", CallingConvention = CallingConvention.Cdecl)]
    public static extern IntPtr memcpy(IntPtr dst, IntPtr src, UIntPtr count);
    [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int Cx; public int Cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] public struct BLENDFUNCTION { public byte BlendOp; public byte BlendFlags; public byte SourceConstantAlpha; public byte AlphaFormat; }
    [StructLayout(LayoutKind.Sequential)] public struct BITMAPINFOHEADER
    {
        public uint biSize; public int biWidth; public int biHeight; public ushort biPlanes; public ushort biBitCount;
        public uint biCompression; public uint biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter;
        public uint biClrUsed; public uint biClrImportant;
    }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
    [StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
    [StructLayout(LayoutKind.Sequential)] public struct MSLLHOOKSTRUCT { public POINT pt; public uint mouseData; public uint flags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] public struct KBDLLHOOKSTRUCT { public uint vkCode; public uint scanCode; public uint flags; public uint time; public IntPtr dwExtraInfo; }
}

class Overlay : Form
{
    const int WS_EX_TRANSPARENT = 0x20, WS_EX_LAYERED = 0x00080000, WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOOLWINDOW = 0x80;
    static readonly Color KEY = Color.Fuchsia;
    static readonly Color INK = Color.FromArgb(244, 244, 245);
    static readonly Color PILL_BG = Color.FromArgb(22, 22, 26);
    static readonly Color PILL_BORDER = Color.FromArgb(66, 66, 76);
    static readonly Color MINT = Color.FromArgb(52, 211, 153);
    // 与 HTML 抽屉同一套配色：白底、浅灰细边、深色正文、蓝色强调。
    static readonly Color BUBBLE_BG = Color.FromArgb(255, 255, 255);
    static readonly Color BUBBLE_BORDER = Color.FromArgb(228, 227, 230);
    static readonly Color BUBBLE_INK = Color.FromArgb(21, 22, 26);

    const int WM_HOTKEY = 0x0312;
    const int HOTKEY_INPUT_ID = 0x5341;
    const int HOTKEY_STOP_ID = 0x5342;
    const int HOTKEY_VOICE_ID = 0x5343;

    static Rectangle vs;
    static System.IO.TextReader stdin;
    static System.IO.TextWriter stdout;
    static string assetsDir = "";
    static Bitmap pawHard;
    static Bitmap pawShadow;
    static Bitmap pawPeach;
    static readonly Dictionary<string, Bitmap> PawVariants = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> BlobMoods = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> CompanionShapes = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> BlobTinted = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> CompanionShadows = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> Emojis = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> Icons = new Dictionary<string, Bitmap>();
    static PrivateFontCollection bubbleFonts;
    static FontFamily bubbleFamily;

    const float CURSOR_H = 58f;          // 猫爪光标高度（设备像素；paw-128.png 高清渲染再抗锯齿缩放）
    const float COMP_SIZE = 96f;          // 圆团基准尺寸
    float CSize { get { return COMP_SIZE * cfgCompanionScale; } }
    const float EMOJI_SIZE = 30f;

    Font fontLabel;
    Font fontBubble;

    float curX, curY, fromX, fromY, tgtX, tgtY;
    DateTime animStart = DateTime.MinValue;
    TimeSpan animDur = TimeSpan.FromMilliseconds(360);

    DateTime rippleStart = DateTime.MinValue;
    TimeSpan rippleDur = TimeSpan.FromMilliseconds(620);
    bool rippleAfterArrive = false;
    float ripX, ripY;

    string label = "";
    DateTime labelStart = DateTime.MinValue;
    TimeSpan labelLife = TimeSpan.FromMilliseconds(1500);

    string statusText = "";
    string statusIcon = "spin";
    DateTime statusUntil = DateTime.MinValue;

    bool hasCursor = false;
    IntPtr hintForeground = IntPtr.Zero;

    // 看屏光（v0.20.1）：独立的 per-pixel alpha 分层窗，不共用主 overlay 的颜色键渲染。
    // 颜色键窗做不了平滑半透明，之前的 Bayer 抖动像素边太粗、太像圆团像素风，已弃用。
    LookGlowForm lookGlow;

    // ---- 对话抽屉（v0.22.0）：吸附在圆团旁边的轻量会话窗 ----
    class ChatLine { public string Role; public string Text; public string Detail; public string Key; }
    class ChatBlock
    {
        public bool IsUser;
        public bool IsTool;
        public bool HasDetail;
        public bool Expanded;
        public string Key;
        public List<string> Lines;
        public float Width;
        public float Height;
        public RectangleF Rect;
    }
    bool drawerOpen = false;
    float drawerAnim = 0f;
    string chatTitle = "";
    List<ChatLine> chatItems = new List<ChatLine>();
    List<ChatLine> chatBuild = null;
    List<ChatBlock> chatBlocks = new List<ChatBlock>();
    HashSet<string> chatExpanded = new HashSet<string>();
    bool chatLayoutDirty = true;
    float chatContentHeight = 0f;
    float chatViewportHeight = 0f;
    float chatScrollFromBottom = 0f;
    bool drawerPointerDown = false;
    string voiceUiState = "";
    bool lastDrawerReported = false;
    DateTime suppressBubbleUntil = DateTime.MinValue;
    Microsoft.Web.WebView2.WinForms.WebView2 drawerWeb = null;
    bool drawerWebReady = false;
    bool drawerWebPageLoaded = false;
    string pendingDrawerJson = null;
    readonly Dictionary<string, string> chatAssets = new Dictionary<string, string>();
    RectangleF drawerRect = RectangleF.Empty;
    RectangleF drawerCloseRect = RectangleF.Empty;
    RectangleF drawerInputRect = RectangleF.Empty;
    RectangleF drawerStopRect = RectangleF.Empty;
    RectangleF drawerScrollUpRect = RectangleF.Empty;
    RectangleF drawerScrollDownRect = RectangleF.Empty;

    // 圆团
    bool companionVisible = true;
    float compCx = 0, compCy = 0;      // 0 表示还没算过 → 用右下角默认位置
    string mood = "neutral";
    bool moodFromSay = false; // SAY 临时表情：气泡过期后回 neutral；MOOD 命令长期表情不受影响
    string sayText = "";
    string sayEmoji = "";
    DateTime sayUntil = DateTime.MinValue;

    // 热键输入条与回执气泡
    InputBar inputBar;
    bool hotkeyOk = false;
    bool stopHotkeyOk = false;
    bool voiceHotkeyOk = false;
    string cfgHotkeyInput = "Ctrl+Alt+Space";
    string cfgHotkeyVoice = "Ctrl+Alt+V";
    string cfgHotkeyStop = "Ctrl+Alt+S";
    string appliedHotkeyInput = "";
    string appliedHotkeyVoice = "";
    string appliedHotkeyStop = "";
    bool kwsReady = false;
    string kwsKeyword = "";
    string drawerBgTheme = "light";
    IntPtr prevForeground = IntPtr.Zero;
    string toastText = "";
    DateTime toastUntil = DateTime.MinValue;

    // 自动状态（由宿主轮询 sessionController.state 发来 BUSY）与悬停动作条
    bool busy = false;
    int busyQueue = 0;
    ActionStrip actionStrip;
    DateTime lastCompanionHover = DateTime.MinValue;

    // v0.16.0：一只气泡 + hover 意图 + 拖动/惯性/入场动画
    DateTime hoverArmAt = DateTime.MinValue;
    DateTime hoverLastInside = DateTime.MinValue;
    string lastBubbleKey = "";
    DateTime bubbleStart = DateTime.MinValue;
    RectangleF bubbleRect = RectangleF.Empty;
    RectangleF bubbleStopRect = RectangleF.Empty;
    RectangleF bubbleChipRect = RectangleF.Empty;
    float chipHoverLevel = 0f;

    bool pressedOnCompanion = false;
    bool dragging = false;
    bool settling = false;
    float pressX, pressY, dragOffsetX, dragOffsetY, dragTargetX, dragTargetY;
    float dragVelX = 0, dragVelY = 0, glideVelX = 0, glideVelY = 0;
    long lastPaintTicks = 0;
    float bobLevel = 1f;
    float hoverScale = 1f;
    // 设置页传下来的偏好（默认 = v0.18.3 的样子）
    string cfgGlow = "soft";
    string cfgCompanionColor = "original";
    string cfgCompanionShape = "blob";
    float cfgCompanionScale = 1f;
    bool cfgShowInCapture = false;
    bool cfgReduceMotion = false;
    bool cfgFullscreenYield = true;
    bool cfgTopmostReassert = true;
    bool cfgTrayStatus = true;
    bool cfgLookGlow = true;
    string cfgPawStyle = "sakura";
    string cfgBubbleMaterial = "cloud";
    int cfgBubbleOpacity = 100;
    string cfgLookGlowTheme = "classic";
    string cfgLookGlowWidth = "thick";
    string cfgLookGlowSpeed = "calm";
    string cfgLookGlowStrength = "standard";
    float cfgFontScale = 1f;
    DateTime bounceAt = DateTime.MinValue;
    bool windowClickable = false;
    // v0.33：全屏/置顶遮挡让路。全屏外部窗口在前台时圆团暂时让位；
    // 窗口化 topmost 窗口压住圆团时加速重举；实在被盖/让位时用托盘提示兜底状态。
    bool yieldedToFullscreen = false;
    DateTime nextOcclusionCheck = DateTime.MinValue;
    DateTime nextIdleReport = DateTime.MinValue;
    Native.HookProc mouseHookProc, keyboardHookProc;
    IntPtr mouseHook = IntPtr.Zero, keyboardHook = IntPtr.Zero;
    int lastRealUserInputTick = Environment.TickCount;
    bool userHooksInstalled = false;
    DateTime lastTopmostAssist = DateTime.MinValue;
    bool lastTrayBusy = false;
    bool trayShown = false;
    NotifyIcon trayIcon;
    Icon trayOwnedIcon;
    string lastTrayStatus = "";
    // 主 overlay 用 UpdateLayeredWindow 逐像素 alpha：圆团边缘是真抗锯齿，光晕是真透明渐变（不再是洋红键 + 抖动点阵）。
    Bitmap frameBuffer;
    IntPtr layeredDc = IntPtr.Zero, layeredDib = IntPtr.Zero, layeredBits = IntPtr.Zero;
    int layeredWidth, layeredHeight;

    static readonly string[] BUBBLE_LINES = { "我在呢～", "要我做点什么吗？", "有事就叫我" };

    [STAThread]
    static void Main(string[] args)
    {
        Native.SetProcessDPIAware();
        var utf8 = new System.Text.UTF8Encoding(false);
        stdin = new System.IO.StreamReader(Console.OpenStandardInput(), utf8);
        stdout = new System.IO.StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true };
        Application.EnableVisualStyles();
        try
        {
            if (args.Length > 0) assetsDir = args[0];
            if (assetsDir.Length > 0)
            {
                var paw128 = Path.Combine(assetsDir, "paw-128.png");
                var paw48 = Path.Combine(assetsDir, "paw-48.png");
                LoadAsset(File.Exists(paw128) ? paw128 : (File.Exists(paw48) ? paw48 : Path.Combine(assetsDir, "paw-default.png")), "paw");
                pawPeach = pawHard;
                foreach (var pv in new[] { new KeyValuePair<string, string>("sakura", "paw-sakura.png"), new KeyValuePair<string, string>("sparkle", "hint-sparkle.png"), new KeyValuePair<string, string>("heart", "hint-heart.png"), new KeyValuePair<string, string>("blossom", "hint-blossom.png") })
                {
                    var pvPath = Path.Combine(assetsDir, pv.Value);
                    if (!File.Exists(pvPath)) continue;
                    using (var pimg = Image.FromFile(pvPath))
                    {
                        var praw = new Bitmap(pimg);
                        PawVariants[pv.Key] = HardAlpha(praw);
                        praw.Dispose();
                    }
                }
                var pawShadowFile = Path.Combine(assetsDir, "paw-shadow.png");
                if (File.Exists(pawShadowFile))
                {
                    using (var simg = Image.FromFile(pawShadowFile)) pawShadow = new Bitmap(simg);
                }
                foreach (var bf in Directory.GetFiles(assetsDir, "blob-*.png")) LoadBlob(bf);
                foreach (var sf in Directory.GetFiles(assetsDir, "companion-*-*.png")) LoadCompanionShape(sf);
                var emoDir = Path.Combine(assetsDir, "emoji");
                if (Directory.Exists(emoDir)) foreach (var ef in Directory.GetFiles(emoDir, "*.png")) LoadEmoji(ef);
                var iconDir = Path.Combine(assetsDir, "icons");
                if (Directory.Exists(iconDir)) foreach (var icf in Directory.GetFiles(iconDir, "*.png")) LoadIcon(icf);
                var fontFile = Path.Combine(assetsDir, "fonts", "MiSans-Medium.ttf");
                if (File.Exists(fontFile))
                {
                    bubbleFonts = new PrivateFontCollection();
                    bubbleFonts.AddFontFile(fontFile);
                    if (bubbleFonts.Families.Length > 0) bubbleFamily = bubbleFonts.Families[0];
                }
            }
        }
        catch { }
        var f = new Overlay();
        var reader = new Thread(() =>
        {
            try
            {
                string line;
                while ((line = stdin.ReadLine()) != null)
                {
                    if (line.Trim().Length == 0) continue;
                    f.Command(line.Trim());
                }
            }
            catch { }
            try { f.BeginInvoke(new Action(() => f.Close())); } catch { }
        });
        reader.IsBackground = true;
        reader.Start();
        Application.Run(f);
    }

    // ---------- 素材加载（全部硬边 alpha） ----------

    static void LoadAsset(string path, string tag)
    {
        if (!File.Exists(path)) return;
        using (var img = Image.FromFile(path))
        {
            var raw = new Bitmap(img);
            var hard = HardAlpha(raw);
            if (tag == "paw") { pawHard = hard; pawShadow = Silhouette(raw); }
            raw.Dispose();
        }
    }

    void ApplyPawStyle()
    {
        Bitmap pick;
        if (PawVariants.TryGetValue(cfgPawStyle ?? "", out pick) && pick != null)
        {
            pawHard = pick;
            pawShadow = Silhouette(pick);
        }
        else if (pawPeach != null)
        {
            pawHard = pawPeach;
            pawShadow = Silhouette(pawPeach);
        }
    }

    static void LoadBlob(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path);
        var key = name.Substring(5);
        using (var img = Image.FromFile(path))
        {
            var raw = new Bitmap(img);
            BlobMoods[key] = raw;
        }
    }

    static void LoadCompanionShape(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path);
        if (!name.StartsWith("companion-", StringComparison.Ordinal)) return;
        string rest = name.Substring("companion-".Length);
        int dash = rest.IndexOf('-');
        if (dash <= 0) return;
        string shape = rest.Substring(0, dash), mood = rest.Substring(dash + 1);
        if (shape != "star" && shape != "cloud" && shape != "cat" && shape != "ghost" && shape != "pig") return;
        using (var img = Image.FromFile(path))
        {
            CompanionShapes[shape + "|" + mood] = new Bitmap(img);
        }
    }

    // ---------- 小助手的形象：配色 ----------
    // 原始素材是绿色本体 + 深色五官 + 蓝色泪滴。只对绿色像素做 HSV 色相/饱和/明度换算，
    // 所以换色后眼睛和泪滴仍保持原样，六个情绪表情也会一起换色。
    static Color CompanionBodyColor(string key)
    {
        switch (key)
        {
            case "ocean": return Color.FromArgb(45, 135, 219);
            case "lavender": return Color.FromArgb(121, 104, 220);
            case "peach": return Color.FromArgb(225, 128, 108);
            case "amber": return Color.FromArgb(216, 163, 51);
            case "sakura": return Color.FromArgb(243, 156, 186);
            case "cloud": return Color.FromArgb(255, 249, 239);
            case "mint": return Color.FromArgb(103, 205, 180);
            case "butter": return Color.FromArgb(240, 207, 125);
            case "cocoa": return Color.FromArgb(140, 94, 74);
            default: return Color.FromArgb(47, 163, 90);
        }
    }

    static Color CompanionGlowColor(string key)
    {
        switch (key)
        {
            case "ocean": return Color.FromArgb(77, 166, 255);
            case "lavender": return Color.FromArgb(165, 144, 255);
            case "peach": return Color.FromArgb(255, 152, 131);
            case "amber": return Color.FromArgb(247, 201, 94);
            case "sakura": return Color.FromArgb(255, 180, 202);
            case "cloud": return Color.FromArgb(240, 226, 196);
            case "mint": return Color.FromArgb(140, 231, 205);
            case "butter": return Color.FromArgb(255, 228, 154);
            case "cocoa": return Color.FromArgb(200, 145, 112);
            default: return Color.FromArgb(55, 186, 112);
        }
    }

    // v2（猫团/小幽灵/绵绵）是奶白本体，不走绿色 HSV 那套；这里给每个主题一个浅色本体。
    static Color CompanionV2BodyColor(string key)
    {
        switch (key)
        {
            case "ocean": return Color.FromArgb(0xCA, 0xE6, 0xFF);
            case "lavender": return Color.FromArgb(0xDE, 0xD6, 0xFF);
            case "peach": return Color.FromArgb(0xFF, 0xD8, 0xCB);
            case "amber": return Color.FromArgb(0xF7, 0xE4, 0xB3);
            case "sakura": return Color.FromArgb(0xFF, 0xD8, 0xE3);
            case "cloud": return Color.FromArgb(0xFF, 0xF9, 0xEF);
            case "mint": return Color.FromArgb(0xCD, 0xEF, 0xE2);
            case "butter": return Color.FromArgb(0xF9, 0xE9, 0xBE);
            case "cocoa": return Color.FromArgb(0xE7, 0xD2, 0xC2);
            default: return Color.FromArgb(0xFF, 0xF9, 0xEF);
        }
    }

    static Color FromHsv(float hue, float sat, float val)
    {
        hue = ((hue % 360f) + 360f) % 360f;
        if (sat < 0f) sat = 0f;
        if (sat > 1f) sat = 1f;
        if (val < 0f) val = 0f;
        if (val > 1f) val = 1f;
        float c = val * sat;
        float x = c * (1f - Math.Abs((hue / 60f) % 2f - 1f));
        float m = val - c;
        float r = 0f, g = 0f, b = 0f;
        if (hue < 60f) { r = c; g = x; }
        else if (hue < 120f) { r = x; g = c; }
        else if (hue < 180f) { g = c; b = x; }
        else if (hue < 240f) { g = x; b = c; }
        else if (hue < 300f) { r = x; b = c; }
        else { r = c; b = x; }
        return Color.FromArgb(255,
            (int)Math.Round((r + m) * 255f),
            (int)Math.Round((g + m) * 255f),
            (int)Math.Round((b + m) * 255f));
    }

    static void RgbToHsv(Color c, out float h, out float s, out float v)
    {
        float r = c.R / 255f, g = c.G / 255f, b = c.B / 255f;
        float max = Math.Max(r, Math.Max(g, b)), min = Math.Min(r, Math.Min(g, b));
        float d = max - min;
        v = max;
        s = max <= 0.00001f ? 0f : d / max;
        if (d <= 0.00001f) { h = 0f; return; }
        if (max == r) h = 60f * (((g - b) / d) % 6f);
        else if (max == g) h = 60f * ((b - r) / d + 2f);
        else h = 60f * ((r - g) / d + 4f);
        if (h < 0f) h += 360f;
    }

    static Bitmap GetCompanionBitmap(string shapeKey, string moodKey, string colorKey)
    {
        Bitmap src = null;
        if (shapeKey == "star" || shapeKey == "cloud" || shapeKey == "cat" || shapeKey == "ghost" || shapeKey == "pig")
        {
            if (!CompanionShapes.TryGetValue(shapeKey + "|" + moodKey, out src)) CompanionShapes.TryGetValue(shapeKey + "|neutral", out src);
        }
        else
        {
            shapeKey = "blob";
            if (!BlobMoods.TryGetValue(moodKey, out src)) BlobMoods.TryGetValue("neutral", out src);
        }
        if (src == null || colorKey == "original") return src;
        string cacheKey = shapeKey + "|" + colorKey + "|" + moodKey;
        Bitmap cached;
        if (BlobTinted.TryGetValue(cacheKey, out cached)) return cached;
        bool softTint = shapeKey == "cat" || shapeKey == "ghost" || shapeKey == "pig";
        Color target = softTint ? CompanionV2BodyColor(colorKey) : CompanionBodyColor(colorKey);
        float th, ts, tv;
        RgbToHsv(target, out th, out ts, out tv);
        const float SRC_H = 142.2f, SRC_S = 0.712f, SRC_V = 0.639f;
        int w = src.Width, h = src.Height;
        var dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        var sd = src.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        var dd = dst.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try
        {
            int n = w * h;
            var px = new int[n];
            Marshal.Copy(sd.Scan0, px, 0, n);
            for (int i = 0; i < n; i++)
            {
                int a = (px[i] >> 24) & 255;
                if (a == 0) { px[i] = 0; continue; }
                int r = (px[i] >> 16) & 255, g = (px[i] >> 8) & 255, b = px[i] & 255;
                // v2 奶白本体换色：只命中浅奶油色，避开棕色描边/眼睛和粉色腮红/耳朵。
                if (softTint)
                {
                    if (r >= 235 && g >= 225 && b >= 205 && (r - b) <= 22)
                    {
                        float lum = (r + g + b) / (3f * 247.7f);
                        int nr = Math.Min(255, (int)Math.Round(target.R * lum));
                        int ng = Math.Min(255, (int)Math.Round(target.G * lum));
                        int nb = Math.Min(255, (int)Math.Round(target.B * lum));
                        px[i] = (a << 24) | (nr << 16) | (ng << 8) | nb;
                    }
                    continue;
                }
                // 绿色本体与抗锯齿边缘：G 明显大于 R/B。黑眼睛(G≈R)和蓝泪滴(B>G)不会被改动。
                if (g > r + 5 && g >= b + 5)
                {
                    Color cc = Color.FromArgb(r, g, b);
                    float h0, s0, v0;
                    RgbToHsv(cc, out h0, out s0, out v0);
                    float nh = h0 - SRC_H + th;
                    float ns = Math.Min(1f, s0 * (ts / SRC_S));
                    float nv = Math.Min(1f, v0 * (tv / SRC_V));
                    Color nc = FromHsv(nh, ns, nv);
                    px[i] = (a << 24) | (nc.R << 16) | (nc.G << 8) | nc.B;
                }
            }
            Marshal.Copy(px, 0, dd.Scan0, n);
        }
        finally { src.UnlockBits(sd); dst.UnlockBits(dd); }
        BlobTinted[cacheKey] = dst;
        return dst;
    }

    const int SHADOW_PAD = 24;

    // 和设置页预览的 CSS drop-shadow(0 4px 8px <本体色> 30%) 对齐：把圆团 alpha 缩到 96px，
    // 做一次高斯模糊，填成带透明度的本体色。缓存按 (款式, 表情, 配色, 光晕档位) 复用。
    static Bitmap GetCompanionShadow(string shapeKey, string moodKey, string colorKey, string glowKey)
    {
        if (glowKey == "off") return null;
        string key = shapeKey + "|" + moodKey + "|" + colorKey + "|" + glowKey;
        Bitmap cached;
        if (CompanionShadows.TryGetValue(key, out cached)) return cached;
        Bitmap sprite = GetCompanionBitmap(shapeKey, moodKey, colorKey);
        if (sprite == null) return null;
        const int S = 96;
        int W = S + SHADOW_PAD * 2, H = W;
        int count = W * H;
        float[] mask = new float[count];
        using (var small = new Bitmap(S, S, PixelFormat.Format32bppArgb))
        {
            using (var sg = Graphics.FromImage(small))
            {
                sg.Clear(Color.FromArgb(0, 0, 0, 0));
                sg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                sg.PixelOffsetMode = PixelOffsetMode.HighQuality;
                sg.SmoothingMode = SmoothingMode.AntiAlias;
                sg.DrawImage(sprite, 0, 0, S, S);
            }
            var bd = small.LockBits(new Rectangle(0, 0, S, S), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                int[] px = new int[S * S];
                Marshal.Copy(bd.Scan0, px, 0, S * S);
                for (int y = 0; y < S; y++)
                    for (int x = 0; x < S; x++)
                    {
                        int a = (px[y * S + x] >> 24) & 255;
                        if (a > 0) mask[(y + SHADOW_PAD) * W + x + SHADOW_PAD] = a / 255f;
                    }
            }
            finally { small.UnlockBits(bd); }
        }
        float sigma = glowKey == "strong" ? 9.0f : 8.0f;
        float alpha = glowKey == "strong" ? 0.46f : 0.30f;
        int rad = (int)Math.Ceiling(sigma * 3f);
        float[] kernel = new float[rad * 2 + 1];
        float ksum = 0f;
        for (int i = -rad; i <= rad; i++) { float w = (float)Math.Exp(-(i * i) / (2.0 * sigma * sigma)); kernel[i + rad] = w; ksum += w; }
        for (int i = 0; i < kernel.Length; i++) kernel[i] /= ksum;
        float[] tmp = new float[count];
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++)
            {
                float acc = 0f;
                for (int k = -rad; k <= rad; k++) { int xx = x + k; if (xx < 0 || xx >= W) continue; acc += mask[y * W + xx] * kernel[k + rad]; }
                tmp[y * W + x] = acc;
            }
        var shadow = new Bitmap(W, H, PixelFormat.Format32bppArgb);
        var sd = shadow.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try
        {
            Color body = CompanionBodyColor(colorKey);
            int[] px = new int[count];
            for (int y = 0; y < H; y++)
                for (int x = 0; x < W; x++)
                {
                    float acc = 0f;
                    for (int k = -rad; k <= rad; k++) { int yy = y + k; if (yy < 0 || yy >= H) continue; acc += tmp[yy * W + x] * kernel[k + rad]; }
                    int a = (int)Math.Round(Math.Max(0f, Math.Min(1f, acc * alpha)) * 255f);
                    if (a > 0) px[y * W + x] = (a << 24) | (body.R << 16) | (body.G << 8) | body.B;
                }
            Marshal.Copy(px, 0, sd.Scan0, count);
        }
        finally { shadow.UnlockBits(sd); }
        CompanionShadows[key] = shadow;
        return shadow;
    }

    static void LoadEmoji(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path);
        if (name != "happy" && name != "think" && name != "shy" && name != "idea" && name != "wave" && name != "cheer") return;
        using (var img = Image.FromFile(path))
        {
            Emojis[name] = new Bitmap(img);
        }
    }

    static void LoadIcon(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path);
        string key = null;
        if (name.Contains("等待中")) key = "spin";
        else if (name.Contains("完成勾选")) key = "ok";
        else if (name.Contains("出错提醒")) key = "warn";
        else if (name.Contains("对话气泡")) key = "chat";
        else if (name.Contains("指引手指")) key = "hand";
        if (key == null) return;
        using (var img = Image.FromFile(path))
        {
            Icons[key] = new Bitmap(img);
        }
    }

    /// alpha 二值化（保留 RGB）：阈值 128。
    static Bitmap HardAlpha(Bitmap source)
    {
        int w = source.Width, h = source.Height;
        var dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        var sd = source.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        var dd = dst.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try
        {
            int n = w * h;
            var px = new int[n];
            Marshal.Copy(sd.Scan0, px, 0, n);
            for (int i = 0; i < n; i++)
            {
                int a = (px[i] >> 24) & 0xFF;
                px[i] = a >= 128 ? (px[i] | unchecked((int)0xFF000000)) : 0;
            }
            Marshal.Copy(px, 0, dd.Scan0, n);
        }
        finally { source.UnlockBits(sd); dst.UnlockBits(dd); }
        return dst;
    }

    /// 把图变成深色剪影（用来看作阴影/描边）
    static Bitmap Silhouette(Bitmap source)
    {
        int w = source.Width, h = source.Height;
        var dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        var sd = source.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        var dd = dst.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try
        {
            int n = w * h;
            var px = new int[n];
            Marshal.Copy(sd.Scan0, px, 0, n);
            for (int i = 0; i < n; i++)
            {
                int a = (px[i] >> 24) & 0xFF;
                // v0.44 新提示样式会按各自轮廓重算阴影；用半透明暗影（约等于旧 paw-shadow.png 的 alpha），避免 192px 星宝出现大黑块。
                px[i] = a >= 128 ? unchecked((int)0x9F18181C) : 0;
            }
            Marshal.Copy(px, 0, dd.Scan0, n);
        }
        finally { source.UnlockBits(sd); dst.UnlockBits(dd); }
        return dst;
    }

    // ---------- 生命周期 ----------

    public Overlay()
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        BackColor = Color.Black;
        vs = SystemInformation.VirtualScreen;
        Bounds = vs;
        DoubleBuffered = true;
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
        fontLabel = new Font("Microsoft YaHei UI", 10f, FontStyle.Regular, GraphicsUnit.Point);
        // 气泡文字用 MiSans Medium；字体加载失败就退回微软雅黑。
        fontBubble = bubbleFamily != null
            ? new Font(bubbleFamily, 10.5f, FontStyle.Regular, GraphicsUnit.Point)
            : new Font("Microsoft YaHei UI", 10.5f, FontStyle.Regular, GraphicsUnit.Point);
        var t = new System.Windows.Forms.Timer();
        t.Interval = 16;
        t.Tick += (s, e) => RenderFrame();
        t.Start();
        // v0.20.0：TopMost 只是"同一层里排前排后"。腾讯会议这类也在 topmost 层的窗口
        // 后来激活时会盖住圆团；不抢焦点地每隔 700ms 把自己重新举到 topmost 层最上面。
        var topmostTimer = new System.Windows.Forms.Timer();
        topmostTimer.Interval = 700;
        topmostTimer.Tick += (s, e) => ReassertTopMost();
        topmostTimer.Start();
        LoadCompanionPosition();
        MouseDown += OnOverlayMouseDown;
        MouseMove += OnOverlayMouseMove;
        MouseUp += OnOverlayMouseUp;
        MouseWheel += OnOverlayMouseWheel;
        lookGlow = new LookGlowForm(vs);
    }

    void RebuildBubbleFont()
    {
        try
        {
            float size = 10.5f * cfgFontScale;
            if (fontBubble != null) fontBubble.Dispose();
            fontBubble = bubbleFamily != null
                ? new Font(bubbleFamily, size, FontStyle.Regular, GraphicsUnit.Point)
                : new Font("Microsoft YaHei UI", size, FontStyle.Regular, GraphicsUnit.Point);
        }
        catch { }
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

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        // 不让系统截图/录屏把我们的圆团、气泡、抽屉、看屏光当成屏幕内容。
        ApplyCapturePrivacy();
        int ex = Native.GetWindowLong(Handle, -20);
        Native.SetWindowLong(Handle, -20, ex | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);
        // 全局热键由 设置→小助手设置→全局热键 配置；CONFIG 里会带 hinput/hvoice/hstop。
        ApplyHotkeysFromConfig();
        InstallUserInputHooks();
        InitDrawerWeb();
        stdout.WriteLine("READY");
    }

    void ReassertTopMost()
    {
        if (yieldedToFullscreen) return;
        if (!cfgTopmostReassert) return;
        if (!IsHandleCreated || !Visible) return;
        try
        {
            // SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER
            Native.SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200);
            if (lookGlow != null) lookGlow.ReassertTopMost();
            // InputBar 是独立顶层窗口；主 overlay 每 700ms 重举 topmost 会把它压到下面，
            // 点击就落到主窗口（又去 Activate），于是输入框闪一下、焦点被抢。它可见时
            // 重举完主窗后要把它再举回最上面。
            if (inputBar != null && inputBar.Visible)
                Native.SetWindowPos(inputBar.Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200);
        }
        catch { }
    }

    // ---------- v0.33：全屏让路 / 置顶遮挡 ----------

    static string WindowClassOf(IntPtr h)
    {
        try
        {
            var sb = new StringBuilder(160);
            Native.GetClassName(h, sb, sb.Capacity);
            return sb.ToString();
        }
        catch { return ""; }
    }

    static bool IsShellWindowClass(string cls)
    {
        return cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd";
    }

    static bool IsTopMostWindow(IntPtr h)
    {
        try { return (Native.GetWindowLong(h, -20) & 0x8) != 0; } catch { return false; }
    }

    // 只有“真正占满所在显示器”的外部前台窗（或系统报 D3D/演示全屏）才让路；
    // 最大化但留着任务栏的窗口不算，窗口化的腾讯会议更不算。
    bool IsExternalFullscreenForeground(IntPtr fg)
    {
        if (fg == IntPtr.Zero || fg == Handle || Native.IsChild(Handle, fg)) return false;
        if (!Native.IsWindow(fg) || !Native.IsWindowVisible(fg) || Native.IsIconic(fg)) return false;
        if (IsShellWindowClass(WindowClassOf(fg))) return false;
        Native.RECT r;
        if (!Native.GetWindowRect(fg, out r)) return false;
        if (r.Right - r.Left < 240 || r.Bottom - r.Top < 160) return false;
        IntPtr mon = Native.MonitorFromWindow(fg, 2);
        if (mon == IntPtr.Zero) return false;
        var mi = new Native.MONITORINFO();
        mi.cbSize = Marshal.SizeOf(typeof(Native.MONITORINFO));
        if (!Native.GetMonitorInfo(mon, ref mi)) return false;
        bool covers = r.Left <= mi.rcMonitor.Left + 2 && r.Top <= mi.rcMonitor.Top + 2
            && r.Right >= mi.rcMonitor.Right - 2 && r.Bottom >= mi.rcMonitor.Bottom - 2;
        if (covers) return true;
        try
        {
            int q;
            if (Native.SHQueryUserNotificationState(out q) == 0 && (q == 3 || q == 4)) return true;
        }
        catch { }
        return false;
    }

    RectangleF CompanionHitBox()
    {
        float rad = 64f;
        return new RectangleF(compCx - rad, compCy - rad, rad * 2, rad * 2);
    }

    bool OverlapsCompanion(IntPtr h)
    {
        try
        {
            if (compCx <= 0 || compCy <= 0) return false;
            Native.RECT r;
            if (!Native.GetWindowRect(h, out r)) return false;
            var box = CompanionHitBox();
            return r.Right > box.Left && r.Left < box.Right && r.Bottom > box.Top && r.Top < box.Bottom;
        }
        catch { return false; }
    }

    // 按 z-order 从顶往下数：在我们的窗口之前，是否还有可见的外部窗口压着圆团。
    // 只用于“被遮挡时状态兜底”，不会影响鼠标命中（主窗仍是 click-through）。
    bool IsCompanionCoveredByOtherWindow()
    {
        if (compCx <= 0 || compCy <= 0) return false;
        var box = CompanionHitBox();
        uint myPid = Native.GetCurrentProcessId();
        bool covered = false;
        try
        {
            Native.EnumWindows((h, l) =>
            {
                if (h == Handle) return false;
                try
                {
                    if (!Native.IsWindowVisible(h) || Native.IsIconic(h)) return true;
                    uint pid;
                    Native.GetWindowThreadProcessId(h, out pid);
                    if (pid == myPid) return true;
                    string cls = WindowClassOf(h);
                    if (IsShellWindowClass(cls)) return true;
                    Native.RECT r;
                    if (!Native.GetWindowRect(h, out r)) return true;
                    if (r.Right <= box.Left || r.Left >= box.Right || r.Bottom <= box.Top || r.Top >= box.Bottom) return true;
                    int cloaked = 0;
                    try { if (Native.DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true; } catch { }
                    covered = true;
                    return false;
                }
                catch { return true; }
            }, IntPtr.Zero);
        }
        catch { }
        return covered;
    }

    void SetYieldedToFullscreen(bool yes)
    {
        if (yieldedToFullscreen == yes) return;
        yieldedToFullscreen = yes;
        if (yes)
        {
            // 让路：连抽屉 / 输入条 / 提示条 / 看屏光 / 猫爪都收起来，不跟外部全屏抢。
            drawerOpen = false;
            drawerAnim = 0f;
            drawerRect = RectangleF.Empty;
            drawerCloseRect = RectangleF.Empty;
            chatScrollFromBottom = 0f;
            CloseInputBar();
            HideActionStrip();
            hasCursor = false;
            label = "";
            sayText = "";
            try { if (drawerWeb != null) drawerWeb.Visible = false; } catch { }
            try { if (lookGlow != null && lookGlow.Visible) lookGlow.Visible = false; } catch { }
            SetWindowClickable(false);
        }
        else
        {
            lastTopmostAssist = DateTime.MinValue;
            ReassertTopMost();
        }
    }

    void EnsureTrayIcon()
    {
        if (trayIcon != null) return;
        try
        {
            Icon ic = null;
            if (pawHard != null)
            {
                try
                {
                    using (var bmp = new Bitmap(32, 32))
                    {
                        using (var g = Graphics.FromImage(bmp))
                        {
                            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            g.Clear(Color.Transparent);
                            g.DrawImage(pawHard, 1, 1, 30, 30);
                        }
                        IntPtr hi = bmp.GetHicon();
                        ic = (Icon)Icon.FromHandle(hi).Clone();
                        Native.DestroyIcon(hi);
                    }
                }
                catch { ic = null; }
            }
            trayOwnedIcon = ic ?? SystemIcons.Application;
            trayIcon = new NotifyIcon();
            trayIcon.Icon = trayOwnedIcon;
            trayIcon.Text = "screen-act";
            trayIcon.Visible = false;
        }
        catch { trayIcon = null; }
    }

    // 圆团让路/被其他窗口盖住时，用托盘图标 + 完成气泡保住状态可见性。
    void UpdateTrayFallback(bool need)
    {
        try
        {
            if (!cfgTrayStatus)
            {
                if (trayShown && trayIcon != null) trayIcon.Visible = false;
                trayShown = false;
                return;
            }
            if (!need)
            {
                if (trayShown && trayIcon != null) trayIcon.Visible = false;
                trayShown = false;
                lastTrayBusy = busy;
                lastTrayStatus = "";
                return;
            }
            EnsureTrayIcon();
            if (trayIcon == null) return;
            string status = busy ? "处理中…" : "已完成 / 空闲";
            string text = "screen-act · " + status;
            if (trayIcon.Text != text) trayIcon.Text = text;
            if (!trayShown)
            {
                trayIcon.Visible = true;
                trayShown = true;
                lastTrayBusy = busy; // 首次出现不要误报“完成”
                lastTrayStatus = status;
                return;
            }
            if (lastTrayBusy && !busy)
                trayIcon.ShowBalloonTip(3500, "screen-act", "回复完成（圆团暂时让路中）", ToolTipIcon.Info);
            lastTrayBusy = busy;
            lastTrayStatus = status;
        }
        catch { }
    }

    void MaybeUpdateOcclusionGuard()
    {
        var now = DateTime.Now;
        if (moodFromSay && (sayText.Length == 0 || now >= sayUntil)) { mood = "neutral"; moodFromSay = false; }
        if (now < nextOcclusionCheck) return;
        nextOcclusionCheck = now.AddMilliseconds(220);
        IntPtr fg = IntPtr.Zero;
        bool full = false;
        try { fg = Native.GetForegroundWindow(); full = cfgFullscreenYield && IsExternalFullscreenForeground(fg); } catch { }
        if (full != yieldedToFullscreen) SetYieldedToFullscreen(full);
        bool covered = false;
        if (!yieldedToFullscreen)
        {
            try
            {
                // 前台是 other-app 的 topmost 窗且压住圆团：立刻重举，不等 700ms。
                if (fg != IntPtr.Zero && Native.IsWindow(fg) && Native.IsWindowVisible(fg) && !Native.IsIconic(fg)
                    && fg != Handle && !Native.IsChild(Handle, fg) && IsTopMostWindow(fg) && OverlapsCompanion(fg))
                {
                    if ((now - lastTopmostAssist).TotalMilliseconds >= 150)
                    { lastTopmostAssist = now; ReassertTopMost(); }
                }
                // 不只是前台：任何压在圆团上的外部窗口（按 z-order）都算“被遮挡”。
                covered = IsCompanionCoveredByOtherWindow();
                if (covered && (now - lastTopmostAssist).TotalMilliseconds >= 150)
                { lastTopmostAssist = now; ReassertTopMost(); }
            }
            catch { }
        }
        UpdateTrayFallback(yieldedToFullscreen || covered);
    }

    void ApplyCapturePrivacy()
    {
        uint affinity = cfgShowInCapture ? 0u : 0x11u;
        try { Native.SetWindowDisplayAffinity(Handle, affinity); } catch { }
        try { if (lookGlow != null) lookGlow.SetCaptureVisible(cfgShowInCapture); } catch { }
        try { if (inputBar != null) inputBar.SetCaptureVisible(cfgShowInCapture); } catch { }
    }

    void ApplyHotkeysFromConfig()
    {
        ApplyOneHotkey(HOTKEY_INPUT_ID, cfgHotkeyInput, "对话输入", ref hotkeyOk, ref appliedHotkeyInput);
        ApplyOneHotkey(HOTKEY_VOICE_ID, cfgHotkeyVoice, "语音", ref voiceHotkeyOk, ref appliedHotkeyVoice);
        ApplyOneHotkey(HOTKEY_STOP_ID, cfgHotkeyStop, "停止", ref stopHotkeyOk, ref appliedHotkeyStop);
    }

    void ApplyOneHotkey(int id, string spec, string label, ref bool ok, ref string applied)
    {
        if (spec == applied) return;
        if (ok) { try { Native.UnregisterHotKey(Handle, id); } catch { } }
        ok = false;
        applied = spec;
        if (string.IsNullOrEmpty(spec) || spec == "off") return;
        uint mods, vk;
        if (!TryParseHotkeySpec(spec, out mods, out vk))
        {
            toastText = "热键格式不对：" + spec;
            toastUntil = DateTime.Now.AddSeconds(4);
            stdout.WriteLine("HOTKEY_BAD " + label + " " + spec);
            return;
        }
        int err = 0;
        try { ok = Native.RegisterHotKey(Handle, id, mods, vk); err = ok ? 0 : Marshal.GetLastWin32Error(); } catch { ok = false; err = Marshal.GetLastWin32Error(); }
        if (!ok)
        {
            string reason = err == 1409 ? "被其他程序占用" : (err != 0 ? "注册失败（Win32 " + err + "）" : "注册失败");
            toastText = "热键 " + spec + "（" + label + "）" + reason + "；请换一个组合键，或关闭占用它的程序";
            toastUntil = DateTime.Now.AddSeconds(4);
            stdout.WriteLine("HOTKEY_FAIL " + label + " " + spec + " " + err);
        }
        else
        {
            stdout.WriteLine("HOTKEY_OK " + label + " " + spec);
        }
    }

    static bool TryParseHotkeySpec(string spec, out uint mods, out uint vk)
    {
        mods = 0x4000; vk = 0;
        if (string.IsNullOrEmpty(spec) || spec == "off") return false;
        string[] parts = spec.Split('+');
        if (parts.Length < 2) return false;
        for (int i = 0; i < parts.Length - 1; i++)
        {
            string m = parts[i].Trim().ToLowerInvariant();
            if (m == "ctrl" || m == "control") mods |= 0x0002;
            else if (m == "alt") mods |= 0x0001;
            else if (m == "shift") mods |= 0x0004;
            else if (m == "win" || m == "super") mods |= 0x0008;
            else return false;
        }
        if ((mods & 0x000F) == 0) return false;
        string key = parts[parts.Length - 1].Trim().ToUpperInvariant();
        if (key.Length == 1)
        {
            char ch = key[0];
            if ((ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9')) vk = (uint)ch;
            else return false;
        }
        else
        {
            int fn;
            if (key.Length >= 2 && key[0] == 'F' && int.TryParse(key.Substring(1), out fn) && fn >= 1 && fn <= 12)
                vk = (uint)(0x70 + fn - 1);
            else
            {
                switch (key)
                {
                    case "SPACE": vk = 0x20; break;
                    case "TAB": vk = 0x09; break;
                    case "ENTER": vk = 0x0D; break;
                    case "ESC": case "ESCAPE": vk = 0x1B; break;
                    case "BACKSPACE": vk = 0x08; break;
                    case "DELETE": vk = 0x2E; break;
                    case "INSERT": vk = 0x2D; break;
                    case "HOME": vk = 0x24; break;
                    case "END": vk = 0x23; break;
                    case "PAGEUP": vk = 0x21; break;
                    case "PAGEDOWN": vk = 0x22; break;
                    case "UP": vk = 0x26; break;
                    case "DOWN": vk = 0x28; break;
                    case "LEFT": vk = 0x25; break;
                    case "RIGHT": vk = 0x27; break;
                    default: return false;
                }
            }
        }
        return vk != 0;
    }

    void InitDrawerWeb()
    {
        try
        {
            drawerWeb = new Microsoft.Web.WebView2.WinForms.WebView2();
            drawerWeb.Visible = false;
            drawerWeb.AllowExternalDrop = false;
            drawerWeb.DefaultBackgroundColor = Color.White;
            drawerWeb.CoreWebView2InitializationCompleted += (s, e) =>
            {
                try
                {
                    if (!e.IsSuccess || drawerWeb == null || drawerWeb.CoreWebView2 == null)
                    {
                        try { stdout.WriteLine("DRAWERWEB_FAIL " + (e.InitializationException != null ? e.InitializationException.GetType().Name : "init")); } catch { }
                        return;
                    }
                    var core = drawerWeb.CoreWebView2;
                    try { core.Settings.AreDevToolsEnabled = false; } catch { }
                    try { core.Settings.IsStatusBarEnabled = false; } catch { }
                    core.WebMessageReceived += (ws, we) =>
                    {
                        try
                        {
                            string msg = we.TryGetWebMessageAsString();
                            if (string.IsNullOrEmpty(msg)) return;
                            if (msg.StartsWith("submit|", StringComparison.Ordinal))
                                stdout.WriteLine("SUBMIT " + msg.Substring(7));
                            else if (msg == "stop") stdout.WriteLine("STOP");
                            else if (msg == "close") { drawerOpen = false; chatScrollFromBottom = 0f; CloseInputBar(); }
                            else if (msg == "new") stdout.WriteLine("NEW_CONVERSATION");
                            else if (msg.StartsWith("switch|", StringComparison.Ordinal)) stdout.WriteLine("SWITCH " + msg.Substring(7));
                            else if (msg == "voice") stdout.WriteLine("VOICE_TOGGLE");
                            else if (msg == "speechstop") stdout.WriteLine("STOP_SPEECH");
                            else if (msg == "focus") FocusDrawerForInput();
                            else if (msg.StartsWith("perm|", StringComparison.Ordinal)) stdout.WriteLine("PERMISSION " + msg.Substring(5));
                            else if (msg.StartsWith("action|", StringComparison.Ordinal)) stdout.WriteLine("CHAT_ACTION " + msg.Substring(7));
                        }
                        catch { }
                    };
                    core.NavigationCompleted += (ns, ne) =>
                    {
                        if (!ne.IsSuccess) return;
                        drawerWebPageLoaded = true;
                        drawerWebReady = true;
                        foreach (var asset in chatAssets)
                        {
                            try { core.PostWebMessageAsString("ASSET\t" + asset.Key + "\t" + asset.Value); } catch { }
                        }
                        if (!string.IsNullOrEmpty(pendingDrawerJson))
                        {
                            try { core.PostWebMessageAsJson(pendingDrawerJson); } catch { }
                        }
                    };
                    if (!File.Exists(Path.Combine(assetsDir, "drawer.html"))) return;
                    core.SetVirtualHostNameToFolderMapping("screenact.local", assetsDir,
                        Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind.Allow);
                    core.Navigate("https://screenact.local/drawer.html?t=" + DateTime.Now.Ticks);
                }
                catch (Exception ex)
                {
                    try { stdout.WriteLine("DRAWERWEB_FAIL " + ex.GetType().Name); } catch { }
                }
            };
            Controls.Add(drawerWeb);
            drawerWeb.EnsureCoreWebView2Async(null);
        }
        catch (Exception ex)
        {
            drawerWeb = null;
            try { stdout.WriteLine("DRAWERWEB_FAIL " + ex.GetType().Name); } catch { }
        }
    }

    // v0.34：抽屉是 WS_EX_NOACTIVATE 的浮窗，点击子 WebView 不会自动让本进程拿到键盘焦点。
    // 用户点中输入框时由 JS 主动请求；这里把窗口带到前台，随后 click 的默认聚焦就能真正收键盘。
    void FocusDrawerForInput()
    {
        try
        {
            if (!IsHandleCreated) return;
            Native.SetForegroundWindow(Handle);
            try { if (drawerWeb != null) drawerWeb.Focus(); } catch { }
        }
        catch { }
    }

    void SyncDrawerWeb()
    {
        if (drawerWeb == null) return;
        try
        {
            bool show = drawerAnim > 0.05f && drawerRect.Width > 0.5f;
            if (!show)
            {
                if (drawerWeb.Visible) drawerWeb.Visible = false;
                return;
            }
            int x = (int)Math.Round(drawerRect.X - vs.Left);
            int y = (int)Math.Round(drawerRect.Y - vs.Top);
            int w = Math.Max(80, (int)Math.Round(drawerRect.Width));
            int h = Math.Max(80, (int)Math.Round(drawerRect.Height));
            Rectangle want = new Rectangle(x, y, w, h);
            if (drawerWeb.Bounds != want)
            {
                drawerWeb.Bounds = want;
                try
                {
                    using (GraphicsPath path = RoundRect(0, 0, w, h, 30f))
                        drawerWeb.Region = new Region(path);
                }
                catch { }
            }
            if (!drawerWeb.Visible) drawerWeb.Visible = true;
        }
        catch { }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (hotkeyOk) { try { Native.UnregisterHotKey(Handle, HOTKEY_INPUT_ID); } catch { } hotkeyOk = false; }
        if (stopHotkeyOk) { try { Native.UnregisterHotKey(Handle, HOTKEY_STOP_ID); } catch { } stopHotkeyOk = false; }
        if (voiceHotkeyOk) { try { Native.UnregisterHotKey(Handle, HOTKEY_VOICE_ID); } catch { } voiceHotkeyOk = false; }
        try { if (lookGlow != null) lookGlow.Close(); } catch { }
        try { if (drawerWeb != null) drawerWeb.Dispose(); } catch { }
        base.OnFormClosed(e);
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_HOTKEY && m.WParam.ToInt32() == HOTKEY_INPUT_ID)
        {
            OpenInputBar();
            return;
        }
        if (m.Msg == WM_HOTKEY && m.WParam.ToInt32() == HOTKEY_STOP_ID)
        {
            HideActionStrip();
            stdout.WriteLine("STOP");
            return;
        }
        if (m.Msg == WM_HOTKEY && m.WParam.ToInt32() == HOTKEY_VOICE_ID)
        {
            stdout.WriteLine("VC_TOGGLE");
            return;
        }
        base.WndProc(ref m);
    }

    void OpenInputBar()
    {
        try
        {
            if (drawerOpen && drawerWebReady && drawerWebPageLoaded && drawerWeb != null)
            {
                Native.SetForegroundWindow(Handle);
                drawerWeb.Focus();
                try { drawerWeb.CoreWebView2.ExecuteScriptAsync("window.saDrawer && window.saDrawer.focusInput()"); } catch { }
                return;
            }
            if (inputBar == null)
            {
                var family = bubbleFamily ?? FontFamily.GenericSansSerif;
                inputBar = new InputBar(family, cfgFontScale);
                inputBar.SetCaptureVisible(cfgShowInCapture);
                inputBar.Submitted += (text) =>
                {
                    try
                    {
                        var b64 = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(text));
                        stdout.WriteLine("SUBMIT " + b64);
                    }
                    catch { }
                    CloseInputBar();
                };
                inputBar.Cancelled += () => CloseInputBar();
                inputBar.Dismissed += () => { try { inputBar.Hide(); } catch { } };
            }
            if (inputBar.Visible) { inputBar.Activate(); inputBar.FocusBox(); return; }
            var wa = Screen.PrimaryScreen.WorkingArea;
            prevForeground = Native.GetForegroundWindow();
            if (compCx <= 0 || compCy <= 0) { compCx = wa.Right - 86; compCy = wa.Bottom - 170; }
            PlaceInputBar(wa);
            inputBar.Show();
            inputBar.Activate();
            inputBar.FocusBox();
        }
        catch { }
    }

    // 输入条以圆团为锚：在圆团上方居中；顶部没空间就翻到下面。拖动时跟着走。
    void PlaceInputBar(Rectangle wa)
    {
        if (inputBar == null) return;
        if (drawerOpen && drawerRect.Width > 0)
        {
            // 抽屉里的「说点什么…」就是它的输入框：不再在圆团旁另冒一只输入气泡。
            inputBar.SetDrawerMode(true);
            int dw = Math.Max(260, (int)drawerRect.Width - 32);
            int dx = (int)drawerRect.X + 16;
            int dy = (int)drawerRect.Bottom - FOOT_H + 8;
            var db = new Rectangle(dx, dy, dw, 38);
            if (inputBar.Bounds != db) inputBar.Bounds = db;
            return;
        }
        inputBar.SetDrawerMode(false);
        int w = inputBar.Width, h = inputBar.Height;
        int x = (int)Math.Round(compCx - w / 2f);
        int y = (int)Math.Round(compCy - CSize / 2f - 14f - h);
        if (y < wa.Top + 10) y = (int)Math.Round(compCy + CSize / 2f + 14f);
        x = Math.Max(wa.Left + 10, Math.Min(x, wa.Right - w - 10));
        y = Math.Max(wa.Top + 10, Math.Min(y, wa.Bottom - h - 10));
        if (inputBar.Location.X != x || inputBar.Location.Y != y) inputBar.Location = new Point(x, y);
    }

    const int FOOT_H = 52;

    void CloseInputBar()
    {
        try
        {
            if (inputBar != null) inputBar.Hide();
            if (prevForeground != IntPtr.Zero && Native.IsWindow(prevForeground))
                Native.SetForegroundWindow(prevForeground);
        }
        catch { }
    }

    void ShowActionStrip()
    {
        try
        {
            if (actionStrip == null)
            {
                actionStrip = new ActionStrip(bubbleFamily ?? FontFamily.GenericSansSerif);
                actionStrip.TalkRequested += () =>
                {
                    HideActionStrip();
                    OpenInputBar();
                };
                actionStrip.StopRequested += () =>
                {
                    HideActionStrip();
                    stdout.WriteLine("STOP");
                };
            }
            if (actionStrip.Visible) return;
            var wa = Screen.PrimaryScreen.WorkingArea;
            actionStrip.SetBusy(busy, busyQueue);
            int x = (int)(compCx - CSize / 2f - 14 - actionStrip.Width);
            int y = (int)(compCy - actionStrip.Height / 2f);
            if (x < wa.Left + 8) x = wa.Left + 8;
            actionStrip.Location = new Point(x, y);
            actionStrip.Show();
            actionStrip.TopMost = true;
            actionStrip.BringToFront();
        }
        catch { }
    }

    void HideActionStrip()
    {
        try { if (actionStrip != null && actionStrip.Visible) actionStrip.Hide(); } catch { }
    }

    public void Command(string line)
    {
        try { BeginInvoke(new Action(() => { Apply(line); Invalidate(); })); }
        catch { }
    }

    void Apply(string line)
    {
        int sp = line.IndexOf(' ');
        string cmd = (sp < 0 ? line : line.Substring(0, sp)).ToUpperInvariant();
        string arg = sp < 0 ? "" : line.Substring(sp + 1).Trim();

        switch (cmd)
        {
            case "CONFIG":
                {
                    foreach (var tok in arg.Split(' '))
                    {
                        int eq = tok.IndexOf('=');
                        if (eq <= 0) continue;
                        string k = tok.Substring(0, eq), v = tok.Substring(eq + 1);
                        if (k == "show") { companionVisible = v == "1"; if (!companionVisible) sayText = ""; }
                        else if (k == "glow") { if (v == "off" || v == "soft" || v == "strong") cfgGlow = v; }
                        else if (k == "color") { if (v == "original" || v == "ocean" || v == "lavender" || v == "peach" || v == "amber" || v == "sakura" || v == "cloud" || v == "mint" || v == "butter" || v == "cocoa") cfgCompanionColor = v; }
                        else if (k == "shape") { if (v == "blob" || v == "star" || v == "cloud" || v == "cat" || v == "ghost" || v == "pig") cfgCompanionShape = v; }
                        else if (k == "reduce") cfgReduceMotion = v == "1";
                        else if (k == "font")
                        {
                            float sc;
                            if (float.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out sc))
                            {
                                float ns = Math.Max(1f, Math.Min(1.3f, sc / 100f));
                                if (Math.Abs(ns - cfgFontScale) > 0.001f)
                                {
                                    cfgFontScale = ns;
                                    RebuildBubbleFont();
                                }
                            }
                        }
                        else if (k == "showincap") cfgShowInCapture = v == "1";
                        else if (k == "fullscreen") cfgFullscreenYield = v == "1";
                        else if (k == "topmost") cfgTopmostReassert = v == "1";
                        else if (k == "tray") cfgTrayStatus = v == "1";
                        else if (k == "lookglow") cfgLookGlow = v == "1";
                        else if (k == "pawstyle") cfgPawStyle = v;
                        else if (k == "csize") { float cs; if (float.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out cs)) cfgCompanionScale = Math.Max(0.7f, Math.Min(1.4f, cs)); }
                        else if (k == "bubblemat") cfgBubbleMaterial = v;
                        else if (k == "bubblealpha") { int ba; if (int.TryParse(v, out ba)) cfgBubbleOpacity = Math.Max(40, Math.Min(100, ba)); }
                        else if (k == "looktheme") cfgLookGlowTheme = v;
                        else if (k == "lookwidth") cfgLookGlowWidth = v;
                        else if (k == "lookspeed") cfgLookGlowSpeed = v;
                        else if (k == "lookpower") cfgLookGlowStrength = v;
                        else if (k == "hinput" || k == "hvoice" || k == "hstop")
                        {
                            string hs = Uri.UnescapeDataString(v ?? "");
                            if (hs.Length == 0) hs = "off";
                            if (k == "hinput") cfgHotkeyInput = hs;
                            else if (k == "hvoice") cfgHotkeyVoice = hs;
                            else cfgHotkeyStop = hs;
                        }
                    }
                    ApplyCapturePrivacy();
                    ApplyHotkeysFromConfig();
                    ApplyPawStyle();
                    if (lookGlow != null) { lookGlow.SetTheme(cfgLookGlowTheme); lookGlow.SetAppearance(cfgLookGlowWidth, cfgLookGlowSpeed, cfgLookGlowStrength); }
                    if (!cfgLookGlow && lookGlow != null) lookGlow.StopOcr();
                    if (cfgTopmostReassert) ReassertTopMost();
                    return;
                }
            case "RESET_POSITION":
                {
                    var wa = Screen.PrimaryScreen.WorkingArea;
                    compCx = wa.Right - 86; compCy = wa.Bottom - 170;
                    glideVelX = 0; glideVelY = 0; dragging = false; settling = false; pressedOnCompanion = false;
                    SaveCompanionPosition();
                    toastText = "回到右下角啦";
                    toastUntil = DateTime.Now.AddSeconds(2);
                    return;
                }
            case "QUIT":
                stdout.WriteLine("BYE");
                Close();
                return;
            case "LOOK":
                {
                    if (!cfgLookGlow) { if (lookGlow != null) lookGlow.StopOcr(); return; }
                    var p = arg.Split(new[] { ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
                    string lookMode = p.Length >= 1 ? p[0].ToUpperInvariant() : "";
                    if (lookMode == "OCR" || lookMode == "NATIVE" || lookMode == "HINT" || lookMode == "TAKEOVER")
                    {
                        int ms = 0;
                        if (p.Length >= 2) int.TryParse(p[1], out ms);
                        if (lookGlow != null)
                        {
                            if (ms > 0) lookGlow.ShowLook(lookMode.ToLowerInvariant(), ms);
                            else lookGlow.StopOcr();
                        }
                    }
                    return;
                }
            case "CHATBEGIN":
                chatBuild = new List<ChatLine>();
                return;
            case "CHATTITLE":
                chatTitle = DecodeB64(arg);
                return;
            case "CHATMSG":
                {
                    if (chatBuild == null) chatBuild = new List<ChatLine>();
                    int sp2 = arg.IndexOf(' ');
                    if (sp2 <= 0) return;
                    string role = arg.Substring(0, sp2).Trim();
                    string[] bits = arg.Substring(sp2 + 1).Trim().Split('|');
                    string text = DecodeB64(bits[0]);
                    string detail = bits.Length > 1 ? DecodeB64(bits[1]) : "";
                    string key = bits.Length > 2 ? DecodeB64(bits[2]) : "";
                    if (text.Length > 0) chatBuild.Add(new ChatLine { Role = role, Text = text, Detail = detail, Key = key });
                    return;
                }
            case "CHATEND":
                if (chatBuild != null)
                {
                    chatItems = chatBuild;
                    chatBuild = null;
                    chatLayoutDirty = true;
                }
                return;
            case "CHATJSON":
                pendingDrawerJson = DecodeB64(arg);
                if (drawerWebReady && drawerWebPageLoaded)
                {
                    try { drawerWeb.CoreWebView2.PostWebMessageAsJson(pendingDrawerJson); } catch { }
                }
                return;
            case "CHATASSET":
                {
                    int assetSplit = arg.IndexOf(' ');
                    if (assetSplit <= 0) return;
                    string assetId = DecodeB64(arg.Substring(0, assetSplit));
                    string assetSrc = DecodeB64(arg.Substring(assetSplit + 1));
                    if (assetId.Length == 0 || assetSrc.Length == 0) return;
                    chatAssets[assetId] = assetSrc;
                    if (drawerWebReady && drawerWebPageLoaded)
                    {
                        try { drawerWeb.CoreWebView2.PostWebMessageAsString("ASSET\t" + assetId + "\t" + assetSrc); } catch { }
                    }
                    return;
                }
            case "VOICELEVEL":
                {
                    int lv = 0;
                    if (int.TryParse(arg, out lv) && drawerWebReady && drawerWebPageLoaded)
                    {
                        if (lv < 0) lv = 0; if (lv > 100) lv = 100;
                        try { drawerWeb.CoreWebView2.PostWebMessageAsJson("{\"type\":\"voicelevel\",\"value\":" + lv + "}"); } catch { }
                    }
                    return;
                }
            case "KWS":
                {
                    int spk = arg.IndexOf(' ');
                    kwsReady = arg.StartsWith("1", StringComparison.Ordinal);
                    kwsKeyword = spk >= 0 ? arg.Substring(spk + 1).Trim() : "";
                    return;
                }
            case "DRAWERBG":
                drawerBgTheme = arg.Trim().ToLowerInvariant();
                return;
            case "DRAWER":
                {
                    string v = arg.Trim().ToLowerInvariant();
                    if (v == "toggle") drawerOpen = !drawerOpen;
                    else drawerOpen = v == "1" || v == "open";
                    if (!drawerOpen) { chatScrollFromBottom = 0; CloseInputBar(); }
                    else suppressBubbleUntil = DateTime.Now.AddSeconds(2);
                    return;
                }
            case "VOICE":
                voiceUiState = arg.Trim().ToLowerInvariant();
                return;
            case "CLEAR":
                hasCursor = false; label = ""; statusText = ""; sayText = ""; sayEmoji = ""; rippleStart = DateTime.MinValue;
                if (lookGlow != null) lookGlow.StopHint();
                if (lookGlow != null) lookGlow.StopOcr();
                return;
            case "TOAST":
                toastText = arg;
                toastUntil = DateTime.Now.AddMilliseconds(Math.Max(1800, Math.Min(6000, toastText.Length * 110 + 1500)));
                return;
            case "BUSY":
                {
                    var p = arg.Split('|');
                    bool nb = p.Length > 0 && p[0].Trim() == "1";
                    int q = 0;
                    if (p.Length > 1) int.TryParse(p[1], out q);
                    busy = nb;
                    busyQueue = Math.Max(0, q);
                    if (actionStrip != null) actionStrip.SetBusy(busy, busyQueue);
                    return;
                }
            case "HIDE":
                companionVisible = false; sayText = ""; HideActionStrip(); return;
            case "SHOW":
                companionVisible = true; return;
            case "POINTHOLD":
                {
                    var p = arg.Split(new[] { ' ' }, 4, StringSplitOptions.RemoveEmptyEntries);
                    if (p.Length < 3) return;
                    int hold; float x, y;
                    if (!int.TryParse(p[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out hold)) return;
                    if (!float.TryParse(p[1], NumberStyles.Float, CultureInfo.InvariantCulture, out x)) return;
                    if (!float.TryParse(p[2], NumberStyles.Float, CultureInfo.InvariantCulture, out y)) return;
                    if (!hasCursor) { curX = compCx; curY = compCy; }
                    fromX = curX; fromY = curY;
                    tgtX = x; tgtY = y;
                    animStart = DateTime.Now;
                    ripX = x; ripY = y; rippleStart = DateTime.MinValue; rippleAfterArrive = true;
                    label = p.Length > 3 ? p[3] : "";
                    labelStart = DateTime.Now;
                    labelLife = TimeSpan.FromMilliseconds(Math.Max(500, Math.Min(60000, hold)));
                    hintForeground = Native.GetForegroundWindow();
                    hasCursor = true;
                    return;
                }
            case "POINT":
                {
                    var p = arg.Split(new[] { ' ' }, 3, StringSplitOptions.RemoveEmptyEntries);
                    if (p.Length < 2) return;
                    float x, y;
                    if (!float.TryParse(p[0], NumberStyles.Float, CultureInfo.InvariantCulture, out x)) return;
                    if (!float.TryParse(p[1], NumberStyles.Float, CultureInfo.InvariantCulture, out y)) return;
                    if (!hasCursor) { curX = compCx; curY = compCy; }
                    fromX = curX; fromY = curY;
                    tgtX = x; tgtY = y;
                    animStart = DateTime.Now;
                    ripX = x; ripY = y; rippleStart = DateTime.MinValue; rippleAfterArrive = true;
                    label = p.Length > 2 ? p[2] : "";
                    labelStart = DateTime.Now;
                    labelLife = TimeSpan.FromMilliseconds(1500);
                    hintForeground = Native.GetForegroundWindow();
                    hasCursor = true;
                    return;
                }
            case "RIPPLE":
                {
                    var p = arg.Split(new[] { ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
                    float x, y;
                    if (p.Length >= 2 &&
                        float.TryParse(p[0], NumberStyles.Float, CultureInfo.InvariantCulture, out x) &&
                        float.TryParse(p[1], NumberStyles.Float, CultureInfo.InvariantCulture, out y))
                    { ripX = x; ripY = y; rippleStart = DateTime.Now; }
                    return;
                }
            case "STATUS":
                {
                    if (arg.Length == 0) { statusText = ""; return; }
                    var seg = arg.Split(new[] { '|' }, 2);
                    if (seg.Length == 2) { statusIcon = seg[0].Trim().ToLowerInvariant(); statusText = seg[1].Trim(); }
                    else { statusIcon = "spin"; statusText = arg; }
                    statusUntil = DateTime.Now.AddSeconds(30);
                    return;
                }
            case "SAY":
                {
                    if (arg.Length == 0) { sayText = ""; return; }
                    var seg = arg.Split(new[] { '|' }, 3);
                    if (seg.Length == 3)
                    {
                        var m = seg[0].Trim().ToLowerInvariant();
                        if (BlobMoods.ContainsKey(m)) { mood = m; moodFromSay = true; }
                        sayEmoji = seg[1].Trim().ToLowerInvariant();
                        sayText = seg[2].Trim();
                    }
                    else { sayText = arg; }
                    sayUntil = DateTime.Now.AddMilliseconds(Math.Max(2600, Math.Min(9000, sayText.Length * 150 + 2000)));
                    return;
                }
            case "MOOD":
                {
                    var m = arg.Trim().ToLowerInvariant();
                    if (BlobMoods.ContainsKey(m)) { mood = m; moodFromSay = false; }
                    return;
                }
            case "COMPANION":
                {
                    var p = arg.Split(new[] { ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
                    float x, y;
                    if (p.Length >= 2 &&
                        float.TryParse(p[0], NumberStyles.Float, CultureInfo.InvariantCulture, out x) &&
                        float.TryParse(p[1], NumberStyles.Float, CultureInfo.InvariantCulture, out y))
                    { compCx = x; compCy = y; companionVisible = true; }
                    return;
                }
        }
    }

    // ---------- 绘制 ----------

    protected override void OnPaintBackground(PaintEventArgs e) { }

    void EnsureFrameBuffer()
    {
        int w = Math.Max(1, vs.Width), h = Math.Max(1, vs.Height);
        if (frameBuffer != null && frameBuffer.Width == w && frameBuffer.Height == h && layeredDib != IntPtr.Zero) return;
        if (frameBuffer != null) { frameBuffer.Dispose(); frameBuffer = null; }
        if (layeredDib != IntPtr.Zero) { Native.DeleteObject(layeredDib); layeredDib = IntPtr.Zero; }
        if (layeredDc != IntPtr.Zero) { Native.DeleteDC(layeredDc); layeredDc = IntPtr.Zero; }
        layeredBits = IntPtr.Zero;
        frameBuffer = new Bitmap(w, h, PixelFormat.Format32bppPArgb);
        IntPtr screenDc = Native.GetDC(IntPtr.Zero);
        try
        {
            layeredDc = Native.CreateCompatibleDC(screenDc);
            var bi = new Native.BITMAPINFOHEADER
            {
                biSize = (uint)Marshal.SizeOf(typeof(Native.BITMAPINFOHEADER)), biWidth = w, biHeight = -h,
                biPlanes = 1, biBitCount = 32, biCompression = 0
            };
            layeredDib = Native.CreateDIBSection(screenDc, ref bi, 0, out layeredBits, IntPtr.Zero, 0);
            if (layeredDib == IntPtr.Zero || layeredBits == IntPtr.Zero) throw new Exception("CreateDIBSection failed: " + Marshal.GetLastWin32Error());
            Native.SelectObject(layeredDc, layeredDib);
            layeredWidth = w; layeredHeight = h;
        }
        finally { if (screenDc != IntPtr.Zero) Native.ReleaseDC(IntPtr.Zero, screenDc); }
    }

    void PresentFrame()
    {
        if (frameBuffer == null || layeredBits == IntPtr.Zero) return;
        int w = frameBuffer.Width, h = frameBuffer.Height;
        var bd = frameBuffer.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
        try { Native.memcpy(layeredBits, bd.Scan0, (UIntPtr)(w * h * 4)); }
        finally { frameBuffer.UnlockBits(bd); }
        IntPtr screenDc = Native.GetDC(IntPtr.Zero);
        try
        {
            var dst = new Native.POINT(); dst.X = Bounds.X; dst.Y = Bounds.Y;
            var src = new Native.POINT(); src.X = 0; src.Y = 0;
            var size = new Native.SIZE(); size.Cx = w; size.Cy = h;
            var blend = new Native.BLENDFUNCTION(); blend.BlendOp = 0; blend.BlendFlags = 0; blend.SourceConstantAlpha = 255; blend.AlphaFormat = 1;
            Native.UpdateLayeredWindow(Handle, screenDc, ref dst, ref size, layeredDc, ref src, 0, ref blend, 2);
        }
        finally { if (screenDc != IntPtr.Zero) Native.ReleaseDC(IntPtr.Zero, screenDc); }
    }

    void RenderFrame()
    {
        try
        {
            MaybeUpdateOcclusionGuard();
            ReportInputIdle();
            EnsureFrameBuffer();
            using (var g = Graphics.FromImage(frameBuffer))
            {
                g.Clear(Color.FromArgb(0, 0, 0, 0));
                if (!yieldedToFullscreen) PaintContent(g);
            }
            PresentFrame();
            if (yieldedToFullscreen) SetWindowClickable(false);
        }
        catch { }
    }

    // v0.33：给宿主提供“用户最近一次输入过了多久”。宿主在 cua_run_code 前据此让路。
    void ReportInputIdle()
    {
        var now = DateTime.Now;
        if (now < nextIdleReport) return;
        nextIdleReport = now.AddMilliseconds(200);
        try
        {
            if (userHooksInstalled)
            {
                uint realIdle = unchecked((uint)Environment.TickCount - (uint)lastRealUserInputTick);
                stdout.WriteLine("INPUT_IDLE " + realIdle);
                return;
            }
            var li = new Native.LASTINPUTINFO();
            li.cbSize = (uint)Marshal.SizeOf(typeof(Native.LASTINPUTINFO));
            if (!Native.GetLastInputInfo(ref li)) return;
            uint idle = unchecked((uint)Environment.TickCount - li.dwTime);
            stdout.WriteLine("INPUT_IDLE " + idle);
        }
        catch { }
    }

    // 只把“非注入”的鼠标/键盘算作用户输入：CUA 自己的 SendInput 会带 INJECTED 标志，不能误伤。
    void InstallUserInputHooks()
    {
        if (userHooksInstalled) return;
        try
        {
            mouseHookProc = MouseHookCallback;
            keyboardHookProc = KeyboardHookCallback;
            IntPtr mod = Native.GetModuleHandle(null);
            mouseHook = Native.SetWindowsHookEx(14, mouseHookProc, mod, 0);      // WH_MOUSE_LL
            keyboardHook = Native.SetWindowsHookEx(13, keyboardHookProc, mod, 0); // WH_KEYBOARD_LL
            userHooksInstalled = mouseHook != IntPtr.Zero || keyboardHook != IntPtr.Zero;
            lastRealUserInputTick = Environment.TickCount;
        }
        catch { userHooksInstalled = false; }
    }

    IntPtr MouseHookCallback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            try
            {
                var info = (Native.MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(Native.MSLLHOOKSTRUCT));
                if ((info.flags & 0x3) == 0) lastRealUserInputTick = Environment.TickCount;
            }
            catch { }
        }
        return Native.CallNextHookEx(IntPtr.Zero, nCode, wParam, lParam);
    }

    IntPtr KeyboardHookCallback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            try
            {
                var info = (Native.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(Native.KBDLLHOOKSTRUCT));
                if ((info.flags & 0x12) == 0) lastRealUserInputTick = Environment.TickCount;
            }
            catch { }
        }
        return Native.CallNextHookEx(IntPtr.Zero, nCode, wParam, lParam);
    }

    protected override void OnPaint(PaintEventArgs e) { RenderFrame(); }

    void PaintContent(Graphics g)
    {
        var now = DateTime.Now;
        var wa = Screen.PrimaryScreen.WorkingArea;
        if (compCx <= 0 || compCy <= 0) { compCx = wa.Right - 86; compCy = wa.Bottom - 170; }

        // ---- 拖动/惯性：圆团用弹簧追鼠标，松手后带一点减速滑行 ----
        float dt = lastPaintTicks > 0 ? (float)Math.Min(0.05, (now.Ticks - lastPaintTicks) / 10000000.0) : 0.016f;
        if (dt <= 0) dt = 0.016f;
        lastPaintTicks = now.Ticks;
        float beforeX = compCx, beforeY = compCy;
        if (dragging || settling)
        {
            float k = 1f - (float)Math.Exp(-dt / 0.06);
            compCx += (dragTargetX - compCx) * k;
            compCy += (dragTargetY - compCy) * k;
            if (dragging)
            {
                dragVelX = (compCx - beforeX) / dt;
                dragVelY = (compCy - beforeY) / dt;
            }
            else if (Math.Abs(dragTargetX - compCx) + Math.Abs(dragTargetY - compCy) < 0.8f)
            {
                compCx = dragTargetX; compCy = dragTargetY;
                settling = false; bounceAt = now;
                SaveCompanionPosition();
            }
        }
        else if (glideVelX != 0 || glideVelY != 0)
        {
            compCx += glideVelX * dt;
            compCy += glideVelY * dt;
            float decay = (float)Math.Exp(-dt / 0.08);
            glideVelX *= decay; glideVelY *= decay;
            if (Math.Sqrt(glideVelX * glideVelX + glideVelY * glideVelY) < 12)
            { glideVelX = 0; glideVelY = 0; }
        }
        compCx = Math.Max(wa.Left + CSize / 2 + 12, Math.Min(wa.Right - CSize / 2 - 12, compCx));
        compCy = Math.Max(wa.Top + CSize / 2 + 12, Math.Min(wa.Bottom - CSize / 2 - 12, compCy));
        if (inputBar != null && inputBar.Visible) PlaceInputBar(wa);

        bobLevel += ((dragging ? 0f : 1f) - bobLevel) * Math.Min(1f, dt * 10f);
        float bob = cfgReduceMotion ? 0f : (float)Math.Sin(now.Ticks / 10000000.0 * 2 * Math.PI / 3.0) * 2.0f * bobLevel;

        // ---- hover 意图：先等 180ms；鼠标在气泡里也算 hover ----
        Native.POINT mp = new Native.POINT();
        bool gotMouse = Native.GetCursorPos(out mp);
        bool hoveringCompanion = false;
        if (gotMouse && companionVisible)
        {
            double dx = mp.X - compCx, dy = mp.Y - compCy;
            hoveringCompanion = dx * dx + dy * dy < 60 * 60;
        }
        bool insideBubble = bubbleRect.Width > 0 && gotMouse && bubbleRect.Contains(mp.X, mp.Y);
        bool overChip = bubbleChipRect.Width > 0 && gotMouse && bubbleChipRect.Contains(mp.X, mp.Y);
        chipHoverLevel += (((overChip && !cfgReduceMotion) ? 1f : 0f) - chipHoverLevel) * Math.Min(1f, dt * 18f);
        bool insideHoverArea = hoveringCompanion || insideBubble;
        if (insideHoverArea)
        {
            if (hoverArmAt == DateTime.MinValue) hoverArmAt = now;
            hoverLastInside = now;
        }
        else if (hoverLastInside != DateTime.MinValue && (now - hoverLastInside).TotalMilliseconds > 150)
        {
            hoverArmAt = DateTime.MinValue;
            hoverLastInside = DateTime.MinValue;
        }
        bool hoverReady = hoverArmAt != DateTime.MinValue && (now - hoverArmAt).TotalMilliseconds >= 180;
        hoverScale += ((hoveringCompanion && !dragging && !cfgReduceMotion ? 1.03f : 1f) - hoverScale) * Math.Min(1f, dt * 14f);

        // ---- 同一时刻只挑一只气泡：toast > say > 手动 status > 自动 busy > hover ----
        string kind = null, text = "", emojiKey = null, iconKey = null, chip = null;
        bool chipDanger = false;
        // 对话抽屉开着的时候，圆团旁边不再冒任何气泡（包括“正在处理…”和悬停气泡），
        // 状态与提示统一由抽屉自己的标题区显示，避免两层 UI 互相遮挡。
        if (!drawerOpen && drawerAnim < 0.05f && companionVisible && !dragging && !(inputBar != null && inputBar.Visible) && now >= suppressBubbleUntil)
        {
            bool saying = sayText.Length > 0 && now < sayUntil;
            bool manualStatus = statusText.Length > 0 && now < statusUntil;
            bool toastOn = toastText.Length > 0 && now < toastUntil;
            if (toastOn) { kind = "toast|" + toastText; text = toastText; }
            else if (saying) { kind = "say|" + sayText; text = sayText; emojiKey = sayEmoji; }
            else if (manualStatus) { kind = "status|" + statusText + "|" + statusIcon; text = statusText; iconKey = statusIcon; if (busy) { chip = "停"; chipDanger = true; } }
            else if (busy) { kind = "busy"; text = "正在处理…" + (busyQueue > 0 ? " · 队列 " + busyQueue + " 条" : ""); iconKey = "spin"; chip = "停"; chipDanger = true; }
            else if (hoverReady && !drawerOpen && !(inputBar != null && inputBar.Visible))
            {
                kind = "hover";
                text = kwsReady && kwsKeyword.Length > 0 ? "在听 · 说「" + kwsKeyword + "」" : BUBBLE_LINES[(int)(now.Second / 4) % BUBBLE_LINES.Length];
                emojiKey = kwsReady ? null : "happy";
                chip = "说句话 ›";
            }
        }

        // ---- 圆团（拖动时停掉浮动；松手落定给一个 1.03 的小回弹）----
        if (companionVisible)
        {
            Bitmap bmp = GetCompanionBitmap(cfgCompanionShape, mood, cfgCompanionColor);
            if (bmp != null)
            {
                DrawBlobGlow(g, compCx, compCy + bob);
                float dropScale = 1f;
                double bt = (now - bounceAt).TotalMilliseconds;
                if (!cfgReduceMotion && bt >= 0 && bt < 160) dropScale = 1f + 0.03f * (float)Math.Sin(Math.PI * bt / 160.0);
                float totalScale = dropScale * hoverScale;
                float dw = CSize * totalScale, dh = CSize * totalScale;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                Bitmap shadow = GetCompanionShadow(cfgCompanionShape, mood, cfgCompanionColor, cfgGlow);
                if (shadow != null)
                {
                    float unit = dw / 96f;
                    float pad = SHADOW_PAD * unit;
                    g.DrawImage(shadow, compCx - dw / 2f - pad, compCy - dh / 2f + bob + 4f * unit - pad,
                        shadow.Width * unit, shadow.Height * unit);
                }
                g.DrawImage(bmp, compCx - dw / 2f, compCy - dh / 2f + bob, dw, dh);
                if (kwsReady && !drawerOpen && !dragging) DrawKwsBadge(g, compCx + 34f, compCy - 33f + bob);
            }
        }

        if (kind != null)
        {
            if (lastBubbleKey != kind) { lastBubbleKey = kind; bubbleStart = now; }
            DrawCompanionBubble(g, text, emojiKey, iconKey, chip, chipDanger, compCx, compCy, now, wa);
        }
        else
        {
            lastBubbleKey = "";
            bubbleRect = RectangleF.Empty;
            bubbleStopRect = RectangleF.Empty;
            bubbleChipRect = RectangleF.Empty;
        }

        // ---- 肉垫光标 + 涟漪 + 小字 ----
        // 提示是一次性的：小字到点后，猫爪和涟漪也一起收掉。
        // 否则 hint 之后如果没有 clear/stop，爪子会一直留在屏幕上。
        if (hasCursor && (now - labelStart).TotalMilliseconds >= labelLife.TotalMilliseconds)
        {
            hasCursor = false;
            label = "";
            animStart = DateTime.MinValue;
            rippleStart = DateTime.MinValue;
            hintForeground = IntPtr.Zero;
        }
        // v0.43.3：用户已经点到目标附近 = 提示操作完成，立刻收爪并停掉提示模式边光，不等 holdMs 到点。
        if (hasCursor && gotMouse && (now - labelStart).TotalMilliseconds >= 150
            && (Native.GetAsyncKeyState(0x01) & 0x8000) != 0)
        {
            float hdx = mp.X - tgtX, hdy = mp.Y - tgtY;
            if (hdx * hdx + hdy * hdy <= 52f * 52f)
            {
                hasCursor = false;
                label = "";
                animStart = DateTime.MinValue;
                rippleStart = DateTime.MinValue;
                hintForeground = IntPtr.Zero;
                if (lookGlow != null) lookGlow.StopHint();
            }
        }
        // 目标窗口被关掉 / 用户切走（例如 CUA 以非物理输入完成点击）→ 也算操作完成，马上收爪。
        if (hasCursor && hintForeground != IntPtr.Zero && (now - labelStart).TotalMilliseconds >= 150
            && Native.GetForegroundWindow() != hintForeground)
        {
            hasCursor = false;
            label = "";
            animStart = DateTime.MinValue;
            rippleStart = DateTime.MinValue;
            hintForeground = IntPtr.Zero;
            if (lookGlow != null) lookGlow.StopHint();
        }
        if (hasCursor)
        {
            if (animStart != DateTime.MinValue)
            {
                double p = Math.Min(1.0, (now - animStart).TotalMilliseconds / animDur.TotalMilliseconds);
                double ease = 1 - Math.Pow(1 - p, 3);
                curX = (float)(fromX + (tgtX - fromX) * ease);
                curY = (float)(fromY + (tgtY - fromY) * ease);
                if (p >= 1.0) { animStart = DateTime.MinValue; if (rippleAfterArrive) { rippleAfterArrive = false; rippleStart = now; } }
            }


            DrawCursor(g);

            if (rippleStart != DateTime.MinValue)
            {
                double rp = (now - rippleStart).TotalMilliseconds / rippleDur.TotalMilliseconds;
                if (rp >= 1.0) rippleStart = DateTime.MinValue;
                else
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    float r = 8f + (float)(34f * rp);
                    using (var pen = new Pen(Color.FromArgb((int)(220 * (1 - rp)), 255, 156, 196), 2.8f))
                        g.DrawEllipse(pen, ripX - r, ripY - r, r * 2, r * 2);
                    float r2 = 5f + (float)(16f * rp);
                    using (var pen = new Pen(Color.FromArgb((int)(240 * (1 - rp)), 255, 248, 251), 2.1f))
                        g.DrawEllipse(pen, ripX - r2, ripY - r2, r2 * 2, r2 * 2);
                }
            }

            if (label.Length > 0 && (now - labelStart).TotalMilliseconds < labelLife.TotalMilliseconds)
                DrawPill(g, label, curX, curY);
        }

        // ---- 对话抽屉（圆团右侧/左侧滑出；位置跟着圆团，不挡屏幕中心）----
        DrawChatDrawer(g, now, wa, dt);
        SyncDrawerWeb();

        // 点抽屉外面（包括主窗口）就收起，不用非得去找「收起」或圆团。
        if (drawerPointerDown && (Native.GetAsyncKeyState(0x01) & 0x8000) == 0) drawerPointerDown = false;
        if (drawerOpen && !drawerPointerDown && !dragging && !pressedOnCompanion && gotMouse
            && !drawerRect.Contains(mp.X, mp.Y) && !hoveringCompanion
            && (Native.GetAsyncKeyState(0x01) & 0x8000) != 0)
        {
            drawerOpen = false;
            chatScrollFromBottom = 0f;
            CloseInputBar();
        }

        // ---- 只有「圆团 / 气泡 / 抽屉」这些小块不点击穿透；其余保持穿透 ----
        bool interactive = companionVisible && (hoveringCompanion || insideBubble || dragging || pressedOnCompanion);
        if (drawerRect.Width > 0 && gotMouse && drawerRect.Contains(mp.X, mp.Y)) interactive = true;
        SetWindowClickable(interactive);
        if (drawerOpen != lastDrawerReported)
        {
            lastDrawerReported = drawerOpen;
            try { stdout.WriteLine(drawerOpen ? "DRAWER_OPEN 1" : "DRAWER_OPEN 0"); } catch { }
        }
    }

    void DrawCursor(Graphics g)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        float pop = 1f;
        try
        {
            double age = (DateTime.Now - labelStart).TotalMilliseconds;
            if (age >= 0 && age < 190) pop = 0.84f + 0.16f * (float)Math.Sin(Math.Min(1.0, age / 190.0) * Math.PI * 0.5);
        }
        catch { }
        float h = CURSOR_H * pop;
        if (pawHard != null)
        {
            float w = h * pawHard.Width / pawHard.Height;
            if (pawShadow != null)
            {
                g.DrawImage(pawShadow, curX + 1.5f, curY + 2.5f, w, h);
            }
            g.DrawImage(pawHard, curX, curY, w, h);
        }
        else
        {
            var pts = new[] { new PointF(curX, curY), new PointF(curX, curY + h), new PointF(curX + h * 0.62f, curY + h * 0.72f) };
            using (var b = new SolidBrush(Color.FromArgb(250, 250, 252))) g.FillPolygon(b, pts);
        }
    }

    // v0.35 前端元素面板：气泡材质（底色/描边/文字）+ 底色不透明度。
    Color BubbleBaseFill()
    {
        switch (cfgBubbleMaterial)
        {
            case "sakura": return Color.FromArgb(255, 255, 232, 242);
            case "paper": return Color.FromArgb(255, 250, 243, 229);
            case "mint": return Color.FromArgb(255, 242, 253, 248);
            default: return Color.FromArgb(255, 254, 253);
        }
    }

    Color BubbleFill()
    {
        var b = BubbleBaseFill();
        int op = Math.Max(40, Math.Min(100, cfgBubbleOpacity));
        return Color.FromArgb(Math.Max(0, Math.Min(255, (int)Math.Round(b.A * op / 100.0))), b.R, b.G, b.B);
    }

    Color BubbleBorder()
    {
        switch (cfgBubbleMaterial)
        {
            case "sakura": return Color.FromArgb(240, 158, 190);
            case "paper": return Color.FromArgb(223, 203, 172);
            case "mint": return Color.FromArgb(188, 225, 212);
            default: return Color.FromArgb(236, 216, 226);
        }
    }

    Color BubbleInk()
    {
        switch (cfgBubbleMaterial)
        {
            case "sakura": return Color.FromArgb(58, 32, 46);
            case "paper": return Color.FromArgb(54, 42, 29);
            case "mint": return Color.FromArgb(25, 55, 47);
            default: return BUBBLE_INK;
        }
    }

    // 对话气泡：圆角 + 下方小尖角指向圆团；左边可带一个 Fluent Emoji 表情
    void DrawSayBubble(Graphics g, string text, string emojiKey, float anchorX, float anchorY, DateTime now)
    {
        var fmt = StringFormat.GenericTypographic;
        float maxTextW = 300f;
        var lines = WrapText(g, text, fontBubble, maxTextW);
        float tw = 0;
        foreach (var l in lines) tw = Math.Max(tw, g.MeasureString(l, fontBubble, 4000, fmt).Width);

        Bitmap em = null;
        if (!string.IsNullOrEmpty(emojiKey)) Emojis.TryGetValue(emojiKey, out em);

        float padX = 15, padY = 10;
        float emSize = em != null ? EMOJI_SIZE : 0;
        float gap = em != null ? 8 : 0;
        float lineH = fontBubble.GetHeight(g) + 2;
        float w = padX * 2 + tw + emSize + gap;
        float h = padY * 2 + lines.Count * lineH;
        float x = anchorX - w / 2f;
        if (x < 10) x = 10;
        if (x + w > vs.Width - 10) x = vs.Width - 10 - w;
        float y = anchorY - CSize / 2f - 20f - h;   // 气泡底在圆团上方
        if (y < 10) y = 10;
        float tailX = Math.Max(x + 20, Math.Min(x + w - 20, anchorX));

        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var sh = RoundRect(x + 0.5f, y + 2.5f, w, h, 18f))
            using (var sb = new SolidBrush(Color.FromArgb(26, 28, 18, 30))) g.FillPath(sb, sh);
        using (var path = RoundRect(x, y, w, h, 18f))
        {
            using (var bg = new SolidBrush(BubbleFill())) g.FillPath(bg, path);
            using (var border = new Pen(BubbleBorder(), 1f)) g.DrawPath(border, path);
        }
        // 两颗圆点做尾巴（v0.33）：比尖角更软，也更像从圆团里冒出来的想法。
        DrawBubbleTail(g, tailX, y + h, true);

        // 表情
        if (em != null)
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(em, x + padX, y + (h - emSize) / 2f, emSize, emSize);
        }

        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        using (var txt = new SolidBrush(BubbleInk()))
        {
            float ty = y + padY;
            foreach (var l in lines)
            {
                g.DrawString(l, fontBubble, txt, x + padX + emSize + gap, ty, fmt);
                ty += lineH;
            }
        }
    }

    void OnOverlayMouseDown(object sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        Point sp = PointToScreen(e.Location);
        if (drawerRect.Width > 0 && drawerRect.Contains(sp.X, sp.Y))
        {
            drawerPointerDown = true;
            // 抽屉内的点击绝不该触发圆团悬停气泡；再留 2 秒冷却，防止鼠标刚离开抽屉 / 刚收起时闪出「说句话」。
            suppressBubbleUntil = DateTime.Now.AddSeconds(2);
            hoverArmAt = DateTime.MinValue;
            if (drawerCloseRect.Width > 0 && drawerCloseRect.Contains(sp.X, sp.Y))
            {
                drawerOpen = false; chatScrollFromBottom = 0; CloseInputBar(); Invalidate();
                return;
            }
            if (drawerStopRect.Width > 0 && drawerStopRect.Contains(sp.X, sp.Y))
            {
                stdout.WriteLine("STOP");
                return;
            }
            if (drawerInputRect.Width > 0 && drawerInputRect.Contains(sp.X, sp.Y))
            {
                OpenInputBar();
                return;
            }
            if (drawerScrollUpRect.Width > 0 && drawerScrollUpRect.Contains(sp.X, sp.Y))
            {
                chatScrollFromBottom += 140f;
                Invalidate();
                return;
            }
            if (drawerScrollDownRect.Width > 0 && drawerScrollDownRect.Contains(sp.X, sp.Y))
            {
                chatScrollFromBottom = Math.Max(0f, chatScrollFromBottom - 140f);
                Invalidate();
                return;
            }
            foreach (ChatBlock b in chatBlocks)
            {
                if (b.HasDetail && b.Rect.Width > 0 && b.Rect.Contains(sp.X, sp.Y))
                {
                    if (!chatExpanded.Remove(b.Key)) chatExpanded.Add(b.Key);
                    chatLayoutDirty = true;
                    Invalidate();
                    return;
                }
            }
            return;
        }
        if (!bubbleStopRect.IsEmpty && bubbleStopRect.Contains(sp.X, sp.Y))
        {
            stdout.WriteLine("STOP");
            return;
        }
        if (bubbleRect.Width > 0 && bubbleRect.Contains(sp.X, sp.Y))
        {
            OpenInputBar();
            return;
        }
        double dx = sp.X - compCx, dy = sp.Y - compCy;
        if (dx * dx + dy * dy < (60f * cfgCompanionScale) * (60f * cfgCompanionScale))
        {
            pressedOnCompanion = true;
            dragging = false;
            pressX = sp.X; pressY = sp.Y;
            dragOffsetX = compCx - sp.X; dragOffsetY = compCy - sp.Y;
            dragTargetX = compCx; dragTargetY = compCy;
            dragVelX = 0; dragVelY = 0;
            glideVelX = 0; glideVelY = 0;
        }
    }

    void OnOverlayMouseMove(object sender, MouseEventArgs e)
    {
        if (!pressedOnCompanion) return;
        Point sp = PointToScreen(e.Location);
        if (!dragging)
        {
            double dx = sp.X - pressX, dy = sp.Y - pressY;
            if (dx * dx + dy * dy >= 25) dragging = true;
        }
        if (dragging)
        {
            dragTargetX = sp.X + dragOffsetX;
            dragTargetY = sp.Y + dragOffsetY;
        }
    }

    void OnOverlayMouseUp(object sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        drawerPointerDown = false;
        if (!pressedOnCompanion) return;
        pressedOnCompanion = false;
        if (dragging)
        {
            dragging = false;
            settling = true;
            glideVelX = 0; glideVelY = 0;
            SaveCompanionPosition();
        }
        else
        {
            drawerOpen = !drawerOpen;
            if (!drawerOpen) { chatScrollFromBottom = 0; CloseInputBar(); }
            else suppressBubbleUntil = DateTime.Now.AddSeconds(2);
            Invalidate();
        }
    }

    void OnOverlayMouseWheel(object sender, MouseEventArgs e)
    {
        if (drawerRect.Width <= 0) return;
        Point sp = PointToScreen(e.Location);
        if (!drawerRect.Contains(sp.X, sp.Y)) return;
        chatScrollFromBottom = Math.Max(0f, chatScrollFromBottom + e.Delta * 0.5f);
        Invalidate();
    }

    void SetWindowClickable(bool on)
    {
        if (windowClickable == on) return;
        try
        {
            int ex = Native.GetWindowLong(Handle, -20);
            if (on) ex &= ~WS_EX_TRANSPARENT; else ex |= WS_EX_TRANSPARENT;
            Native.SetWindowLong(Handle, -20, ex);
            Native.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x0020 | 0x0010 | 0x0001 | 0x0002 | 0x0004);
            windowClickable = on;
        }
        catch { windowClickable = on; }
    }

    static string CompanionPosPath()
    {
        var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "screen-act");
        Directory.CreateDirectory(dir);
        return Path.Combine(dir, "companion-pos.txt");
    }

    void LoadCompanionPosition()
    {
        try
        {
            var f = CompanionPosPath();
            if (!File.Exists(f)) return;
            var parts = File.ReadAllText(f).Trim().Split(',');
            float x, y;
            if (parts.Length >= 2 &&
                float.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out x) &&
                float.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out y))
            { compCx = x; compCy = y; }
        }
        catch { }
    }

    void SaveCompanionPosition()
    {
        try
        {
            File.WriteAllText(CompanionPosPath(),
                compCx.ToString("0.##", CultureInfo.InvariantCulture) + "," +
                compCy.ToString("0.##", CultureInfo.InvariantCulture));
        }
        catch { }
    }

    static Bitmap blobGlowTex;
    static string blobGlowStrength = "";
    static string blobGlowColor = "original";

    // 逐像素 alpha 的 layered window 上可以真的画半透明：用 8bit alpha 的渐变光晕，不再需要 Bayer 抖动点阵。
    static void EnsureBlobGlowTexture(string strength, string colorKey)
    {
        strength = strength == "strong" ? "strong" : "soft";
        if (blobGlowTex != null && blobGlowStrength == strength && blobGlowColor == colorKey) return;
        if (blobGlowTex != null) { blobGlowTex.Dispose(); blobGlowTex = null; }
        const int size = 120;
        var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        Color green = CompanionGlowColor(colorKey);
        double maxAlpha = strength == "strong" ? 0.32 : 0.22;
        double sigma = strength == "strong" ? 20.0 : 19.0;
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                double dx = x - size / 2.0, dy = y - size / 2.0;
                double r = Math.Sqrt(dx * dx + dy * dy);
                if (r >= size / 2.0) continue;
                double t = maxAlpha * Math.Exp(-(r * r) / (2.0 * sigma * sigma));
                if (t <= 0.002) continue;
                int alpha = (int)Math.Round(Math.Max(0.0, Math.Min(1.0, t)) * 255.0);
                if (alpha <= 0) continue;
                bmp.SetPixel(x, y, Color.FromArgb(alpha, green.R, green.G, green.B));
            }
        blobGlowTex = bmp;
        blobGlowStrength = strength;
        blobGlowColor = colorKey;
    }

    void DrawBlobGlow(Graphics g, float cx, float cy)
    {
        if (cfgGlow == "off") return;
        EnsureBlobGlowTexture(cfgGlow, cfgCompanionColor);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.DrawImage(blobGlowTex, (int)Math.Round(cx - 60f), (int)Math.Round(cy - 60f));
    }

    // 实时唤醒模式开启且抽屉关闭时，在圆团右上角常驻一小枚蓝色「听」徽章。
    void DrawKwsBadge(Graphics g, float bx, float by)
    {
        var savedSmoothing = g.SmoothingMode;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var ring = new SolidBrush(Color.FromArgb(255, 255, 255)))
            g.FillEllipse(ring, bx - 13f, by - 13f, 26f, 26f);
        using (var fill = new SolidBrush(Color.FromArgb(43, 104, 232)))
            g.FillEllipse(fill, bx - 11f, by - 11f, 22f, 22f);
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        using (var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
        using (var ink = new SolidBrush(Color.White))
            g.DrawString("听", fontLabel, ink, new RectangleF(bx - 12f, by - 12f, 24f, 24f), fmt);
        g.SmoothingMode = savedSmoothing;
    }

    void DrawCompanionBubble(Graphics g, string text, string emojiKey, string iconKey, string chip, bool chipDanger, float anchorX, float anchorY, DateTime now, Rectangle wa)
    {
        var fmt = StringFormat.GenericTypographic;
        var lines = WrapText(g, text, fontBubble, 300f);
        float tw = 0f;
        foreach (var l in lines) tw = Math.Max(tw, g.MeasureString(l, fontBubble, 4000, fmt).Width);
        Bitmap em = null;
        if (!string.IsNullOrEmpty(emojiKey)) Emojis.TryGetValue(emojiKey, out em);
        Bitmap ic = null;
        bool isSpin = em == null && iconKey == "spin";
        if (em == null && !string.IsNullOrEmpty(iconKey) && !isSpin) Icons.TryGetValue(iconKey, out ic);
        float leftSize = em != null ? EMOJI_SIZE : (isSpin ? 16f : (ic != null ? 20f : 0f));
        float gap = leftSize > 0 ? 8f : 0f;
        float lineH = fontBubble.GetHeight(g) + 2f;
        float padX = 16f, padY = 10f;
        float chipH = 26f;
        float chipW = 0f, chipGap = 0f, chipTextW = 0f;
        if (!string.IsNullOrEmpty(chip))
        {
            if (chip == "停") { chipW = 26f; chipGap = 10f; }
            else { chipTextW = g.MeasureString(chip, fontBubble, 4000, fmt).Width; chipW = chipTextW + 20f; chipGap = 10f; }
        }
        float textBlockH = lines.Count * lineH;
        float h = padY * 2 + Math.Max(textBlockH, chipW > 0 ? chipH : 0f);
        float w = padX * 2 + tw + leftSize + gap + (chipW > 0 ? chipGap + chipW : 0f);

        float x = anchorX - w / 2f;
        if (x < wa.Left + 10) x = wa.Left + 10;
        if (x + w > wa.Right - 10) x = wa.Right - 10 - w;
        float y = anchorY - CSize / 2f - 12f - h;
        bool above = true;
        if (y < wa.Top + 10) { above = false; y = anchorY + CSize / 2f + 12f; if (y + h > wa.Bottom - 10) y = Math.Max(wa.Top + 10, wa.Bottom - 10 - h); }
        float tailX = Math.Max(x + 22, Math.Min(x + w - 22, anchorX));

        // 入场：160ms，scale 0.92→1，朝锚点方向滑 6px，origin 在尾巴尖
        double p = Math.Min(1.0, Math.Max(0.0, (now - bubbleStart).TotalMilliseconds / 160.0));
        if (cfgReduceMotion) p = 1.0;
        float ease = (float)(1.0 - Math.Pow(1.0 - p, 3.0));
        float scale = 0.92f + 0.08f * ease;
        float slide = (1f - ease) * 6f;
        float tailTipY = above ? y + h + 9f : y - 9f;

        bubbleRect = new RectangleF(x, y, w, h);
        bubbleStopRect = RectangleF.Empty;

        var st = g.Save();
        g.TranslateTransform(tailX, tailTipY);
        g.ScaleTransform(scale, scale);
        g.TranslateTransform(-tailX, -tailTipY);
        float by = above ? y + slide : y - slide;

        g.SmoothingMode = SmoothingMode.AntiAlias;
        // v0.33：柔影 + 暖白底 + 淡粉细边；尾巴改成两颗圆点，和猫爪提示气泡同款。
        using (var shadow = RoundRect(x + 0.5f, by + 2.5f, w, h, 22f))
        using (var sh = new SolidBrush(Color.FromArgb(28, 18, 20, 30))) g.FillPath(sh, shadow);
        using (var path = RoundRect(x, by, w, h, 22f))
        {
            using (var bg = new SolidBrush(BubbleFill())) g.FillPath(bg, path);
            using (var border = new Pen(BubbleBorder(), 1.1f)) g.DrawPath(border, path);
        }
        DrawBubbleTail(g, tailX, above ? by + h : by, above);

        float leftX = x + padX;
        float cy = by + h / 2f;
        if (em != null)
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(em, leftX, cy - EMOJI_SIZE / 2f, EMOJI_SIZE, EMOJI_SIZE);
            leftX += EMOJI_SIZE + gap;
        }
        else if (isSpin)
        {
            float ring = 16f;
            float sx = leftX, sy = cy - ring / 2f;
            float angle = cfgReduceMotion ? 0f : (float)((now.Ticks / 10000.0) % 800.0 / 800.0 * 360.0);
            var ss = g.Save();
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var track = new Pen(Color.FromArgb(228, 229, 234), 2f))
                g.DrawEllipse(track, sx + 1f, sy + 1f, ring - 2f, ring - 2f);
            using (var arc = new Pen(Color.FromArgb(43, 104, 232), 2f))
            {
                arc.StartCap = LineCap.Round; arc.EndCap = LineCap.Round;
                g.DrawArc(arc, sx + 1f, sy + 1f, ring - 2f, ring - 2f, angle - 90f, 110f);
            }
            g.Restore(ss);
            leftX += ring + gap;
        }
        else if (ic != null)
        {
            float isz = 20f;
            using (var ia = TintAttributes(Color.FromArgb(74, 83, 98)))
            {
                var s2 = g.Save();
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.DrawImage(ic, new Rectangle((int)Math.Round(leftX), (int)Math.Round(cy - isz / 2f), (int)isz, (int)isz), 0, 0, ic.Width, ic.Height, GraphicsUnit.Pixel, ia);
                g.Restore(s2);
            }
            leftX += isz + gap;
        }

        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        using (var txt = new SolidBrush(BubbleInk()))
        {
            float ty = by + (h - textBlockH) / 2f;
            foreach (var l in lines)
            {
                g.DrawString(l, fontBubble, txt, leftX, ty, fmt);
                ty += lineH;
            }
        }

        if (chipW > 0)
        {
            float chipX = x + w - padX - chipW;
            float chipY = by + (h - chipH) / 2f;
            bubbleChipRect = new RectangleF(chipX, chipY, chipW, chipH);
            if (chipDanger) bubbleStopRect = bubbleChipRect;
            float hov = Math.Max(0f, Math.Min(1f, chipHoverLevel));
            float cs = 1f + 0.055f * hov;
            float ccx = chipX + chipW / 2f, ccy = chipY + chipH / 2f;
            var chipState = g.Save();
            g.TranslateTransform(ccx, ccy - 1.1f * hov);
            g.ScaleTransform(cs, cs);
            g.TranslateTransform(-ccx, -ccy);
            if (chipDanger)
            {
                using (var pth = RoundRect(chipX, chipY, chipW, chipH, 13f))
                {
                    using (var bg = new SolidBrush(Lerp(Color.FromArgb(246, 246, 248), Color.FromArgb(238, 238, 242), hov))) g.FillPath(bg, pth);
                    using (var pen = new Pen(BUBBLE_BORDER, 1f)) g.DrawPath(pen, pth);
                }
                using (var dot = new SolidBrush(Color.FromArgb(210, 75, 95)))
                    g.FillRectangle(dot, ccx - 4f, ccy - 4f, 8f, 8f);
            }
            else
            {
                using (var pth = RoundRect(chipX, chipY, chipW, chipH, 10f))
                {
                    using (var bg = new SolidBrush(Lerp(Color.FromArgb(238, 243, 255), Color.FromArgb(228, 237, 255), hov))) g.FillPath(bg, pth);
                    using (var pen = new Pen(Color.FromArgb(215, 228, 253), 1f)) g.DrawPath(pen, pth);
                }
                using (var fmtC = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                using (var ink = new SolidBrush(Color.FromArgb(43, 104, 232)))
                    g.DrawString(chip, fontBubble, ink, new RectangleF(chipX, chipY - 1, chipW, chipH), fmtC);
            }
            g.Restore(chipState);
        }
        g.Restore(st);
    }

    static ImageAttributes TintAttributes(Color tint)
    {
        var cm = new ColorMatrix();
        cm.Matrix00 = tint.R / 255f;
        cm.Matrix11 = tint.G / 255f;
        cm.Matrix22 = tint.B / 255f;
        cm.Matrix33 = 1f;
        cm.Matrix44 = 1f;
        cm.Matrix40 = 0f;
        var ia = new ImageAttributes();
        ia.SetColorMatrix(cm);
        return ia;
    }

    static Color Lerp(Color a, Color b, float t)
    {
        t = Math.Max(0f, Math.Min(1f, t));
        return Color.FromArgb(a.A + (int)((b.A - a.A) * t), a.R + (int)((b.R - a.R) * t), a.G + (int)((b.G - a.G) * t), a.B + (int)((b.B - a.B) * t));
    }

    static List<string> WrapText(Graphics g, string text, Font font, float maxWidth)
    {
        var fmt = StringFormat.GenericTypographic;
        var lines = new List<string>();
        foreach (var para in text.Replace("\r", "").Split('\n'))
        {
            if (para.Length == 0) { lines.Add(""); continue; }
            var cur = "";
            foreach (char ch in para)
            {
                var test = cur + ch;
                if (cur.Length > 0 && g.MeasureString(test, font, 4000, fmt).Width > maxWidth)
                {
                    lines.Add(cur);
                    cur = ch.ToString();
                }
                else cur = test;
            }
            if (cur.Length > 0) lines.Add(cur);
        }
        return lines;
    }

    // v0.36.1：气泡尾巴改成从气泡本体的底色里柔顺收尖的一体尾巴（不再用悬空双圆点）。
    void DrawBubbleTail(Graphics g, float tailX, float edgeY, bool above)
    {
        float dir = above ? 1f : -1f;
        float baseY = edgeY - dir * 1.6f;
        float tipY = edgeY + dir * 11.2f;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var tail = new GraphicsPath())
        {
            tail.AddBezier(tailX - 9f, baseY, tailX - 3.8f, baseY + dir * 2.2f, tailX - 2.3f, baseY + dir * 6f, tailX, tipY);
            tail.AddBezier(tailX, tipY, tailX + 2.3f, baseY + dir * 6f, tailX + 3.8f, baseY + dir * 2.2f, tailX + 9f, baseY);
            tail.CloseFigure();
            using (var bg = new SolidBrush(BubbleFill())) g.FillPath(bg, tail);
        }
        using (var edge = new GraphicsPath())
        {
            edge.AddBezier(tailX - 9f, baseY, tailX - 3.8f, baseY + dir * 2.2f, tailX - 2.3f, baseY + dir * 6f, tailX, tipY);
            edge.AddBezier(tailX, tipY, tailX + 2.3f, baseY + dir * 6f, tailX + 3.8f, baseY + dir * 2.2f, tailX + 9f, baseY);
            using (var pen = new Pen(BubbleBorder(), 1f)) g.DrawPath(pen, edge);
        }
    }

    void DrawBubbleDot(Graphics g, float cx, float cy, float r)
    {
        using (var sh = new SolidBrush(Color.FromArgb(24, 28, 18, 30))) g.FillEllipse(sh, cx - r, cy - r + 1.4f, r * 2, r * 2);
        using (var f = new SolidBrush(BubbleFill())) g.FillEllipse(f, cx - r, cy - r, r * 2, r * 2);
        using (var pen = new Pen(BubbleBorder(), 1f)) g.DrawEllipse(pen, cx - r, cy - r, r * 2, r * 2);
    }

    // 肉垫旁的提示气泡（v0.33）：猫爪小图标 + 软圆角 + 轻阴影 + 双圆点尾巴
    void DrawPill(Graphics g, string text, float anchorX, float anchorY)
    {
        var fmt = StringFormat.GenericTypographic;
        var sz = g.MeasureString(text, fontBubble, 4000, fmt);
        float iconSize = pawHard != null ? 22f : 0f;
        float gap = pawHard != null ? 7f : 0f;
        float padX = 13f, padY = 8f;
        float w = sz.Width + padX * 2 + iconSize + gap, h = Math.Max(36f, sz.Height + padY * 2);
        float x = anchorX - w / 2, y = anchorY - CURSOR_H - 10f - h;
        bool below = false;
        if (y < 8) { y = anchorY + CURSOR_H + 6f; below = true; }
        if (x < 8) x = 8;
        if (x + w > vs.Width - 8) x = vs.Width - 8 - w;

        g.SmoothingMode = SmoothingMode.AntiAlias;
        float radius = h / 2f;
        using (var shadow = RoundRect(x + 0.5f, y + 2.5f, w, h, radius))
            using (var sb = new SolidBrush(Color.FromArgb(28, 24, 16, 24))) g.FillPath(sb, shadow);
        using (var path = RoundRect(x, y, w, h, radius))
        {
            using (var bg = new SolidBrush(BubbleFill())) g.FillPath(bg, path);
            using (var border = new Pen(BubbleBorder(), 1.2f)) g.DrawPath(border, path);
        }

        if (pawHard != null)
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(pawHard, x + padX, y + (h - iconSize) / 2f, iconSize, iconSize);
        }
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        using (var txt = new SolidBrush(BubbleInk()))
            g.DrawString(text, fontBubble, txt, x + padX + iconSize + gap, y + (h - sz.Height) / 2f, fmt);

        float tailX = Math.Max(x + 20f, Math.Min(x + w - 20f, anchorX));
        DrawBubbleTail(g, tailX, below ? y : y + h, !below);
    }

    void DrawStatus(Graphics g, string text, string icon, Rectangle wa, DateTime now)
    {
        var fmt = StringFormat.GenericTypographic;
        var sz = g.MeasureString(text, fontLabel, 4000, fmt);
        float padX = 12, padY = 6;
        float iconSize = 18, iconGap = 7;
        float w = padX * 2 + iconSize + iconGap + sz.Width;
        float h = sz.Height + padY * 2;
        float x = wa.Right - w - 20, y = wa.Bottom - h - 20;
        if (x < 8) x = 8;

        g.SmoothingMode = SmoothingMode.None;
        using (var path = RoundRect(x, y, w, h, 11f))
        {
            using (var bg = new SolidBrush(PILL_BG)) g.FillPath(bg, path);
            using (var border = new Pen(PILL_BORDER, 1f)) g.DrawPath(border, path);
        }

        Bitmap ic = null;
        if (Icons.TryGetValue(icon ?? "spin", out ic))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            float ix = x + padX, iy = y + (h - iconSize) / 2f;
            if (icon == "spin")
            {
                var st = g.Save();
                g.TranslateTransform(ix + iconSize / 2f, iy + iconSize / 2f);
                g.RotateTransform((float)((now.Ticks / 10000.0) % 900.0 / 900.0 * 360.0));
                g.DrawImage(ic, -iconSize / 2f, -iconSize / 2f, iconSize, iconSize);
                g.Restore(st);
            }
            else
            {
                g.DrawImage(ic, ix, iy, iconSize, iconSize);
            }
        }
        else
        {
            using (var dot = new SolidBrush(MINT))
                g.FillEllipse(dot, x + padX, y + h / 2f - 3.5f, 7, 7);
        }

        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        using (var txt = new SolidBrush(INK))
            g.DrawString(text, fontLabel, txt, x + padX + iconSize + iconGap, y + padY, fmt);
    }

    void DrawToast(Graphics g, string text, Rectangle wa)
    {
        var fmt = StringFormat.GenericTypographic;
        var sz = g.MeasureString(text, fontBubble, 4000, fmt);
        float padX = 16, padY = 9;
        float w = sz.Width + padX * 2, h = sz.Height + padY * 2;
        float x = wa.Left + (wa.Width - w) / 2f;
        float y = wa.Bottom - h - 96;
        g.SmoothingMode = SmoothingMode.None;
        using (var path = RoundRect(x, y, w, h, 14f))
        {
            using (var bg = new SolidBrush(BUBBLE_BG)) g.FillPath(bg, path);
            using (var border = new Pen(BUBBLE_BORDER, 1f)) g.DrawPath(border, path);
        }
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        using (var txt = new SolidBrush(BUBBLE_INK))
            g.DrawString(text, fontBubble, txt, x + padX, y + padY, fmt);
    }

    static string DecodeB64(string s)
    {
        try { return System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(s)); }
        catch { return ""; }
    }

    void BuildChatLayout(Graphics g, float maxWidth)
    {
        chatBlocks = new List<ChatBlock>();
        float lineH = fontBubble.GetHeight(g) + 3f;
        var fmt = StringFormat.GenericTypographic;
        foreach (ChatLine c in chatItems)
        {
            if (c == null || string.IsNullOrEmpty(c.Text)) continue;
            string text = c.Text.Trim();
            if (text.Length == 0) continue;
            bool hasDetail = !string.IsNullOrEmpty(c.Detail);
            bool expanded = hasDetail && c.Key != null && chatExpanded.Contains(c.Key);
            string fullText = expanded ? text + "\n" + c.Detail.Trim() : text;
            List<string> lines = WrapText(g, fullText, fontBubble, maxWidth);
            float w = 0f;
            foreach (string l in lines) w = Math.Max(w, g.MeasureString(l, fontBubble, 4000, fmt).Width);
            if (hasDetail) w = Math.Min(maxWidth + 38f, w + 40f);
            else w = Math.Min(maxWidth + 24f, w + 26f);
            float h = lines.Count * lineH + 14f;
            var b = new ChatBlock
            {
                IsUser = c.Role == "user", IsTool = c.Role == "tool", HasDetail = hasDetail, Expanded = expanded,
                Key = c.Key ?? "", Lines = lines, Width = w, Height = h
            };
            chatBlocks.Add(b);
        }
        float total = 0f;
        for (int i = 0; i < chatBlocks.Count; i++)
        {
            if (i > 0) total += 8f;
            total += chatBlocks[i].Height;
        }
        chatContentHeight = total;
        chatLayoutDirty = false;
    }

    // 对话抽屉：深色小窗，贴在圆团一侧；不透明（颜色键窗不能真正半透明），不用抖动。
    void DrawChatDrawer(Graphics g, DateTime now, Rectangle wa, float dt)
    {
        float target = drawerOpen ? 1f : 0f;
        if (drawerAnim != target)
        {
            drawerAnim += (target - drawerAnim) * Math.Min(1f, dt * 14f);
            if (Math.Abs(target - drawerAnim) < 0.01f) drawerAnim = target;
        }
        if (drawerAnim <= 0.002f)
        {
            drawerRect = RectangleF.Empty; drawerCloseRect = RectangleF.Empty; drawerInputRect = RectangleF.Empty;
            drawerStopRect = RectangleF.Empty; drawerScrollUpRect = RectangleF.Empty; drawerScrollDownRect = RectangleF.Empty;
            return;
        }

        const float W = 420f, PAD = 16f, HEAD = 50f, FOOT = 52f, SCROLL = 24f;
        float H = Math.Min(620f, Math.Max(320f, wa.Height * 0.62f));
        bool toLeft = compCx > ((wa.Left + wa.Right) / 2f);
        float gap = 22f;
        float x = toLeft ? compCx - CSize / 2f - gap - W : compCx + CSize / 2f + gap;
        x = Math.Max(wa.Left + 10f, Math.Min(wa.Right - W - 10f, x));
        float y = compCy - H * 0.55f;
        y = Math.Max(wa.Top + 10f, Math.Min(wa.Bottom - H - 10f, y));
        float tt = drawerAnim;
        float off = (1f - tt) * 28f;
        if (toLeft) x += off; else x -= off;
        RectangleF r = new RectangleF(x, y, W, H);
        drawerRect = r;
        drawerCloseRect = RectangleF.Empty; drawerInputRect = RectangleF.Empty; drawerStopRect = RectangleF.Empty;
        drawerScrollUpRect = RectangleF.Empty; drawerScrollDownRect = RectangleF.Empty;

        // HTML/WebView2 抽屉已经就绪时，旧 C# 绘制只保留几何计算（drawerRect 用于外层点击和 WebView 跟随）。
        // 注意不能直接 return 什么都不画：本窗体是 TransparencyKey 色键分层窗，那片像素若透明，
        // Windows 的逐像素命中测试仍会把鼠标穿透给下面的 DSH。这里只画一层和 HTML 同色的圆角不透明底
        // （不画文字/按钮等旧 UI，视觉上完全被 WebView2 盖住），既保持命中又不产生旧层闪烁。
        if (drawerWebReady && drawerWebPageLoaded)
        {
            // 只在抽屉完全静止时画命中底。拖动/回弹/开合动画时 WebView2 的位图会稍滞后一两帧，
            // 提前画出的白底会先出现在灰色 DSH 上形成白色拖尾；这期间鼠标已被捕获（或不需要命中），
            // 等 settle 完再补回同色命中底即可。pressedOnCompanion 在点圆团准备拖动时也暂时不画。
            bool movingForHit = dragging || settling || pressedOnCompanion
                || Math.Abs(glideVelX) + Math.Abs(glideVelY) > 0.5f
                || Math.Abs(drawerAnim - 1f) > 0.002f;
            if (!movingForHit)
            {
                Color under = drawerBgTheme == "dark" ? Color.FromArgb(23, 24, 28) : Color.FromArgb(255, 255, 255);
                using (GraphicsPath path = RoundRect(r.X, r.Y, r.Width, r.Height, 30f))
                using (var b = new SolidBrush(under)) g.FillPath(b, path);
            }
            return;
        }

        Color bg = Color.FromArgb(29, 31, 38);
        Color border = Color.FromArgb(66, 72, 88);
        Color ink = Color.FromArgb(235, 238, 246);
        Color muted = Color.FromArgb(150, 158, 176);
        Color userBg = Color.FromArgb(40, 62, 90);
        Color aiBg = Color.FromArgb(40, 43, 52);
        Color toolBg = Color.FromArgb(33, 45, 53);
        Color inputBg = Color.FromArgb(38, 41, 50);
        Color sep = Color.FromArgb(52, 56, 68);
        var fmt = StringFormat.GenericTypographic;
        g.SmoothingMode = SmoothingMode.None;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        using (GraphicsPath path = RoundRect(r.X, r.Y, r.Width, r.Height, 16f))
        {
            using (var b = new SolidBrush(bg)) g.FillPath(b, path);
            using (var pen = new Pen(border, 1f)) g.DrawPath(pen, path);
        }

        // ---- header ----
        string title = string.IsNullOrEmpty(chatTitle) ? "对话" : "对话 · " + chatTitle;
        using (var tb = new SolidBrush(ink)) g.DrawString(title, fontBubble, tb, r.X + PAD, r.Y + 6f, fmt);
        string stateText = busy ? "正在处理…" : "空闲";
        if (voiceUiState == "listening") stateText = "正在听… 说完自动停";
        else if (voiceUiState == "thinking") stateText = "正在识别…";
        else if (voiceUiState == "speaking") stateText = "正在朗读…";
        else if (voiceUiState.Length > 0) stateText = voiceUiState;
        string subtitle = stateText + "  ·  点圆团收起";
        using (var mb = new SolidBrush(muted)) g.DrawString(subtitle, fontLabel, mb, r.X + PAD, r.Y + 28f, fmt);

        drawerCloseRect = new RectangleF(r.Right - PAD - 42f, r.Y + 10f, 42f, 26f);
        using (var cb = new SolidBrush(muted)) g.DrawString("收起", fontLabel, cb, drawerCloseRect.X, drawerCloseRect.Y + 2f, fmt);
        if (busy)
        {
            drawerStopRect = new RectangleF(drawerCloseRect.X - 48f, r.Y + 10f, 40f, 26f);
            using (var sb = new SolidBrush(Color.FromArgb(250, 180, 120))) g.DrawString("停", fontLabel, sb, drawerStopRect.X + 10f, drawerStopRect.Y + 2f, fmt);
        }
        using (var pen = new Pen(sep, 1f)) g.DrawLine(pen, r.X + PAD, r.Y + HEAD - 2f, r.Right - PAD, r.Y + HEAD - 2f);

        // ---- content ----
        float contentRight = r.Right - PAD - SCROLL;
        RectangleF view = new RectangleF(r.X + PAD, r.Y + HEAD, contentRight - (r.X + PAD), r.Height - HEAD - FOOT);
        float maxWrap = Math.Max(80f, view.Width - 46f);
        if (chatLayoutDirty) BuildChatLayout(g, maxWrap);
        chatViewportHeight = view.Height;
        float overflow = Math.Max(0f, chatContentHeight + 14f - view.Height);
        if (chatScrollFromBottom > overflow) chatScrollFromBottom = overflow;
        if (chatScrollFromBottom < 0f) chatScrollFromBottom = 0f;
        if (chatBlocks.Count == 0)
        {
            using (var mb = new SolidBrush(muted)) g.DrawString("暂无消息", fontLabel, mb, view.X, view.Y + 30f, fmt);
        }
        else
        {
            float lineH = fontBubble.GetHeight(g) + 3f;
            GraphicsState saved = g.Save();
            try
            {
                g.SetClip(view);
                float y0 = view.Top + 8f - (overflow - chatScrollFromBottom);
                foreach (ChatBlock b in chatBlocks)
                {
                    float bx = b.IsUser ? view.Right - b.Width : view.Left;
                    b.Rect = new RectangleF(bx, y0, b.Width, b.Height);
                    using (GraphicsPath path = RoundRect(bx, y0, b.Width, b.Height, 10f))
                    using (var bb = new SolidBrush(b.IsUser ? userBg : (b.IsTool ? toolBg : aiBg))) g.FillPath(bb, path);
                    using (var tb = new SolidBrush(ink))
                    {
                        float ly = y0 + 6f;
                        foreach (string ln in b.Lines)
                        {
                            g.DrawString(ln, fontBubble, tb, bx + 12f, ly, fmt);
                            ly += lineH;
                        }
                    }
                    if (b.HasDetail)
                    {
                        using (var ab = new SolidBrush(muted))
                            g.DrawString(b.Expanded ? "▾" : "▸", fontLabel, ab, bx + b.Width - 19f, y0 + 7f, fmt);
                    }
                    y0 += b.Height + 8f;
                }
            }
            finally { g.Restore(saved); }
        }
        if (overflow > 0.5f)
        {
            drawerScrollUpRect = new RectangleF(r.Right - PAD - SCROLL + 2f, view.Top + 4f, SCROLL - 4f, 26f);
            drawerScrollDownRect = new RectangleF(drawerScrollUpRect.X, view.Bottom - 30f, SCROLL - 4f, 26f);
            using (var mb = new SolidBrush(muted))
            {
                g.DrawString("▲", fontLabel, mb, new RectangleF(drawerScrollUpRect.X + 3f, drawerScrollUpRect.Y + 3f, 20f, 18f), fmt);
                g.DrawString("▼", fontLabel, mb, new RectangleF(drawerScrollDownRect.X + 3f, drawerScrollDownRect.Y + 3f, 20f, 18f), fmt);
            }
        }

        // ---- footer: click to open the existing InputBar ----
        float fby = r.Bottom - FOOT;
        using (var pen = new Pen(sep, 1f)) g.DrawLine(pen, r.X + PAD, fby, r.Right - PAD, fby);
        drawerInputRect = new RectangleF(r.X + PAD, fby + 8f, r.Width - PAD * 2f, 34f);
        using (GraphicsPath path = RoundRect(drawerInputRect.X, drawerInputRect.Y, drawerInputRect.Width, drawerInputRect.Height, 10f))
        using (var ib = new SolidBrush(inputBg)) g.FillPath(ib, path);
        if (inputBar == null || !inputBar.Visible)
            using (var mb = new SolidBrush(muted))
                g.DrawString("说点什么…  Ctrl+Alt+Space", fontLabel, mb, drawerInputRect.X + 12f, drawerInputRect.Y + 8f, fmt);
    }

    static GraphicsPath RoundRect(float x, float y, float w, float h, float r)
    {
        var p = new GraphicsPath();
        p.AddArc(x, y, r * 2, r * 2, 180, 90);
        p.AddArc(x + w - r * 2, y, r * 2, r * 2, 270, 90);
        p.AddArc(x + w - r * 2, y + h - r * 2, r * 2, r * 2, 0, 90);
        p.AddArc(x, y + h - r * 2, r * 2, r * 2, 90, 90);
        p.CloseFigure();
        return p;
    }
}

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
    const int NATIVE_R = 255, NATIVE_G = 188, NATIVE_B = 84;
    // v0.43.2 提示模式：独立的紫罗兰边光，告诉用户“猫爪正在指路”。
    const int HINT_R = 194, HINT_G = 138, HINT_B = 255;
    // v0.55: 用户抢鼠标/抢操作 → 警示红看屏光
    const int TAKEOVER_R = 255, TAKEOVER_G = 77, TAKEOVER_B = 94;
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

    public void SetTheme(string theme)
    {
        glowTheme = string.IsNullOrEmpty(theme) ? "classic" : theme;
        SetGlowMode(lastGlowMode);
    }

    // v0.33.1：两种看屏方式——OCR=薄荷绿；NATIVE=琥珀金。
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

    void TickGlow()
    {
        var now = DateTime.UtcNow;
        // 换色缓动（约 0.3s 90%）：绿↔金平滑切换，不硬跳。
        curR += (targetR - curR) * 0.2;
        curG += (targetG - curG) * 0.2;
        curB += (targetB - curB) * 0.2;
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
            fading = true; fadeStart = now; fadeFrom = currentVis;
            return;
        }
        double inP = (now - showStart).TotalMilliseconds / FADE_IN_MS;
        currentVis = Math.Max(0, Math.Min(1, inP));
        RenderGlow(now, currentVis);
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

    void RenderGlow(DateTime now, double vis)
    {
        Array.Clear(gpix, 0, gpix.Length);
        double P = 2.0 * (gw + gh);
        double lap = lastGlowMode == "hint" ? lapMs * 0.62 : lapMs;
        double phase = ((now - showStart).TotalMilliseconds / lap) % 1.0;
        if (phase < 0) phase += 1;
        double breathe = 1.0 + BREATH_AMP * Math.Sin(now.TimeOfDay.TotalMilliseconds / 1000.0 * 2 * Math.PI / 4.4);
        double modeGain = lastGlowMode == "hint" ? 1.10 : 1.0;
        // 每帧只算一次径向曲线（48 个 exp），像素循环里纯乘法。
        double[] prof = new double[glowDepth];
        for (int r = 0; r < glowDepth; r++)
        {
            double core = Math.Exp(-(r * r) / (2.0 * CORE_SIGMA * CORE_SIGMA));
            double halo = Math.Exp(-r / HALO_LEN);
            double veil = Math.Exp(-r / VEIL_LEN);
            prof[r] = (CORE_GAIN * core + HALO_GAIN * halo + VEIL_GAIN * veil) * 0.82;
        }
        for (int x = 0; x < gw; x++)
        {
            double tt = (x + 0.5) / P;
            double tb = (gw + gh + (gw - 1 - x) + 0.5) / P;
            double lb = Math.Max(Lobe(tt, phase), Lobe(tt, phase + 0.5));
            double lbb = Math.Max(Lobe(tb, phase), Lobe(tb, phase + 0.5));
            double eb = BASE_LEVEL * breathe + (1.0 - BASE_LEVEL) * lb;
            double ebb = BASE_LEVEL * breathe + (1.0 - BASE_LEVEL) * lbb;
            double hotb = lb * lb * lb * 0.55;
            double hotbb = lbb * lbb * lbb * 0.55;
            for (int r = 0; r < glowDepth; r++)
            {
                double pr = prof[r] * vis * modeGain * glowGain;
                gpix[r * gw + x] = PackGlowHot((int)(255.0 * pr * eb + 0.5), hotb);
                gpix[(gh - 1 - r) * gw + x] = PackGlowHot((int)(255.0 * pr * ebb + 0.5), hotbb);
            }
        }
        for (int y = glowDepth; y < gh - glowDepth; y++)
        {
            double tl = (2 * gw + gh + (gh - 1 - y) + 0.5) / P;
            double tr = (gw + y + 0.5) / P;
            double ll = Math.Max(Lobe(tl, phase), Lobe(tl, phase + 0.5));
            double lr = Math.Max(Lobe(tr, phase), Lobe(tr, phase + 0.5));
            double el = BASE_LEVEL * breathe + (1.0 - BASE_LEVEL) * ll;
            double er = BASE_LEVEL * breathe + (1.0 - BASE_LEVEL) * lr;
            double hotl = ll * ll * ll * 0.55;
            double hotr = lr * lr * lr * 0.55;
            for (int r = 0; r < glowDepth; r++)
            {
                double pr = prof[r] * vis * modeGain * glowGain;
                gpix[y * gw + r] = PackGlowHot((int)(255.0 * pr * el + 0.5), hotl);
                gpix[y * gw + (gw - 1 - r)] = PackGlowHot((int)(255.0 * pr * er + 0.5), hotr);
            }
        }
        // 星尘：顺着两道流光的尾巴撒几颗会眨眼的小星点
        double nowMs = now.TimeOfDay.TotalMilliseconds;
        double[] offs = { 0.010, 0.022, 0.036, 0.054 };
        for (int k = 0; k < 2; k++)
        {
            for (int j = 0; j < offs.Length; j++)
            {
                double tt = phase + (k == 0 ? 0 : 0.5) - offs[j];
                tt -= Math.Floor(tt);
                double tw = 0.55 + 0.45 * Math.Sin(nowMs / 1000.0 * 2.2 + j * 1.9 + k * 2.3);
                double inten = vis * glowGain * (0.45 + 0.45 * tw) * (1.0 - j * 0.16);
                int sp = (int)(tt * P);
                int d = 5 + ((j * 7 + k * 5) % 13);
                int sx, sy;
                if (sp < gw) { sx = sp; sy = d; }
                else if (sp < gw + gh) { sx = gw - 1 - d; sy = sp - gw; }
                else if (sp < 2 * gw + gh) { sx = gw - 1 - (sp - gw - gh); sy = gh - 1 - d; }
                else { sx = d; sy = gh - 1 - (sp - 2 * gw - gh); }
                AddSparkle(sx, sy, inten);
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

// 全局热键 Ctrl+Alt+Space 唤起的一行输入条：用户主动按下才抢焦点；Enter 发送、Esc 关闭。
class InputBar : Form
{
    readonly TextBox box;
    readonly Font chipFont;
    readonly System.Windows.Forms.Timer chipTimer;
    int hoverChip = -1;
    float hoverSend, hoverClose;
    bool wasActivated;
    bool drawerMode = false;
    bool showInCapture = false;
    public event Action<string> Submitted;
    public event Action Cancelled;
    public event Action Dismissed;

    public InputBar(FontFamily family, float scale = 1f)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(248, 248, 252);
        Width = 620;
        Height = 50;
        DoubleBuffered = true;
        KeyPreview = true;

        box = new TextBox();
        box.BorderStyle = BorderStyle.None;
        box.BackColor = Color.FromArgb(248, 248, 252);
        box.ForeColor = Color.FromArgb(28, 28, 34);
        box.Font = new Font(family, 11.5f * scale, FontStyle.Regular, GraphicsUnit.Point);
        box.Location = new Point(18, 13);
        box.Width = 432;
        KeyDown += Box_KeyDown;
        Controls.Add(box);

        chipFont = new Font(family, 10f * scale, FontStyle.Regular, GraphicsUnit.Point);
        MouseMove += (s, e) => { int h = ChipAt(e.Location); if (h != hoverChip) { hoverChip = h; Cursor = h >= 0 ? Cursors.Hand : Cursors.Default; } };
        MouseLeave += (s, e) => { hoverChip = -1; Cursor = Cursors.Default; };
        MouseClick += (s, e) =>
        {
            if (e.Button != MouseButtons.Left) return;
            int h = ChipAt(e.Location);
            if (h == 0) Submit(); else if (h == 1) Cancel();
        };
        chipTimer = new System.Windows.Forms.Timer { Interval = 16 };
        chipTimer.Tick += (s, e) =>
        {
            bool changed = false;
            hoverSend = StepHover(hoverSend, hoverChip == 0, ref changed);
            hoverClose = StepHover(hoverClose, hoverChip == 1, ref changed);
            if (changed) Invalidate();
        };
        chipTimer.Start();
    }

    public void SetCaptureVisible(bool show)
    {
        showInCapture = show;
        ApplyCaptureAffinity();
    }

    void ApplyCaptureAffinity()
    {
        if (!IsHandleCreated) return;
        try { Native.SetWindowDisplayAffinity(Handle, showInCapture ? 0u : 0x11u); } catch { }
    }

    public void SetDrawerMode(bool on)
    {
        if (drawerMode == on) return;
        drawerMode = on;
        if (on)
        {
            Width = 388; Height = 38;
            box.Left = 14; box.Top = 8; box.Width = 222;
            box.BackColor = Color.FromArgb(38, 42, 53); box.ForeColor = Color.FromArgb(235, 238, 246);
        }
        else
        {
            Width = 620; Height = 50;
            box.Left = 18; box.Top = 13; box.Width = 432;
            box.BackColor = Color.FromArgb(248, 248, 252); box.ForeColor = Color.FromArgb(28, 28, 34);
        }
        Invalidate();
    }

    static float StepHover(float cur, bool on, ref bool changed)
    {
        float target = on ? 1f : 0f;
        if (Math.Abs(cur - target) < 0.002f) return target;
        changed = true;
        return cur + (target - cur) * 0.22f;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyCaptureAffinity();
        try { Native.SendMessage(box.Handle, 0x1501, new IntPtr(1), "和我说点什么…（发送到当前会话）"); } catch { }
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        try
        {
            using (var path = Rounded(0, 0, Width, Height, 16f)) { Region = new Region(path); }
        }
        catch { }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = Rounded(0.5f, 0.5f, Width - 1f, Height - 1f, 16f))
        using (var bg = new LinearGradientBrush(new PointF(0, 0), new PointF(0, Height),
            drawerMode ? Color.FromArgb(42, 46, 58) : Color.FromArgb(252, 254, 255),
            drawerMode ? Color.FromArgb(33, 36, 46) : Color.FromArgb(233, 239, 249)))
            g.FillPath(bg, path);
        using (var path = Rounded(0.5f, 0.5f, Width - 1f, Height - 1f, 16f))
        {
            using (var pen = new Pen(drawerMode ? Color.FromArgb(72, 79, 96) : Color.FromArgb(172, 183, 201), 1.1f)) g.DrawPath(pen, path);
            using (var hl = new Pen(drawerMode ? Color.FromArgb(46, 55, 70) : Color.FromArgb(210, 255, 255, 255), 1.2f))
                g.DrawLine(hl, 18, 1.7f, Width - 18, 1.7f);
        }
        DrawButtonChip(g, SendRect(), "发送", hoverSend, true);
        DrawButtonChip(g, CloseRect(), "关闭", hoverClose, false);
    }

    Rectangle CloseRect() { return new Rectangle(Width - 16 - 62, 11, 62, 28); }
    Rectangle SendRect() { return new Rectangle(Width - 16 - 62 - 8 - 62, 11, 62, 28); }
    int ChipAt(Point p)
    {
        if (SendRect().Contains(p)) return 0;
        if (CloseRect().Contains(p)) return 1;
        return -1;
    }

    void DrawButtonChip(Graphics g, Rectangle r, string text, float hov, bool primary)
    {
        hov = Math.Max(0f, Math.Min(1f, hov));
        float s = 1f + 0.055f * hov;
        float cx = r.X + r.Width / 2f, cy = r.Y + r.Height / 2f;
        var st = g.Save();
        g.TranslateTransform(cx, cy - 1.1f * hov);
        g.ScaleTransform(s, s);
        g.TranslateTransform(-cx, -cy);
        Color fillA, fillB, borderA, borderB, inkA, inkB;
        if (drawerMode)
        {
            fillA = primary ? Color.FromArgb(53, 86, 121) : Color.FromArgb(56, 61, 75);
            fillB = primary ? Color.FromArgb(45, 72, 103) : Color.FromArgb(47, 51, 63);
            borderA = primary ? Color.FromArgb(79, 112, 148) : Color.FromArgb(86, 94, 112);
            borderB = primary ? Color.FromArgb(68, 99, 132) : Color.FromArgb(74, 82, 99);
            inkA = primary ? Color.FromArgb(235, 243, 255) : Color.FromArgb(179, 188, 205);
            inkB = primary ? Color.FromArgb(244, 249, 255) : Color.FromArgb(190, 198, 214);
        }
        else
        {
            fillA = primary ? Color.FromArgb(228, 242, 255) : Color.FromArgb(240, 244, 249);
            fillB = primary ? Color.FromArgb(206, 231, 255) : Color.FromArgb(224, 232, 243);
            borderA = primary ? Color.FromArgb(180, 214, 241) : Color.FromArgb(199, 211, 226);
            borderB = primary ? Color.FromArgb(143, 193, 235) : Color.FromArgb(163, 182, 205);
            inkA = primary ? Color.FromArgb(26, 52, 74) : Color.FromArgb(78, 92, 110);
            inkB = primary ? Color.FromArgb(18, 40, 62) : Color.FromArgb(55, 70, 90);
        }
        using (var pth = Rounded(r.X, r.Y, r.Width, r.Height, 10f))
        {
            using (var bg = new SolidBrush(MixColor(fillA, fillB, hov))) g.FillPath(bg, pth);
            using (var pen = new Pen(MixColor(borderA, borderB, hov), 1f + 0.25f * hov)) g.DrawPath(pen, pth);
        }
        using (var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
        using (var ink = new SolidBrush(MixColor(inkA, inkB, hov)))
        {
            var ts = g.Save();
            g.TranslateTransform(cx, cy - 1f);
            g.ScaleTransform(1f + 0.06f * hov, 1f + 0.06f * hov);
            g.TranslateTransform(-cx, -cy + 1f);
            g.DrawString(text, chipFont, ink, r, fmt);
            g.Restore(ts);
        }
        g.Restore(st);
    }

    static Color MixColor(Color a, Color b, float t)
    {
        t = Math.Max(0f, Math.Min(1f, t));
        return Color.FromArgb(a.A + (int)((b.A - a.A) * t), a.R + (int)((b.R - a.R) * t), a.G + (int)((b.G - a.G) * t), a.B + (int)((b.B - a.B) * t));
    }

    public void FocusBox() { box.Focus(); box.Select(box.TextLength, 0); }

    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        wasActivated = true;
    }

    protected override void OnDeactivate(EventArgs e)
    {
        base.OnDeactivate(e);
        if (!wasActivated || !Visible) return;
        wasActivated = false;
        box.Text = "";
        var h = Dismissed;
        if (h != null) h();
    }

    void Box_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.Enter)
        {
            e.SuppressKeyPress = true;
            Submit();
        }
        else if (e.KeyCode == Keys.Escape)
        {
            e.SuppressKeyPress = true;
            Cancel();
        }
    }

    void Submit()
    {
        string text = box.Text.Trim();
        if (text.Length == 0) return;
        box.Text = "";
        var h = Submitted;
        if (h != null) h(text);
    }

    void Cancel()
    {
        box.Text = "";
        var h = Cancelled;
        if (h != null) h();
    }

    static GraphicsPath Rounded(float x, float y, float w, float h, float r)
    {
        var p = new GraphicsPath();
        p.AddArc(x, y, r * 2, r * 2, 180, 90);
        p.AddArc(x + w - r * 2, y, r * 2, r * 2, 270, 90);
        p.AddArc(x + w - r * 2, y + h - r * 2, r * 2, r * 2, 0, 90);
        p.AddArc(x, y + h - r * 2, r * 2, r * 2, 90, 90);
        p.CloseFigure();
        return p;
    }
}

// 悬停圆团时出现在它左侧的小动作条：「说句话」；忙的时候再加「停」。
class ActionStrip : Form
{
    public event Action TalkRequested;
    public event Action StopRequested;

    readonly Font font;
    bool busy;
    int queue;
    int hoverButton; // 0 none, 1 talk, 2 stop

    public ActionStrip(FontFamily family)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(248, 248, 252);
        DoubleBuffered = true;
        Height = 46;
        Width = 114;
        font = new Font(family, 10.5f, FontStyle.Regular, GraphicsUnit.Point);
        MouseMove += (s, e) => UpdateHover(e.Location);
        MouseLeave += (s, e) => { hoverButton = 0; Invalidate(); };
        MouseClick += (s, e) =>
        {
            if (e.Button != MouseButtons.Left) return;
            if (TalkRect().Contains(e.Location)) { var h = TalkRequested; if (h != null) h(); return; }
            if (busy && StopRect().Contains(e.Location)) { var h = StopRequested; if (h != null) h(); return; }
        };
    }

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= 0x08000000 | 0x80; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            return cp;
        }
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        try { using (var path = RoundRect(0, 0, Width, Height, 16f)) { Region = new Region(path); } } catch { }
    }

    public void SetBusy(bool isBusy, int q)
    {
        int oldW = Width;
        busy = isBusy;
        queue = q;
        Width = busy ? 190 : 114;
        if (Visible) Left += oldW - Width;
        Invalidate();
    }

    Rectangle TalkRect() { return new Rectangle(10, 8, 94, 30); }
    Rectangle StopRect() { return new Rectangle(10 + 94 + 8, 8, 58, 30); }

    void UpdateHover(Point p)
    {
        int h = 0;
        if (TalkRect().Contains(p)) h = 1;
        else if (busy && StopRect().Contains(p)) h = 2;
        if (h != hoverButton) { hoverButton = h; Cursor = h > 0 ? Cursors.Hand : Cursors.Default; Invalidate(); }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = RoundRect(0.5f, 0.5f, Width - 1f, Height - 1f, 16f))
        using (var pen = new Pen(Color.FromArgb(190, 194, 206), 1f))
            g.DrawPath(pen, path);

        DrawButton(g, TalkRect(), "说句话", hoverButton == 1,
            Color.FromArgb(228, 242, 255), Color.FromArgb(180, 214, 241), Color.FromArgb(26, 52, 74), Color.FromArgb(206, 231, 252));
        if (busy)
            DrawButton(g, StopRect(), "停", hoverButton == 2,
                Color.FromArgb(255, 228, 234), Color.FromArgb(241, 179, 194), Color.FromArgb(166, 49, 72), Color.FromArgb(255, 208, 218));
    }

    void DrawButton(Graphics g, Rectangle r, string text, bool hover, Color bg, Color border, Color ink, Color hoverBg)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = RoundRect(r.X, r.Y, r.Width, r.Height, 10f))
        using (var b = new SolidBrush(hover ? hoverBg : bg))
        using (var p = new Pen(border, 1f))
        {
            g.FillPath(b, path);
            g.DrawPath(p, path);
        }
        using (var f = new Font(font.FontFamily, 10f, FontStyle.Regular, GraphicsUnit.Point))
        using (var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
        using (var inkBrush = new SolidBrush(ink))
            g.DrawString(text, f, inkBrush, r, fmt);
    }

    static GraphicsPath RoundRect(float x, float y, float w, float h, float r)
    {
        var p = new GraphicsPath();
        p.AddArc(x, y, r * 2, r * 2, 180, 90);
        p.AddArc(x + w - r * 2, y, r * 2, r * 2, 270, 90);
        p.AddArc(x + w - r * 2, y + h - r * 2, r * 2, r * 2, 0, 90);
        p.AddArc(x, y + h - r * 2, r * 2, r * 2, 90, 90);
        p.CloseFigure();
        return p;
    }
}
