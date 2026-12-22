// screen-act overlay · 透明 / 点击穿透 / 不抢焦点
// 行协议（stdin, UTF-8）：
//   STATUS <icon>|<text>     可选 icon：spin / ok / warn / chat / hand
//   SAY <mood>|<emoji>|<text>  圆团说话；mood（V2+）：neutral(待机) happy thinking surprised grateful，V3 另有 sleepy curious shy；emoji：happy think shy idea wave cheer 或 -
//   MOOD <mood>              只换圆团表情
//   COMPANION <x> <y>        移动圆团（屏幕像素，圆心）；不传则回右下角
//   HIDE / SHOW              隐藏 / 显示圆团
//   CLEAR                    清掉光标/气泡/状态
//   QUIT                     退出
// 参数：argv[0] = 素材目录（lib/overlay/assets）
//
// 渲染：主 overlay 用 UpdateLayeredWindow 逐像素 alpha（每帧渲染到 Format32bppPArgb 离屏位图再提交），
// 圆团边缘保留真抗锯齿，光晕是连续半透明渐变；计时器直接驱动 RenderFrame，不依赖 layered window 的 WM_PAINT。
// 素材：Twemoji（CC-BY 4.0）、Phosphor Icons（MIT）、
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
using System.Diagnostics;

[assembly: System.Reflection.AssemblyTitle("screen-act")]
[assembly: System.Reflection.AssemblyProduct("screen-act")]
[assembly: System.Reflection.AssemblyCompany("screen-act")]
[assembly: System.Reflection.AssemblyDescription("screen-act 桌面小伙伴")]
[assembly: System.Reflection.AssemblyFileVersion("0.63.5.0")]
[assembly: System.Reflection.AssemblyVersion("0.63.5.0")]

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
    static readonly Dictionary<string, Bitmap> CompanionShapes = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> BlobTinted = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> CompanionShadows = new Dictionary<string, Bitmap>();
    static string loadedCompanionFamily = "";
    static readonly Dictionary<string, Bitmap> Emojis = new Dictionary<string, Bitmap>();
    static readonly Dictionary<string, Bitmap> Icons = new Dictionary<string, Bitmap>();
    static PrivateFontCollection bubbleFonts;
    static FontFamily bubbleFamily;

    const float COMP_SIZE = 96f;          // 圆团基准尺寸
    const int PROTOCOL_VERSION = 1;       // 行协议版本（v0.58.0 起启动先发 HELLO N 再 READY；改协议就 +1）
    float CSize { get { return COMP_SIZE * cfgCompanionScale; } }
    const float EMOJI_SIZE = 30f;

    Font fontLabel;
    Font fontBubble;


    string statusText = "";
    string statusIcon = "spin";
    DateTime statusUntil = DateTime.MinValue;

    // P5: short-lived target / candidate highlight (screen coordinates, physical pixels).
    RectangleF[] highlightRects = new RectangleF[0];
    DateTime highlightUntil = DateTime.MinValue;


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
    bool companionVisible = false; // wait for CONFIG show=1 + shape: avoid flashing v1 blob before v2 loads
    float compCx = 0, compCy = 0;      // 0 表示还没算过 → 用右下角默认位置
    string mood = "neutral";
    static Dictionary<string, Bitmap> emotionSymbols = new Dictionary<string, Bitmap>();
    static Dictionary<string, Bitmap> emotionSymbolsV1 = new Dictionary<string, Bitmap>();
    static Dictionary<string, Bitmap> emotionSymbolsV3 = new Dictionary<string, Bitmap>();
    static Dictionary<string, Bitmap> emotionSymbolsV4 = new Dictionary<string, Bitmap>();
    Dictionary<string, DateTime> emotionCool = new Dictionary<string, DateTime>();
    string emotionKey = "";
    DateTime emotionStart = DateTime.MinValue;
    DateTime emotionUntil = DateTime.MinValue;
    bool moodFromSay = false;
    DateTime moodSince = DateTime.MinValue; // SAY 临时表情：气泡过期后回 neutral；MOOD 命令长期表情不受影响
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
    DateTime pressStartedAt = DateTime.MinValue;
    bool longPressHandled = false;
    // V3 互动反应层（只覆盖绘制，不写 host 的 mood）：pet / drag / drop / long
    string reactKind = "";
    DateTime reactAt = DateTime.MinValue;
    DateTime reactUntil = DateTime.MinValue;
    DateTime nextPetAt = DateTime.MinValue;
    bool hoverInsidePrev = false;
    bool wasDraggingPrev = false;
    DateTime nextIdleAt = DateTime.MinValue;
    readonly Random idleRng = new Random();
    bool settling = false;
    float pressX, pressY, dragOffsetX, dragOffsetY, dragTargetX, dragTargetY;
    float dragVelX = 0, dragVelY = 0, glideVelX = 0, glideVelY = 0;
    long lastPaintTicks = 0;
    float bobLevel = 1f;
    float hoverScale = 1f;
    float hoverLift = 0f;
    float companionTilt = 0f;
    bool chipHovered = false;
    string lastSeenMood = "";
    DateTime blinkBridgeAt = DateTime.MinValue;
    string blinkFromMood = "";
    // 设置页传下来的偏好（默认 = v0.18.3 的样子）
    string cfgGlow = "soft";
    string cfgCompanionColor = "original";
    string cfgCompanionShape = "doll_red";
    float cfgCompanionScale = 1.2f;
    bool cfgShowInCapture = false;
    bool cfgReduceMotion = false;
    string cfgMoodRichness = "standard";
    bool cfgFullscreenYield = true;
    bool cfgTopmostReassert = true;
    bool cfgTrayStatus = true;
    bool cfgLookGlow = true;
    string cfgBubbleMaterial = "cloud";
    int cfgBubbleOpacity = 100;
    string cfgLookGlowTheme = "classic";
    string cfgLookGlowWidth = "thick";
    string cfgLookGlowSpeed = "calm";
    string cfgLookGlowStrength = "standard";
    float cfgFontScale = 1f;
    DateTime bounceAt = DateTime.MinValue;
    DateTime nextBlinkAt = DateTime.MinValue;
    bool windowClickable = false;
    // v0.33：全屏/置顶遮挡让路。全屏外部窗口在前台时圆团暂时让位；
    // 窗口化 topmost 窗口压住圆团时加速重举；实在被盖/让位时用托盘提示兜底状态。
    bool yieldedToFullscreen = false;
    DateTime nextOcclusionCheck = DateTime.MinValue;
    DateTime nextIdleReport = DateTime.MinValue;
    Native.HookProc mouseHookProc, keyboardHookProc;
    IntPtr mouseHook = IntPtr.Zero, keyboardHook = IntPtr.Zero;
    int lastRealUserInputTick = Environment.TickCount;
    long lastRealUserInputQpc = 0;
    long lastReportedRealInputQpc = 0;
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
    // 空闲时没有必要 60fps 重绘整张虚拟屏。只有真实动画/交互窗口走 16ms，
    // 纯待机（只剩很慢的呼吸/眨眼计时）降到 250ms；输入、命令和悬停会立刻提速。
    const int RENDER_FRAME_MS = 16;
    const int RENDER_AMBIENT_MS = 33;
    const int RENDER_IDLE_WATCH_MS = 200;
    bool idleWatchMode = false;
    bool gestureActive = false;
    bool idleEligibleNow = false;
    DateTime idleWakeAt = DateTime.MaxValue;
    System.Windows.Forms.Timer renderTimer;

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
                foreach (var _ep in new[] { new KeyValuePair<string,string>("thinking","emotion-thinking.png"), new KeyValuePair<string,string>("surprised","emotion-surprised.png"), new KeyValuePair<string,string>("happy","emotion-happy.png"), new KeyValuePair<string,string>("grateful","emotion-grateful.png"), new KeyValuePair<string,string>("sleepy","emotion-sleepy.png"), new KeyValuePair<string,string>("curious","emotion-curious.png"), new KeyValuePair<string,string>("shy","emotion-shy.png") }) { var _epath = Path.Combine(assetsDir, _ep.Value); if (File.Exists(_epath)) { using (var _eimg = Image.FromFile(_epath)) emotionSymbols[_ep.Key] = new Bitmap(_eimg); } }
                foreach (var _ep in new[] { new KeyValuePair<string,string>("thinking","emotion-v3-thinking.png"), new KeyValuePair<string,string>("surprised","emotion-v3-surprised.png"), new KeyValuePair<string,string>("happy","emotion-v3-happy.png"), new KeyValuePair<string,string>("grateful","emotion-v3-grateful.png"), new KeyValuePair<string,string>("sleepy","emotion-v3-sleepy.png"), new KeyValuePair<string,string>("curious","emotion-v3-curious.png") }) { var _epath = Path.Combine(assetsDir, _ep.Value); if (File.Exists(_epath)) { using (var _eimg = Image.FromFile(_epath)) emotionSymbolsV3[_ep.Key] = new Bitmap(_eimg); } }
                foreach (var _ek in new[] { "thinking", "surprised", "happy", "grateful", "sleepy", "curious" }) { var _epath4 = Path.Combine(assetsDir, "emotion-v4-" + _ek + ".png"); if (File.Exists(_epath4)) { using (var _eimg4 = Image.FromFile(_epath4)) emotionSymbolsV4[_ek] = new Bitmap(_eimg4); } }
                foreach (var _ek1 in new[] { "thinking", "surprised", "happy", "grateful", "sleepy", "curious", "shy" }) { var _epath1 = Path.Combine(assetsDir, "emotion-v1-" + _ek1 + ".png"); if (File.Exists(_epath1)) { using (var _eimg1 = Image.FromFile(_epath1)) emotionSymbolsV1[_ek1] = new Bitmap(_eimg1); } }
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


    static void LoadCompanionShape(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path);
        if (!name.StartsWith("companion-", StringComparison.Ordinal)) return;
        string rest = name.Substring("companion-".Length);
        int dash = rest.IndexOf('-');
        if (dash <= 0) return;
        string shape = rest.Substring(0, dash), mood = rest.Substring(dash + 1);
        if (shape != "star" && shape != "cloud" && !IsModernShapeKey(shape)) return;
        using (var img = Image.FromFile(path))
        {
            CompanionShapes[shape + "|" + mood] = new Bitmap(img);
        }
    }

    // 只常驻当前形象的一套帧。原来启动时把 9 个形象共四百多张 PNG 全解成位图，
    // 内存里约 100MB；换颜色/换形象的派生缓存也一起清，避免越逛越大。
    static void DisposeCompanionDerivedCaches()
    {
        foreach (var b in BlobTinted.Values) { try { b.Dispose(); } catch { } }
        BlobTinted.Clear();
        foreach (var b in CompanionShadows.Values) { try { b.Dispose(); } catch { } }
        CompanionShadows.Clear();
    }

    static void EnsureCompanionFamily(string shapeKey)
    {
        if (shapeKey != "star" && shapeKey != "cloud" && !IsModernShapeKey(shapeKey))
        {
            if (loadedCompanionFamily.Length > 0)
            {
                foreach (var b in CompanionShapes.Values) { try { b.Dispose(); } catch { } }
                CompanionShapes.Clear();
                DisposeCompanionDerivedCaches();
                loadedCompanionFamily = "";
            }
            return;
        }
        if (loadedCompanionFamily == shapeKey) return;
        foreach (var b in CompanionShapes.Values) { try { b.Dispose(); } catch { } }
        CompanionShapes.Clear();
        DisposeCompanionDerivedCaches();
        loadedCompanionFamily = shapeKey;
        if (assetsDir.Length == 0) return;
        foreach (var sf in Directory.GetFiles(assetsDir, "companion-" + shapeKey + "-*.png")) LoadCompanionShape(sf);
    }

    static double[] EmotionFrames(string k)
    {
        if (k == "surprised") return new double[] { 60, 70, 80 };
        if (k == "happy") return new double[] { 80, 100, 140 };
        if (k == "grateful") return new double[] { 100, 120, 150 };
        return new double[] { 90, 90, 120 };
    }

    bool MoodKeyAllowed(string m)
    {
        return m == "neutral" || m == "happy" || m == "joyful" || m == "thinking"
            || m == "surprised" || m == "grateful" || m == "sleepy" || m == "curious" || m == "shy";
    }

    void TriggerEmotionSymbol(string k)
    {
        if (!IsModernShapeKey(cfgCompanionShape)) { emotionKey = ""; return; }
        var symbolsForShape = IsClassicShapeKey(cfgCompanionShape) ? emotionSymbolsV1 : (IsV3ShapeKey(cfgCompanionShape) ? emotionSymbolsV3 : (IsV4ShapeKey(cfgCompanionShape) ? emotionSymbolsV4 : emotionSymbols));
        if (k == "neutral" || !symbolsForShape.ContainsKey(k)) { emotionKey = ""; return; }
        // V2 / V3 / V4 共用：thinking 情绪符号常驻到思考结束（下一次 MOOD 把它换掉或清掉），不按形状分叉。
        if (k == "thinking") { emotionKey = k; emotionStart = DateTime.Now; emotionUntil = DateTime.MaxValue; return; }
        if (emotionKey == k && DateTime.Now < emotionUntil) return;
        DateTime last;
        if (emotionCool.TryGetValue(k, out last) && (DateTime.Now - last).TotalMilliseconds < (k == "surprised" ? 5000 : k == "happy" ? 8000 : 6000))
        {
            if (emotionKey != k) emotionKey = "";
            return;
        }
        emotionCool[k] = DateTime.Now;
        emotionKey = k; emotionStart = DateTime.Now;
        emotionUntil = DateTime.Now.AddMilliseconds(k == "surprised" ? 1400 : k == "happy" ? 1800 : 1600);
    }

    // 「现代代际」= V1 升级版（经典三只）+ V2 起。共享 richMood、眨眼、情绪触发等；
    // V1 的换色仍走原来的绿色本体 HSV 路径（softTint 只对 V2+ 生效）。
    static bool IsModernShapeKey(string shapeKey)
    {
        return shapeKey == "blob" || shapeKey == "star" || shapeKey == "cloud"
            || shapeKey == "cat" || shapeKey == "ghost" || shapeKey == "pig"
            || shapeKey == "sheep" || shapeKey == "hamster" || shapeKey == "sloth"
            || shapeKey == "doll_red" || shapeKey == "doll_gray" || shapeKey == "doll_plum";
    }
    static bool IsClassicShapeKey(string shapeKey)
    {
        return shapeKey == "blob" || shapeKey == "star" || shapeKey == "cloud";
    }
    static bool IsV2PlusShapeKey(string shapeKey)
    {
        return shapeKey == "cat" || shapeKey == "ghost" || shapeKey == "pig"
            || shapeKey == "sheep" || shapeKey == "hamster" || shapeKey == "sloth"
            || shapeKey == "doll_red" || shapeKey == "doll_gray" || shapeKey == "doll_plum";
    }
    static bool IsV3ShapeKey(string shapeKey)
    {
        return shapeKey == "sheep" || shapeKey == "hamster" || shapeKey == "sloth";
    }
    static bool IsV4ShapeKey(string shapeKey)
    {
        return shapeKey == "doll_red" || shapeKey == "doll_gray" || shapeKey == "doll_plum";
    }
    static readonly int[] SHEEP_IDLE_MS = { 80, 100, 110, 110, 105, 100, 95, 95, 90, 90, 90, 90 };
    static readonly int[] HAMSTER_IDLE_MS = { 110, 110, 115, 115, 110, 110, 110, 110, 110, 110, 110, 110, 110, 105, 100 };
    static readonly int[] SLOTH_IDLE_MS = { 110, 110, 110, 110, 120, 120, 120, 120, 120, 120, 120, 120, 110, 100, 100 };
    // V2「奶白软团三只」对齐 V3：各有自己的待机招牌（卷尾巴轻摆 / 风里轻荡 / 小翅膀轻扇）
    static readonly int[] CAT_IDLE_MS = { 80, 90, 95, 100, 100, 95, 90, 90, 95, 100, 95, 90 };
    static readonly int[] GHOST_IDLE_MS = { 95, 100, 105, 105, 100, 95, 95, 95, 100, 100, 100, 95 };
    static readonly int[] PIG_IDLE_MS = { 90, 95, 100, 100, 95, 90, 90, 90, 95, 95, 95, 90 };
    // V4「玩偶系列 · 垂耳兔」：交图是 6 张关键姿态，按柔和的节奏铺成约 1.1s / 2.2s。
    static readonly int[] DOLL_IDLE_MS = { 150, 170, 200, 220, 200, 160 };
    static readonly int[] DOLL_LONG_MS = { 250, 300, 400, 500, 450, 300 };
    // V1 升级：经典三只共用的 12 帧轻待机招牌，约 1.13s（果冻轻弹 / 星星轻摇 / 云朵轻飘）。
    static readonly int[] CLASSIC_IDLE_MS = { 90, 90, 95, 100, 100, 95, 90, 90, 95, 100, 95, 90 };
    static int TotalMs(int[] arr) { int n = 0; for (int i = 0; i < arr.Length; i++) n += arr[i]; return n; }
    static int IdleFrameAt(double t, int[] arr)
    {
        double acc = 0;
        for (int i = 0; i < arr.Length; i++) { acc += arr[i]; if (t < acc) return i + 1; }
        return 0;
    }
    int IdleTotalMs(string shapeKey)
    {
        if (shapeKey == "cat") return TotalMs(CAT_IDLE_MS);
        if (shapeKey == "ghost") return TotalMs(GHOST_IDLE_MS);
        if (shapeKey == "pig") return TotalMs(PIG_IDLE_MS);
        if (shapeKey == "sheep") return TotalMs(SHEEP_IDLE_MS);
        if (shapeKey == "hamster") return TotalMs(HAMSTER_IDLE_MS);
        if (shapeKey == "sloth") return TotalMs(SLOTH_IDLE_MS);
        if (IsClassicShapeKey(shapeKey)) return TotalMs(CLASSIC_IDLE_MS);
        if (IsV4ShapeKey(shapeKey)) return TotalMs(DOLL_IDLE_MS);
        return 0;
    }
    bool IsV2Companion()
    {
        return IsModernShapeKey(cfgCompanionShape);
    }

    // P15：抽屉按 DPI 的 CSS 逻辑尺寸换算。设计基准 280 CSS 宽（150% 下 = 420 物理，跟旧值一致）。
    float overlayUiScale = 0f;
    float UiScale()
    {
        if (overlayUiScale > 0f) return overlayUiScale;
        try { using (var gr = Graphics.FromHwnd(Handle)) overlayUiScale = Math.Max(0.75f, gr.DpiX / 96f); }
        catch { overlayUiScale = 1f; }
        return overlayUiScale;
    }

    // ---------- 小伙伴的形象：配色 ----------
    // 原始素材是绿色本体 + 深色五官 + 蓝色泪滴。只对绿色像素做 HSV 色相/饱和/明度换算，
    // 所以换色后眼睛和泪滴仍保持原样，六个情绪表情也会一起换色。
    static bool TryCompanionHex(string key, out Color c)
    {
        c = Color.Empty;
        if (string.IsNullOrEmpty(key) || key.Length != 7 || key[0] != '#') return false;
        try { c = Color.FromArgb(255, Convert.ToInt32(key.Substring(1, 2), 16), Convert.ToInt32(key.Substring(3, 2), 16), Convert.ToInt32(key.Substring(5, 2), 16)); return true; } catch { return false; }
    }

    static Color LightenCompanion(Color c, int pctWhite)
    {
        int p = Math.Max(0, Math.Min(100, pctWhite));
        return Color.FromArgb(255, (byte)((c.R * (100 - p) + 255 * p) / 100), (byte)((c.G * (100 - p) + 255 * p) / 100), (byte)((c.B * (100 - p) + 255 * p) / 100));
    }

    static Color CompanionBodyColor(string key)
    {
        Color hex; if (TryCompanionHex(key, out hex)) return LightenCompanion(hex, 25);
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
        Color hex; if (TryCompanionHex(key, out hex)) return LightenCompanion(hex, 30);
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
        Color hex; if (TryCompanionHex(key, out hex)) return hex;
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
        EnsureCompanionFamily(shapeKey);
        if (IsModernShapeKey(shapeKey))
            if (!CompanionShapes.TryGetValue(shapeKey + "|" + moodKey, out src)) CompanionShapes.TryGetValue(shapeKey + "|neutral", out src);
        // V4 玩偶系列不参与调色：无论当前配置里残留什么配色，都直接画原画。
        if (src == null || colorKey == "original" || IsV4ShapeKey(shapeKey)) return src;
        string cacheKey = shapeKey + "|" + colorKey + "|" + moodKey;
        Bitmap cached;
        if (BlobTinted.TryGetValue(cacheKey, out cached)) return cached;
        bool softTint = IsV2PlusShapeKey(shapeKey);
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
                    float avg = (r + g + b) / 3f, warm = r - b;
                    float mask = Math.Max(0f, Math.Min(1f, (avg - 120f) / 70f)) * Math.Max(0f, Math.Min(1f, (34f - warm) / 12f)) * Math.Max(0f, Math.Min(1f, warm / 8f));
                    if (mask > 0f)
                    {
                        float lum = avg / 247.7f;
                        int nr = Math.Min(255, (int)Math.Round(r + (target.R * lum - r) * mask));
                        int ng = Math.Min(255, (int)Math.Round(g + (target.G * lum - g) * mask));
                        int nb = Math.Min(255, (int)Math.Round(b + (target.B * lum - b) * mask));
                        px[i] = (a << 24) | (nr << 16) | (ng << 8) | nb;
                    }
                    // V3：特色点缀（奶油黄、焦糖线、卷角、描边/鼻子等）一律不跟着换色——只染奶白本体；
                    // V2 保留原来的深色随色阶变化。
                    else if (!IsV3ShapeKey(shapeKey) && tv < 0.8f && warm >= 18f && avg >= 65f && avg < 240f)
                    {
                        float k = Math.Max(0.3f, Math.Min(0.75f, avg / 200f));
                        int or = Math.Min(255, (int)Math.Round(target.R * k));
                        int og = Math.Min(255, (int)Math.Round(target.G * k));
                        int ob = Math.Min(255, (int)Math.Round(target.B * k));
                        px[i] = (a << 24) | (or << 16) | (og << 8) | ob;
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
        renderTimer = new System.Windows.Forms.Timer();
        renderTimer.Interval = RENDER_FRAME_MS;
        renderTimer.Tick += (s, e) => OnFrameTick();
        renderTimer.Start();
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
        lookGlow.SetReduceMotion(cfgReduceMotion);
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
        // 全局热键由 设置→小伙伴设置→全局热键 配置；CONFIG 里会带 hinput/hvoice/hstop。
        ApplyHotkeysFromConfig();
        InstallUserInputHooks();
        InitDrawerWeb();
        stdout.WriteLine("HELLO " + PROTOCOL_VERSION);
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
            // 让路：连抽屉 / 输入条 / 提示条 / 看屏光都收起来，不跟外部全屏抢。
            drawerOpen = false;
            drawerAnim = 0f;
            drawerRect = RectangleF.Empty;
            drawerCloseRect = RectangleF.Empty;
            chatScrollFromBottom = 0f;
            CloseInputBar();
            HideActionStrip();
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
            trayOwnedIcon = SystemIcons.Application;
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
        if (moodFromSay && (sayText.Length == 0 || now >= sayUntil)) { if ((DateTime.Now - moodSince).TotalMilliseconds >= 600) { mood = "neutral"; moodSince = DateTime.Now; moodFromSay = false; } }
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
            drawerWeb.DefaultBackgroundColor = drawerBgTheme == "dark" ? Color.FromArgb(23, 24, 28) : Color.White;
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
                            else if (msg == "voicecancel") stdout.WriteLine("VOICE_CANCEL");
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
                        try { drawerWeb.DefaultBackgroundColor = drawerBgTheme == "dark" ? Color.FromArgb(23, 24, 28) : Color.White; } catch { }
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
        try { BeginInvoke(new Action(() => { Apply(line); Invalidate(); RequestFrame(); })); }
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
                        else if (k == "glow") { if ((v == "off" || v == "soft" || v == "strong") && cfgGlow != v) { cfgGlow = v; DisposeCompanionDerivedCaches(); } }
                        else if (k == "color") { if (((v.Length == 7 && v[0] == '#') || v == "original" || v == "ocean" || v == "lavender" || v == "peach" || v == "amber" || v == "sakura" || v == "cloud" || v == "mint" || v == "butter" || v == "cocoa") && cfgCompanionColor != v) { cfgCompanionColor = v; DisposeCompanionDerivedCaches(); } }
                        else if (k == "shape") { if (v == "blob" || v == "star" || v == "cloud" || IsModernShapeKey(v)) { cfgCompanionShape = v; emotionKey = ""; dragging = false; pressedOnCompanion = false; gestureActive = false; longPressHandled = false; hoverScale = 1f; hoverLift = 0f; companionTilt = 0f; reactKind = ""; hoverInsidePrev = false; wasDraggingPrev = false; nextBlinkAt = DateTime.MinValue; nextIdleAt = DateTime.MinValue; } }
                        else if (k == "reduce") cfgReduceMotion = v == "1";
                        else if (k == "richness") cfgMoodRichness = v == "quiet" ? "quiet" : "standard";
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
            else if (k == "csize") { float cs; if (float.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out cs)) cfgCompanionScale = Math.Max(1.2f, Math.Min(2.4f, cs)); }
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
                    if (lookGlow != null) { lookGlow.SetTheme(cfgLookGlowTheme); lookGlow.SetAppearance(cfgLookGlowWidth, cfgLookGlowSpeed, cfgLookGlowStrength); lookGlow.SetReduceMotion(cfgReduceMotion); }
                    if (cfgLookGlow && lookGlow != null) lookGlow.PrewarmIfIdle();
                    if (!cfgLookGlow && lookGlow != null) lookGlow.StopOcr();
                    if (cfgTopmostReassert) ReassertTopMost();
                    return;
                }
            case "RESET_POSITION":
                {
                    var wa = Screen.PrimaryScreen.WorkingArea;
                    compCx = wa.Right - 86; compCy = wa.Bottom - 170;
                    glideVelX = 0; glideVelY = 0; dragging = false; settling = false; pressedOnCompanion = false; gestureActive = false;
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
                    var p = arg.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                    string lookMode = p.Length >= 1 ? p[0].ToUpperInvariant() : "";
                    if (lookMode == "OCR" || lookMode == "NATIVE" || lookMode == "TAKEOVER" || lookMode == "WAITING" || lookMode == "DONE")
                    {
                        int ms = 0;
                        if (p.Length >= 2) int.TryParse(p[1], out ms);
                        if (lookGlow != null)
                        {
                            bool coexist = p.Length >= 3 && string.Equals(p[2], "DUAL", StringComparison.OrdinalIgnoreCase);
                            lookGlow.SetCuaCoexistence(coexist);
                            if (ms > 0) lookGlow.ShowLook(lookMode.ToLowerInvariant(), ms);
                            else lookGlow.StopOcr();
                        }
                    }
                    return;
                }
            case "LOOKDUAL":
                if (lookGlow != null) lookGlow.SetCuaCoexistence(arg.Trim() == "1");
                return;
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
                try
                {
                    var dw = drawerWeb;
                    if (dw != null && !dw.IsDisposed)
                    {
                        var bg = drawerBgTheme == "dark" ? Color.FromArgb(23, 24, 28) : Color.White;
                        dw.BeginInvoke((Action)(() => { try { dw.DefaultBackgroundColor = bg; } catch { } }));
                    }
                }
                catch { }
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
                highlightUntil = DateTime.MinValue; highlightRects = new RectangleF[0];

                statusText = ""; sayText = ""; sayEmoji = "";
                if (lookGlow != null) lookGlow.StopOcr();
                return;
            case "HILITE":
                {
                    var parts = arg.Split(new[] { ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
                    if (parts.Length < 2) return;
                    int hms; if (!int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out hms)) return;
                    hms = Math.Max(80, Math.Min(5000, hms));
                    var hrList = new List<RectangleF>();
                    foreach (var seg in parts[1].Split(new[] { ';' }, StringSplitOptions.RemoveEmptyEntries))
                    {
                        var v = seg.Split(',');
                        if (v.Length != 4) continue;
                        float hx, hy, hw, hh;
                        if (float.TryParse(v[0], NumberStyles.Float, CultureInfo.InvariantCulture, out hx) &&
                            float.TryParse(v[1], NumberStyles.Float, CultureInfo.InvariantCulture, out hy) &&
                            float.TryParse(v[2], NumberStyles.Float, CultureInfo.InvariantCulture, out hw) &&
                            float.TryParse(v[3], NumberStyles.Float, CultureInfo.InvariantCulture, out hh) &&
                            hw > 0 && hh > 0)
                            hrList.Add(new RectangleF(hx, hy, hw, hh));
                    }
                    if (hrList.Count == 0) return;
                    highlightRects = hrList.ToArray();
                    highlightUntil = DateTime.Now.AddMilliseconds(hms);
                    return;
                }            case "TOAST":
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
                        if (MoodKeyAllowed(m)) { if (m == mood || mood == "neutral" || m == "thinking" || (DateTime.Now - moodSince).TotalMilliseconds >= 600) { mood = m; moodSince = DateTime.Now; moodFromSay = true; TriggerEmotionSymbol(m); } }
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
                    if (MoodKeyAllowed(m)) { mood = m; moodSince = DateTime.Now; moodFromSay = false; TriggerEmotionSymbol(m); }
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

    void OnFrameTick()
    {
        var now = DateTime.Now;
        if (idleWatchMode)
        {
            // 静止时每 200ms 只做一次便宜的心跳：让路/输入空闲上报仍要活着。
            // 没有到唤醒时间就不碰整屏位图。
            MaybeUpdateOcclusionGuard();
            ReportInputIdle();
            if (now < idleWakeAt) return;
        }
        RenderFrame();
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
        var now = DateTime.Now;
        // 拖动锁：从伙伴上按下开始，到松手后的惯性、落定和 drop/long 反应全部结束前，
        // 都保持 60fps 档。不能在手势中途因为某个短动画消失就降频。
        if (gestureActive && !pressedOnCompanion && !dragging && !settling
            && Math.Abs(glideVelX) + Math.Abs(glideVelY) <= 0.001f && !ReactionActive(now))
            gestureActive = false;
        UpdateRenderRate(now);
    }

    // 直接操作（拖动、悬停反应、开合抽屉、入场）与标准模式待机呼吸/浮动走 60fps
    //（后者极慢且微小，30fps 会看出顿挫）；小型循环装饰（思考鲸尾、状态 spinner、
    //开心微动）33ms；只有用户主动选「安静一点」或「表情丰富度：安静」时才真正停画。
    int DesiredFrameInterval(DateTime now)
    {
        if (yieldedToFullscreen) return 0;
        if (now < highlightUntil) return RENDER_FRAME_MS;
        if (gestureActive || dragging || settling || pressedOnCompanion) return RENDER_FRAME_MS;
        if (glideVelX != 0f || glideVelY != 0f) return RENDER_FRAME_MS;
        if (ReactionActive(now)) return RENDER_FRAME_MS;
        if (blinkBridgeAt != DateTime.MinValue) return RENDER_FRAME_MS;
        if (Math.Abs(bobLevel - (dragging ? 0f : 1f)) > 0.01f) return RENDER_FRAME_MS;
        if (Math.Abs(companionTilt) > 0.01f) return RENDER_FRAME_MS;
        if (hoverArmAt != DateTime.MinValue && (now - hoverArmAt).TotalMilliseconds < 180) return RENDER_FRAME_MS;
        if (hoverLastInside != DateTime.MinValue && (now - hoverLastInside).TotalMilliseconds <= 150) return RENDER_FRAME_MS;
        if (Math.Abs(chipHoverLevel - (chipHovered ? 1f : 0f)) > 0.002f) return RENDER_FRAME_MS;
        if (drawerAnim != (drawerOpen ? 1f : 0f)) return RENDER_FRAME_MS;
        if (lastBubbleKey.Length > 0 && (now - bubbleStart).TotalMilliseconds < 170) return RENDER_FRAME_MS;
        if (emotionKey.Length > 0 && now < emotionUntil)
        {
            double[] fr = EmotionFrames(emotionKey);
            if ((now - emotionStart).TotalMilliseconds < fr[0] + fr[1]) return RENDER_FRAME_MS;
        }

        bool rich = IsV2Companion() && !cfgReduceMotion && cfgMoodRichness != "quiet";
        if (rich && companionVisible)
        {
            if (mood == "neutral" && nextBlinkAt != DateTime.MinValue
                && now >= nextBlinkAt && now < nextBlinkAt.AddMilliseconds(400)) return RENDER_FRAME_MS;
            if (cfgCompanionShape == "pig"
                && (mood == "neutral" || mood == "happy" || mood == "thinking" || mood == "surprised" || mood == "grateful")
                && now.TimeOfDay.TotalMilliseconds % 8000 < 600) return RENDER_AMBIENT_MS;
            if (mood == "happy" || mood == "grateful") return RENDER_AMBIENT_MS;
            if (mood == "surprised" && (now - moodSince).TotalMilliseconds < 430) return RENDER_AMBIENT_MS;
            double bounceAge = (now - bounceAt).TotalMilliseconds;
            if (bounceAge >= 0 && bounceAge < 170) return RENDER_FRAME_MS;
        }

        if (lastBubbleKey == "busy" && !cfgReduceMotion) return RENDER_AMBIENT_MS;
        if (lastBubbleKey.StartsWith("status|", StringComparison.Ordinal) && statusIcon == "spin" && !cfgReduceMotion) return RENDER_AMBIENT_MS;
        // 标准模式保留待机的轻微呼吸/浮动，这是可见的“活着”的反馈。
        // 这种极慢、幅度很小的位移在 30fps 下会有肉眼可见的顿挫，必须按 60fps 画；
        // 只有用户自己选的「安静一点」(reduceMotion) 或「表情丰富度：安静」才真的静止。
        bool calmSetting = cfgReduceMotion || cfgMoodRichness == "quiet";
        if (!calmSetting && companionVisible) return RENDER_FRAME_MS;
        return 0;
    }

    void NoteIdleWake(ref DateTime wake, DateTime candidate, DateTime now)
    {
        if (candidate == DateTime.MaxValue || candidate <= now) return;
        if (candidate < wake) wake = candidate;
    }

    // idleWatchMode 下不画帧，只等这些真正的“下一次有东西要变”的时刻。
    DateTime NextIdleWake(DateTime now)
    {
        if (yieldedToFullscreen) return now.AddMilliseconds(RENDER_IDLE_WATCH_MS);
        DateTime wake = DateTime.MaxValue;
        if (now < highlightUntil) NoteIdleWake(ref wake, highlightUntil, now);
        if (sayText.Length > 0) NoteIdleWake(ref wake, sayUntil, now);
        if (statusText.Length > 0) NoteIdleWake(ref wake, statusUntil, now);
        if (toastText.Length > 0) NoteIdleWake(ref wake, toastUntil, now);
        if (emotionKey.Length > 0 && emotionUntil != DateTime.MaxValue) NoteIdleWake(ref wake, emotionUntil, now);
        NoteIdleWake(ref wake, suppressBubbleUntil, now);
        if (lastBubbleKey == "hover" && !(kwsReady && kwsKeyword.Length > 0))
        {
            double quarter = (now.Second * 1000 + now.Millisecond) % 4000;
            NoteIdleWake(ref wake, now.AddMilliseconds(4000 - quarter), now);
        }
        if (moodFromSay) NoteIdleWake(ref wake, moodSince.AddMilliseconds(600), now);
        bool rich = IsV2Companion() && !cfgReduceMotion && cfgMoodRichness != "quiet";
        if (rich && companionVisible)
        {
            if (mood == "neutral" && nextBlinkAt != DateTime.MinValue) NoteIdleWake(ref wake, nextBlinkAt, now);
            if (idleEligibleNow && nextIdleAt != DateTime.MinValue) NoteIdleWake(ref wake, nextIdleAt, now);
            if (cfgCompanionShape == "pig"
                && (mood == "neutral" || mood == "happy" || mood == "thinking" || mood == "surprised" || mood == "grateful"))
            {
                double cycle = now.TimeOfDay.TotalMilliseconds % 8000;
                if (cycle >= 600) NoteIdleWake(ref wake, now.AddMilliseconds(8000 - cycle), now);
            }
        }
        return wake;
    }

    void UpdateRenderRate(DateTime now)
    {
        if (renderTimer == null) return;
        int want = DesiredFrameInterval(now);
        if (want > 0)
        {
            idleWatchMode = false;
            if (renderTimer.Interval != want) renderTimer.Interval = want;
            return;
        }
        idleWatchMode = true;
        idleWakeAt = NextIdleWake(now);
        if (renderTimer.Interval != RENDER_IDLE_WATCH_MS) renderTimer.Interval = RENDER_IDLE_WATCH_MS;
    }

    void RequestFrame()
    {
        // 已经在该帧就画的档位（16ms）时绝不再从输入事件里直接/排队画一帧。
        // 拖动时鼠标事件常到 100+Hz；所有帧只由定时器这一个时钟驱动。
        if (renderTimer == null) return;
        try
        {
            if (!idleWatchMode && renderTimer.Interval <= RENDER_FRAME_MS) return;
            idleWatchMode = false;
            renderTimer.Interval = RENDER_FRAME_MS;
            if (!renderTimer.Enabled) renderTimer.Start();
        }
        catch { }
    }

    // 全局鼠标钩子只用来唤醒“光标可能碰到小人/气泡/抽屉”的那几帧。
    // 在桌面别处移动鼠标不应该把空闲的 overlay 又拉回 60fps。
    void RequestFrameForPointer(int x, int y, int msg)
    {
        if (dragging || pressedOnCompanion || hoverLastInside != DateTime.MinValue || chipHoverLevel > 0.002f)
        { RequestFrame(); return; }
        if (companionVisible && compCx > 0f && compCy > 0f)
        {
            float r = 72f * Math.Max(1.2f, cfgCompanionScale);
            float dx = x - compCx, dy = y - compCy;
            if (dx * dx + dy * dy < r * r) { RequestFrame(); return; }
        }
        if (bubbleRect.Width > 0 && bubbleRect.Contains(x, y)) { RequestFrame(); return; }
        if (bubbleChipRect.Width > 0 && bubbleChipRect.Contains(x, y)) { RequestFrame(); return; }
        if (drawerOpen && drawerRect.Width > 0 && drawerRect.Contains(x, y)) { RequestFrame(); return; }
        // 抽屉靠“点外面收起”，按下鼠标的那一帧必须醒来；滚轮也走这里。
        bool buttonOrWheel = msg == 0x0201 || msg == 0x0204 || msg == 0x0207 || msg == 0x020A;
        if (buttonOrWheel && (drawerOpen || chipHoverLevel > 0.002f || bubbleRect.Width > 0)) RequestFrame();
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
                if (lastRealUserInputQpc != 0 && lastRealUserInputQpc != lastReportedRealInputQpc)
                {
                    lastReportedRealInputQpc = lastRealUserInputQpc;
                    stdout.WriteLine("REAL_INPUT " + lastRealUserInputQpc + " " + Stopwatch.Frequency);
                }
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
                RequestFrameForPointer(info.pt.X, info.pt.Y, wParam.ToInt32());
                if ((info.flags & 0x3) == 0) { lastRealUserInputTick = Environment.TickCount; lastRealUserInputQpc = Stopwatch.GetTimestamp(); }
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
                if ((info.flags & 0x12) == 0) { lastRealUserInputTick = Environment.TickCount; lastRealUserInputQpc = Stopwatch.GetTimestamp(); }
            }
            catch { }
        }
        return Native.CallNextHookEx(IntPtr.Zero, nCode, wParam, lParam);
    }

    protected override void OnPaint(PaintEventArgs e) { RenderFrame(); }

    bool ReactionActive(DateTime now) { return reactKind.Length > 0 && now < reactUntil; }

    void StartReaction(string kind, DateTime now, double ms)
    {
        reactKind = kind; reactAt = now; reactUntil = now.AddMilliseconds(ms);
    }

    void StartPetReaction(DateTime now)
    {
        double ms = 940;
        if (cfgCompanionShape == "sheep") ms = 1070;
        else if (cfgCompanionShape == "hamster") ms = 940;
        else if (cfgCompanionShape == "sloth") ms = 1000;
        StartReaction("pet", now, ms);
        nextPetAt = now.AddMilliseconds(ms + 2000);
    }

    // 只看「反应层」：返回 null 表示不覆盖（用 host 的 mood）。
    void ReactionPose(DateTime now, out string moodOverride, out float sx, out float sy, out float rot, out float dy)
    {
        moodOverride = null; sx = 1f; sy = 1f; rot = 0f; dy = 0f;
        if (!ReactionActive(now)) return;
        double t = (now - reactAt).TotalMilliseconds;
        if (reactKind == "pet")
        {
            if (cfgCompanionShape == "sheep")
            {
                if (t < 100) { moodOverride = "grateful"; sx = 1.05f; sy = 0.90f; rot = -1.2f; }
                else if (t < 250) { moodOverride = "grateful"; sx = 0.975f; sy = 1.045f; rot = 1.0f; }
                else if (t < 850) { moodOverride = "shy"; }
            }
            else if (cfgCompanionShape == "hamster")
            {
                if (t < 120) { moodOverride = "grateful"; sx = 1.02f; sy = 0.985f; }
                else if (t < 720) { moodOverride = "shy"; }
            }
            else if (cfgCompanionShape == "sloth")
            {
                if (t < 180) { moodOverride = "blinkhalf"; sx = 0.985f; sy = 0.985f; }
                else if (t < 780) { moodOverride = "shy"; }
            }
            else
            {
                // V2 通用摸摸头：grateful 轻回弹 → shy → 回原 mood
                if (t < 180) { moodOverride = "grateful"; sx = 1f + 0.025f * (float)Math.Sin(Math.PI * Math.Min(1.0, t / 220.0)); }
                else if (t < 780) { moodOverride = "shy"; }
            }
        }
        else if (reactKind == "drag")
        {
            if (t < 140) moodOverride = "surprised";
            else if (IsV2Companion() && dragVelX > 140) moodOverride = "dragR";
            else if (IsV2Companion() && dragVelX < -140) moodOverride = "dragL";
            else moodOverride = "curious";
            // 被拎着：起拖 80ms 内先轻微上提拉长，再叠加按速度的额外拉伸（总 ≤ 约 3.8%）
            float lift = (float)Math.Min(1.0, t / 80.0);
            float baseStretch = 0.022f * lift;
            float sp = (float)Math.Sqrt(dragVelX * dragVelX + dragVelY * dragVelY);
            float st = Math.Min(0.016f, sp / 9000f);
            sx = 1f - baseStretch * 0.5f - st * 0.5f;
            sy = 1f + baseStretch + st;
            dy = 2.0f * lift;   // 挂点在光标上，身体略往下坠 → 被拎起来的悬挂感（只影响画，不影响命中/保存）
        }
        else if (reactKind == "drop")
        {
            moodOverride = "happy";
            if (t < 120) { sx = 1.02f; sy = 0.965f; }
        }
        else if (reactKind == "long")
        {
            // V4 的 6 张关键姿态按 DOLL_LONG_MS 铺满 2.2s；V2/V3 仍是 22 帧 ×100ms。
            if (IsV4ShapeKey(cfgCompanionShape))
            {
                int li = IdleFrameAt(t, DOLL_LONG_MS);
                if (li > 0) moodOverride = "long" + li;
            }
            else if (t < 2200) moodOverride = "long" + (1 + (int)(t / 100));
        }
        else if (reactKind == "idle")
        {
            // 待机招牌 · 轻柔慢版：V1 经典三只、V2、V3 每只都有自己的一套帧与帧时长
            int[] idleFrames = cfgCompanionShape == "cat" ? CAT_IDLE_MS
                : cfgCompanionShape == "ghost" ? GHOST_IDLE_MS
                : cfgCompanionShape == "pig" ? PIG_IDLE_MS
                : cfgCompanionShape == "sheep" ? SHEEP_IDLE_MS
                : cfgCompanionShape == "hamster" ? HAMSTER_IDLE_MS
                : cfgCompanionShape == "sloth" ? SLOTH_IDLE_MS
                : IsClassicShapeKey(cfgCompanionShape) ? CLASSIC_IDLE_MS
                : IsV4ShapeKey(cfgCompanionShape) ? DOLL_IDLE_MS : null;
            if (idleFrames != null)
            {
                int fi = IdleFrameAt(t, idleFrames);
                if (fi > 0) moodOverride = "idle" + fi;
            }
        }
    }

    void PaintContent(Graphics g)
    {
        var now = DateTime.Now;
        if (reactKind.Length > 0 && now >= reactUntil) reactKind = "";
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
            { glideVelX = 0; glideVelY = 0; SaveCompanionPosition(); }
        }
        compCx = Math.Max(wa.Left + CSize / 2 + 12, Math.Min(wa.Right - CSize / 2 - 12, compCx));
        compCy = Math.Max(wa.Top + CSize / 2 + 12, Math.Min(wa.Bottom - CSize / 2 - 12, compCy));
        if (inputBar != null && inputBar.Visible) PlaceInputBar(wa);

        bobLevel += ((dragging ? 0f : 1f) - bobLevel) * Math.Min(1f, dt * 10f);
        // 与 V1 完全同一条浮动公式：3 秒一个周期、只上下 ±2px。V2+ 不再叠加“呼吸缩放”。
        // 缩放会让轮廓每帧做双三次重采样，极小幅度的慢速位移看起来像抖；V1 没有这一层。
        bool calmSetting = cfgReduceMotion || cfgMoodRichness == "quiet";
        float bob = calmSetting ? 0f : (float)Math.Sin(now.Ticks / 10000000.0 * 2 * Math.PI / 3.0) * 2.0f * bobLevel;

        // ---- hover 意图：先等 180ms；鼠标在气泡里也算 hover ----
        Native.POINT mp = new Native.POINT();
        bool gotMouse = Native.GetCursorPos(out mp);
        bool hoveringCompanion = false;
        if (gotMouse && companionVisible)
        {
            double dx = mp.X - compCx, dy = mp.Y - compCy;
            double hoverR = 60.0 * Math.Max(0.01, cfgCompanionScale);
            hoveringCompanion = dx * dx + dy * dy < hoverR * hoverR;
        }
        bool insideBubble = bubbleRect.Width > 0 && gotMouse && bubbleRect.Contains(mp.X, mp.Y);
        bool overChip = bubbleChipRect.Width > 0 && gotMouse && bubbleChipRect.Contains(mp.X, mp.Y);
        chipHovered = overChip && !cfgReduceMotion;
        chipHoverLevel += ((chipHovered ? 1f : 0f) - chipHoverLevel) * Math.Min(1f, dt * 18f);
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
        bool v2Now = IsV2Companion();
        bool hoverReady = hoverArmAt != DateTime.MinValue && (now - hoverArmAt).TotalMilliseconds >= 180;
        // 旧的 hover 放大 / 上浮退役；悬停改走「摸摸头」反应槽（见下）。
        hoverScale = 1f;
        hoverLift = 0f;
        float tiltTarget = 0f;
        if (v2Now && !cfgReduceMotion && cfgMoodRichness != "quiet" && dragging)
            tiltTarget = (float)Math.Max(-6.0, Math.Min(6.0, dragVelX / 1200.0 * 6.0));
        companionTilt += (tiltTarget - companionTilt) * Math.Min(1f, dt * 12f);

        // 反应槽：拖起 → drag；松手 → drop；悬停进入 → pet；长按 1s → long
        if (dragging && !wasDraggingPrev)
        {
            StartReaction("drag", now, 600000);
            wasDraggingPrev = true;
        }
        if (!dragging && wasDraggingPrev)
        {
            wasDraggingPrev = false;
            StartReaction("drop", now, 500);
            bounceAt = now;
        }
        bool canStartPet = v2Now && !dragging && !pressedOnCompanion && (reactKind.Length == 0 || reactKind == "idle")
            && !drawerOpen && !(inputBar != null && inputBar.Visible);
        if (hoveringCompanion && !hoverInsidePrev && canStartPet && now >= nextPetAt)
            StartPetReaction(now);
        hoverInsidePrev = hoveringCompanion;
        if (reactKind == "pet" && (!hoveringCompanion || pressedOnCompanion || dragging || drawerOpen)) reactKind = "";

        if (v2Now && pressedOnCompanion && !dragging && !longPressHandled && (now - pressStartedAt).TotalMilliseconds >= 1000)
        {
            longPressHandled = true;
            StartReaction("long", now, 2200);
        }

        // V2 + V3 待机招牌：空闲时每 8–14 秒偶尔来一次（卷尾 / 轻荡 / 扇翅 / duang / 鼓腮 / 抱抱）
        bool idleEligible = v2Now && !cfgReduceMotion && cfgMoodRichness != "quiet"
            && mood == "neutral" && reactKind.Length == 0 && !dragging && !pressedOnCompanion
            && !hoveringCompanion && !drawerOpen && !(inputBar != null && inputBar.Visible) && !busy;
        idleEligibleNow = idleEligible;
        if (idleEligible)
        {
            if (nextIdleAt == DateTime.MinValue) nextIdleAt = now.AddMilliseconds(8000 + idleRng.Next(0, 6001));
            if (now >= nextIdleAt)
            {
                double idleMs = IdleTotalMs(cfgCompanionShape);
                StartReaction("idle", now, idleMs);
                nextIdleAt = now.AddMilliseconds(idleMs + 8000 + idleRng.Next(0, 6001));
            }
        }

        // ---- 同一时刻只挑一只气泡：手动 status > toast > say > 自动 busy > hover ----
        string kind = null, text = "", emojiKey = null, iconKey = null, chip = null;
        bool chipDanger = false;
        bool saying = sayText.Length > 0 && now < sayUntil;
        bool manualStatus = statusText.Length > 0 && now < statusUntil;
        bool toastOn = toastText.Length > 0 && now < toastUntil;
        // 对话抽屉开着时，圆团旁边仍显示真正的「提示气泡」（让路、停手、已交给你、新指示等），
        // 只在抽屉收起或开合动画结束后才显示 busy / hover 这类安静气泡，避免两层 UI 抢空间。
        bool drawerBubble = drawerOpen && (manualStatus || toastOn || saying);
        if (companionVisible && !dragging && !(inputBar != null && inputBar.Visible) && now >= suppressBubbleUntil
            && ((!drawerOpen && drawerAnim < 0.05f) || drawerBubble))
        {
            if (manualStatus) { kind = "status|" + statusText + "|" + statusIcon; text = statusText; iconKey = statusIcon; if (busy) { chip = "停"; chipDanger = true; } }
            else if (toastOn) { kind = "toast|" + toastText; text = toastText; }
            else if (saying) { kind = "say|" + sayText; text = sayText; emojiKey = sayEmoji; }
            else if (!drawerOpen && busy) { kind = "busy"; text = "深度求索中…" + (busyQueue > 0 ? " · 队列 " + busyQueue + " 条" : ""); iconKey = "dshthink"; chip = "停"; chipDanger = true; }
            else if (hoverReady && !ReactionActive(now) && !drawerOpen && !(inputBar != null && inputBar.Visible))
            {
                kind = "hover";
                text = kwsReady && kwsKeyword.Length > 0 ? "在听 · 说「" + kwsKeyword + "」" : BUBBLE_LINES[(int)(now.Second / 4) % BUBBLE_LINES.Length];
                emojiKey = kwsReady ? null : "happy";
                chip = "说句话";
            }
        }

        // ---- 圆团（拖动时停掉浮动；松手落定给一个 1.03 的小回弹）----
        if (companionVisible)
        {
            string drawMood = mood;
            bool reactNow = ReactionActive(now);
            if (lastSeenMood != mood)
            {
                string prevSeen = lastSeenMood; lastSeenMood = mood;
                if (!cfgReduceMotion && cfgMoodRichness != "quiet" && prevSeen.Length > 0 && prevSeen != mood && v2Now)
                { blinkBridgeAt = now; blinkFromMood = prevSeen; }
            }
            bool blinkBridging = blinkBridgeAt != DateTime.MinValue;
            if (blinkBridging)
            {
                double bb = (now - blinkBridgeAt).TotalMilliseconds;
                if (bb < 45) drawMood = blinkFromMood;
                else if (bb < 90) drawMood = "blink1";
                else if (bb < 135) drawMood = "blink2";
                else if (bb < 175) drawMood = "blink3";
                else if (bb < 235) drawMood = "blinkclosed";
                else if (bb < 300) drawMood = mood;
                else { blinkBridgeAt = DateTime.MinValue; blinkBridging = false; }
            }
            bool richMood = v2Now && !cfgReduceMotion && cfgMoodRichness != "quiet";
            bool canBlink = richMood && !reactNow && !blinkBridging && mood == "neutral" && v2Now;
            if (canBlink)
            {
                if (nextBlinkAt == DateTime.MinValue) nextBlinkAt = now.AddSeconds(12);
                if (now >= nextBlinkAt)
                {
                    double blinkAge = (now - nextBlinkAt).TotalMilliseconds;
                    if (blinkAge < 45) drawMood = "blink1";
                    else if (blinkAge < 90) drawMood = "blink2";
                    else if (blinkAge < 140) drawMood = "blink3";
                    else if (blinkAge < 240) drawMood = "blinkclosed";
                    else if (blinkAge < 290) drawMood = "blink3";
                    else if (blinkAge < 335) drawMood = "blink2";
                    else if (blinkAge < 375) drawMood = "blink1";
                    else nextBlinkAt = now.AddSeconds(15);
                }
            }
            else nextBlinkAt = now.AddSeconds(3);
            if (cfgCompanionShape == "pig" && richMood && (drawMood == "neutral" || drawMood == "happy" || drawMood == "thinking" || drawMood == "surprised" || drawMood == "grateful"))
            {
                double wingCycle = now.TimeOfDay.TotalMilliseconds % 8000;
                if (wingCycle < 600)
                {
                    int wingFrame = Math.Min(3, (int)(wingCycle / 150));
                    drawMood = drawMood + "wing" + wingFrame;
                }
            }
            string reactMood; float reactSX, reactSY, reactRot, reactDY;
            ReactionPose(now, out reactMood, out reactSX, out reactSY, out reactRot, out reactDY);
            bob += reactDY;
            if (reactMood != null) drawMood = reactMood;
            Bitmap bmp = GetCompanionBitmap(cfgCompanionShape, drawMood, cfgCompanionColor);
            if (bmp != null)
            {
                var tiltState = g.Save();
                g.TranslateTransform(compCx, compCy + bob);
                g.RotateTransform(companionTilt + reactRot);
                g.TranslateTransform(-compCx, -(compCy + bob));
                DrawBlobGlow(g, compCx, compCy + bob);
                float dropScale = 1f;
                double bt = (now - bounceAt).TotalMilliseconds;
                if (richMood && bt >= 0 && bt < 160) dropScale = 1f + 0.03f * (float)Math.Sin(Math.PI * bt / 160.0);
                float moodAnim = 1f;
                if (richMood && v2Now)
                {
                    double msec = (now - moodSince).TotalMilliseconds;
                    if (mood == "happy") moodAnim = 1f + 0.018f * (float)Math.Sin(msec / 1000.0 * 3.75);
                    else if (mood == "grateful") moodAnim = 1f + 0.018f * (float)Math.Sin(msec / 1000.0 * 2.0);
                    else if (mood == "surprised" && msec < 420) moodAnim = 1f + 0.055f * (float)Math.Sin(Math.PI * msec / 420.0);
                }
                float totalScale = dropScale * hoverScale * moodAnim;
                float dw = CSize * totalScale * reactSX, dh = CSize * totalScale * reactSY;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                Bitmap shadow = GetCompanionShadow(cfgCompanionShape, drawMood, cfgCompanionColor, cfgGlow);
                if (shadow != null)
                {
                    float unit = dw / 96f;
                    float pad = SHADOW_PAD * unit;
                    g.DrawImage(shadow, compCx - dw / 2f - pad, compCy - dh / 2f + bob + 4f * unit - pad,
                        shadow.Width * unit, shadow.Height * unit);
                }
                g.DrawImage(bmp, compCx - dw / 2f, compCy - dh / 2f + bob, dw, dh);
                if (emotionKey.Length > 0 && now < emotionUntil && !drawerOpen && !(inputBar != null && inputBar.Visible))
                {
                    Bitmap emBmp = null;
                if (IsClassicShapeKey(cfgCompanionShape)) emotionSymbolsV1.TryGetValue(emotionKey, out emBmp);
                else if (IsV3ShapeKey(cfgCompanionShape)) emotionSymbolsV3.TryGetValue(emotionKey, out emBmp);
                else if (IsV4ShapeKey(cfgCompanionShape)) emotionSymbolsV4.TryGetValue(emotionKey, out emBmp);
                    if (emBmp == null) emotionSymbols.TryGetValue(emotionKey, out emBmp);
                    if (emBmp != null)
                    {
                        double es = (now - emotionStart).TotalMilliseconds;
                        double[] fr = EmotionFrames(emotionKey);
                        float esc = 1f, erot = 0f, ealpha = 1f, edy = 0f;
                        if (es < fr[0]) { esc = .45f; edy = 4f; ealpha = .3f; }
                        else if (es < fr[0] + fr[1]) { esc = 1.12f; erot = 5f; }
                        float emUnit = dw / 96f;
                        float esz = 34f * emUnit * esc;
                        float ecx = compCx + 34f * emUnit, ecy = compCy - 48f * emUnit + edy;
                        var st = g.Save();
                        g.TranslateTransform(ecx, ecy);
                        if (erot != 0f) g.RotateTransform(erot);
                        using (var ia = new ImageAttributes())
                        {
                            var cmx = new ColorMatrix(); cmx.Matrix33 = ealpha; ia.SetColorMatrix(cmx);
                            g.DrawImage(emBmp, new Rectangle((int)Math.Round(-esz / 2), (int)Math.Round(-esz / 2), (int)Math.Round(esz), (int)Math.Round(esz)), 0, 0, emBmp.Width, emBmp.Height, GraphicsUnit.Pixel, ia);
                        }
                        g.Restore(st);
                    }
                }
                if (kwsReady && !drawerOpen && !dragging) DrawKwsBadge(g, compCx + 34f, compCy - 33f + bob);
                g.Restore(tiltState);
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


        // P5: short-lived candidate/target outline (never clickable, never a mouse pointer).
        if (now < highlightUntil && highlightRects.Length > 0)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            foreach (var hr in highlightRects)
            {
                float hrRad = Math.Min(10f, Math.Min(hr.Width, hr.Height) * 0.24f);
                using (var hp = RoundRect(hr.X, hr.Y, hr.Width, hr.Height, hrRad))
                using (var hf = new SolidBrush(Color.FromArgb(30, 255, 122, 158)))
                using (var hpen = new Pen(Color.FromArgb(225, 255, 122, 158), 3.0f))
                { g.FillPath(hf, hp); g.DrawPath(hpen, hp); }
            }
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
            if (drawerOpen && drawerWebReady) { try { drawerWeb.CoreWebView2.ExecuteScriptAsync("setTimeout(function(){ window.saDrawer && window.saDrawer.resetFocus() }, 30)"); } catch { } }
        }
    }


    // v0.35 前端元素面板：气泡材质（底色/描边/文字）+ 底色不透明度。
    Color BubbleBaseFill()
    {
        switch (cfgBubbleMaterial)
        {
            case "dsh": return Color.FromArgb(236, 30, 32, 38);
            case "dshlight": return Color.FromArgb(236, 234, 242, 255);
            case "sakura": return Color.FromArgb(255, 255, 232, 242);
            case "paper": return Color.FromArgb(255, 250, 243, 229);
            case "mint": return Color.FromArgb(255, 242, 253, 248);
            default: return Color.FromArgb(255, 253, 248);
        }
    }

    Color BubbleFill()
    {
        var b = BubbleBaseFill();
        if (cfgBubbleMaterial == "dsh" || cfgBubbleMaterial == "dshlight") return b;
        int op = Math.Max(40, Math.Min(100, cfgBubbleOpacity));
        return Color.FromArgb(Math.Max(0, Math.Min(255, (int)Math.Round(b.A * op / 100.0))), b.R, b.G, b.B);
    }

    Color BubbleBorder()
    {
        switch (cfgBubbleMaterial)
        {
            case "dsh": return Color.FromArgb(118, 129, 155, 217);
            case "dshlight": return Color.FromArgb(160, 159, 186, 229);
            case "sakura": return Color.FromArgb(240, 158, 190);
            case "paper": return Color.FromArgb(223, 203, 172);
            case "mint": return Color.FromArgb(188, 225, 212);
            default: return Color.FromArgb(222, 216, 203);
        }
    }

    Color BubbleInk()
    {
        switch (cfgBubbleMaterial)
        {
            case "dsh": return Color.FromArgb(129, 155, 217);
            case "dshlight": return Color.FromArgb(58, 86, 150);
            case "sakura": return Color.FromArgb(58, 32, 46);
            case "paper": return Color.FromArgb(54, 42, 29);
            case "mint": return Color.FromArgb(25, 55, 47);
            default: return Color.FromArgb(41, 39, 32);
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

    void ToggleDrawerFromClick()
    {
        drawerOpen = !drawerOpen;
        if (!drawerOpen) { chatScrollFromBottom = 0; CloseInputBar(); }
        else suppressBubbleUntil = DateTime.Now.AddSeconds(2);
        Invalidate();
    }

    void OnOverlayMouseDown(object sender, MouseEventArgs e)
    {
        RequestFrame();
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
            gestureActive = true;
            pressedOnCompanion = true;
            dragging = false;
            pressStartedAt = DateTime.Now; longPressHandled = false;
            pressX = sp.X; pressY = sp.Y;
            dragOffsetX = compCx - sp.X; dragOffsetY = compCy - sp.Y;
            dragTargetX = compCx; dragTargetY = compCy;
            dragVelX = 0; dragVelY = 0;
            glideVelX = 0; glideVelY = 0;
        }
    }

    void OnOverlayMouseMove(object sender, MouseEventArgs e)
    {
        RequestFrame();
        if (!pressedOnCompanion) return;
        Point sp = PointToScreen(e.Location);
        if (!dragging)
        {
            double dx = sp.X - pressX, dy = sp.Y - pressY;
            // 拖动对所有形象生效（初代圆团 / 星宝 / 云朵也支持）。
            // 移动 ≥5px 就进入拖动，松手按拖动处理、不再触发单击开合。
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
        RequestFrame();
        if (e.Button != MouseButtons.Left) return;
        drawerPointerDown = false;
        if (!pressedOnCompanion) return;
        pressedOnCompanion = false;
        if (dragging)
        {
            dragging = false;
            settling = false;
            glideVelX = Math.Max(-900f, Math.Min(900f, dragVelX * 0.55f));
            glideVelY = Math.Max(-900f, Math.Min(900f, dragVelY * 0.55f));
            SaveCompanionPosition();
        }
        else
        {
            if (longPressHandled) { longPressHandled = false; return; }
            ToggleDrawerFromClick();
        }
    }

    void OnOverlayMouseWheel(object sender, MouseEventArgs e)
    {
        RequestFrame();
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
        Bitmap em = null;
        if (!string.IsNullOrEmpty(emojiKey)) Emojis.TryGetValue(emojiKey, out em);
        Bitmap ic = null;
        bool isSpin = em == null && iconKey == "spin";
        bool isDshThink = em == null && iconKey == "dshthink";
        bool softStyle = cfgBubbleMaterial == "cloud";
        if (em == null && !string.IsNullOrEmpty(iconKey) && !isSpin) Icons.TryGetValue(iconKey, out ic);
        float leftSize = em != null ? EMOJI_SIZE : (isSpin ? 16f : (isDshThink ? 24f : (ic != null ? 20f : 0f)));
        float gap = leftSize > 0 ? 8f : 0f;
        float lineH = fontBubble.GetHeight(g) + 2f;
        float padX = 18f, padY = softStyle ? 18f : 12f;
        // 抽屉打开时，气泡只占圆团这一侧的空位，避开 WebView2 抽屉窗（否则会被挡在下面）。
        float wrapW = 300f;
        bool drawerOpenNow = drawerOpen && drawerRect.Width > 0;
        if (drawerOpenNow)
        {
            float avail = 0f;
            if (drawerRect.Right <= anchorX) avail = (wa.Right - 10f) - (drawerRect.Right + 8f);
            else if (drawerRect.Left >= anchorX) avail = (drawerRect.Left - 8f) - (wa.Left + 10f);
            if (avail > 0f) wrapW = Math.Max(72f, Math.Min(300f, avail - padX * 2f - leftSize - gap - 2f));
        }
        var lines = WrapText(g, text, fontBubble, wrapW);
        float tw = 0f;
        foreach (var l in lines) tw = Math.Max(tw, g.MeasureString(l, fontBubble, 4000, fmt).Width);
        float chipH = 26f;
        float chipW = 0f, chipGap = 0f, chipTextW = 0f;
        if (!string.IsNullOrEmpty(chip))
        {
            if (chip == "停") { chipW = 26f; chipGap = 10f; }
            else { chipTextW = g.MeasureString(chip, fontBubble, 4000, fmt).Width; chipW = chipTextW + 20f + (chip == "说句话" ? 8f : 0f); chipGap = 10f; }
        }
        float textBlockH = lines.Count * lineH;
        float h = padY * 2 + Math.Max(textBlockH, chipW > 0 ? chipH : 0f);
        float w = padX * 2 + tw + leftSize + gap + (chipW > 0 ? chipGap + chipW : 0f);

        float x = anchorX - w / 2f;
        if (x < wa.Left + 10) x = wa.Left + 10;
        if (x + w > wa.Right - 10) x = wa.Right - 10 - w;
        if (drawerOpenNow)
        {
            if (drawerRect.Right <= anchorX) x = Math.Max(x, drawerRect.Right + 6f);
            else if (drawerRect.Left >= anchorX) x = Math.Min(x, drawerRect.Left - 6f - w);
            if (x + w > wa.Right - 10) x = wa.Right - 10 - w;
            if (x < wa.Left + 10) x = wa.Left + 10;
        }
        float emLift = (emotionKey.Length > 0 && now < emotionUntil) ? 22f : 0f;
        float y = anchorY - CSize / 2f - 12f - h - emLift;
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
        bool dshLight = cfgBubbleMaterial != "dsh";
        Color bodyFill = BubbleFill();
        Color bodyLine = BubbleBorder();
        // v0.33：柔影 + 暖白底 + 淡粉细边；尾巴改成两颗圆点。
        float br = softStyle ? Math.Min(16f, h / 2f) : Math.Min(26f, h / 2f);
        using (var shadow = RoundRect(x - 2f, by + 4f, w + 4f, h + 4f, Math.Min(28f, h / 2f + 2f)))
        using (var sh = new SolidBrush(Color.FromArgb(18, 22, 28, 40))) g.FillPath(sh, shadow);
        using (var shadow2 = RoundRect(x - 1f, by + 7f, w + 2f, h + 2f, Math.Min(27f, h / 2f + 1f)))
        using (var sh2 = new SolidBrush(Color.FromArgb(13, 22, 28, 40))) g.FillPath(sh2, shadow2);
        using (var path = RoundRect(x, by, w, h, br))
        {
            using (var bg = new SolidBrush(bodyFill)) g.FillPath(bg, path);
            using (var border = new Pen(bodyLine, softStyle ? 1.0f : 1.35f)) g.DrawPath(border, path);
        }
        if (softStyle) DrawFukidashiTail(g, tailX, above ? by + h : by, above);

        float leftX = x + padX;
        float cy = by + h / 2f;
        if (em != null)
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(em, leftX, cy - EMOJI_SIZE / 2f, EMOJI_SIZE, EMOJI_SIZE);
            leftX += EMOJI_SIZE + gap;
        }
        else if (isDshThink)
        {
            DrawDshWhaleTail(g, leftX + 12f, cy, now);
            leftX += leftSize + gap;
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
            bool dshStop = cfgBubbleMaterial == "dsh" || cfgBubbleMaterial == "dshlight";
            if (chipDanger)
            {
                using (var pth = RoundRect(chipX, chipY, chipW, chipH, 13f))
                {
                    using (var bg = new SolidBrush(dshStop ? Lerp(dshLight ? Color.FromArgb(77, 107, 210) : Color.FromArgb(129, 172, 249), dshLight ? Color.FromArgb(66, 94, 192) : Color.FromArgb(116, 155, 230), hov) : Lerp(Color.FromArgb(246, 246, 248), Color.FromArgb(238, 238, 242), hov))) g.FillPath(bg, pth);
                    if (!dshStop) using (var pen = new Pen(BUBBLE_BORDER, 1f)) g.DrawPath(pen, pth);
                }
                using (var dot = new SolidBrush(dshStop ? Color.FromArgb(255, 255, 255) : Color.FromArgb(210, 75, 95)))
                {
                    if (dshStop) { using (var sq = RoundRect(ccx - 4f, ccy - 4f, 8f, 8f, 2.2f)) g.FillPath(dot, sq); }
                    else g.FillRectangle(dot, ccx - 4f, ccy - 4f, 8f, 8f);
                }
            }
            else
            {
                using (var pth = RoundRect(chipX, chipY, chipW, chipH, 10f))
                {
                    using (var bg = new SolidBrush(Lerp(Color.FromArgb(238, 243, 255), Color.FromArgb(228, 237, 255), hov))) g.FillPath(bg, pth);
                    using (var pen = new Pen(Color.FromArgb(215, 228, 253), 1f)) g.DrawPath(pen, pth);
                }
                bool chipArrow = chip == "说句话";
                using (var fmtC = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap })
                using (var ink = new SolidBrush(Color.FromArgb(43, 104, 232)))
                {
                    float labelW = chipArrow ? chipW - 13f : chipW;
                    g.DrawString(chip, fontBubble, ink, new RectangleF(chipX + 2f, chipY, labelW, chipH), fmtC);
                    if (chipArrow)
                    {
                        using (var arrowPen = new Pen(Color.FromArgb(43, 104, 232), 2.1f))
                        {
                            arrowPen.StartCap = LineCap.Round; arrowPen.EndCap = LineCap.Round; arrowPen.LineJoin = LineJoin.Round;
                            float ax = chipX + chipW - 14.5f, ay = chipY + chipH / 2f;
                            g.DrawLines(arrowPen, new[] { new PointF(ax, ay - 3.8f), new PointF(ax + 3.6f, ay), new PointF(ax, ay + 3.8f) });
                        }
                    }
                }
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
    void DrawBubbleTail(Graphics g, float tailX, float edgeY, bool above, Color? fillOverride = null, Color? strokeOverride = null, bool dshTail = false)
    {
        float dir = above ? 1f : -1f;
        float baseY = edgeY - dir * 1.6f;
        float tipY = edgeY + dir * 12.5f;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var tail = new GraphicsPath())
        {
            if (dshTail) {
                tail.AddBezier(tailX - 7.0f, baseY, tailX - 7.0f, baseY + dir * 5.6f, tailX - 3.6f, tipY, tailX, tipY);
                tail.AddBezier(tailX, tipY, tailX + 3.6f, tipY, tailX + 7.0f, baseY + dir * 5.6f, tailX + 7.0f, baseY);
            } else {
            tail.AddBezier(tailX - 7.4f, baseY, tailX - 3.0f, baseY + dir * 3.0f, tailX - 1.8f, baseY + dir * 7f, tailX, tipY);
            tail.AddBezier(tailX, tipY, tailX + 1.8f, baseY + dir * 7f, tailX + 3.0f, baseY + dir * 3.0f, tailX + 7.4f, baseY);
            }
            tail.CloseFigure();
            using (var bg = new SolidBrush(fillOverride ?? BubbleFill())) g.FillPath(bg, tail);
        }
        using (var edge = new GraphicsPath())
        {
            if (dshTail) {
                edge.AddBezier(tailX - 7.0f, baseY, tailX - 7.0f, baseY + dir * 5.6f, tailX - 3.6f, tipY, tailX, tipY);
                edge.AddBezier(tailX, tipY, tailX + 3.6f, tipY, tailX + 7.0f, baseY + dir * 5.6f, tailX + 7.0f, baseY);
            } else {
            edge.AddBezier(tailX - 7.4f, baseY, tailX - 3.0f, baseY + dir * 3.0f, tailX - 1.8f, baseY + dir * 7f, tailX, tipY);
            edge.AddBezier(tailX, tipY, tailX + 1.8f, baseY + dir * 7f, tailX + 3.0f, baseY + dir * 3.0f, tailX + 7.4f, baseY);
            }
            using (var pen = new Pen(strokeOverride ?? BubbleBorder(), 1f)) g.DrawPath(pen, edge);
        }
    }

    void DrawFukidashiTail(Graphics g, float tailX, float edgeY, bool above)
    {
        float half = 12f / 1.41421356f;
        float cy = edgeY + (above ? 0.5f : -0.5f);
        var top = new PointF(tailX, cy - half);
        var right = new PointF(tailX + half, cy);
        var bottom = new PointF(tailX, cy + half);
        var left = new PointF(tailX - half, cy);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var fill = new SolidBrush(BubbleFill()))
            g.FillPolygon(fill, new[] { top, right, bottom, left });
        using (var pen = new Pen(BubbleBorder(), 1f))
        {
            pen.LineJoin = LineJoin.Round;
            if (above) g.DrawLines(pen, new[] { left, bottom, right });
            else g.DrawLines(pen, new[] { left, top, right });
        }
    }

    void DrawDshWhaleTail(Graphics g, float cx, float cy, DateTime now)
    {
        float wob = cfgReduceMotion ? 0f : (float)Math.Sin(now.TimeOfDay.TotalSeconds * 2 * Math.PI / 1.6);
        var st = g.Save();
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TranslateTransform(cx, cy + wob * 0.8f);
        g.RotateTransform(wob * 5f);
        using (var pen = new Pen(Color.FromArgb(129, 155, 217), 1.8f))
        {
            pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round;
            g.DrawBezier(pen, -9f, -4f, -7f, 3f, -3f, 5f, 0f, 5f);
            g.DrawBezier(pen, 9f, -4f, 7f, 3f, 3f, 5f, 0f, 5f);
            g.DrawBezier(pen, -9f, -4f, -4f, -4f, -1f, -2f, 0f, 0f);
            g.DrawBezier(pen, 9f, -4f, 4f, -4f, 1f, -2f, 0f, 0f);
            g.DrawLine(pen, 0f, 0f, 0f, 5f);
        }
        g.Restore(st);
    }

    void DrawBubbleDot(Graphics g, float cx, float cy, float r)
    {
        using (var sh = new SolidBrush(Color.FromArgb(24, 28, 18, 30))) g.FillEllipse(sh, cx - r, cy - r + 1.4f, r * 2, r * 2);
        using (var f = new SolidBrush(BubbleFill())) g.FillEllipse(f, cx - r, cy - r, r * 2, r * 2);
        using (var pen = new Pen(BubbleBorder(), 1f)) g.DrawEllipse(pen, cx - r, cy - r, r * 2, r * 2);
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

        float uiScale = UiScale();
        float W = 280f * uiScale, PAD = 16f * uiScale, HEAD = 50f * uiScale, FOOT = 52f * uiScale, SCROLL = 24f * uiScale;
        float H = Math.Min(413f, Math.Max(213f, wa.Height / uiScale * 0.62f)) * uiScale;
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
        string stateText = busy ? "深度求索中…" : "空闲";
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
