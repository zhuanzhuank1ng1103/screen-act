param(
  [string]$TitleLike = '',
  [string]$Out = ''
)

$ErrorActionPreference = 'Stop'
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Drawing

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

public static class GdiCaptureHelper
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int cap);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int cap);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr dd, int x, int y, int w, int h, IntPtr sd, int sx, int sy, int rop);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lp);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    delegate bool EnumProc(IntPtr h, IntPtr lp);

    public class WinInfo
    {
        public long Hwnd;
        public string Title = "";
        public string ClassName = "";
        public int X, Y, W, H;
        public bool Foreground;
    }

    static string TextOf(IntPtr h)
    {
        var sb = new StringBuilder(512);
        GetWindowText(h, sb, sb.Capacity);
        return sb.ToString();
    }
    static string ClassOf(IntPtr h)
    {
        var sb = new StringBuilder(256);
        GetClassName(h, sb, sb.Capacity);
        return sb.ToString();
    }

    public static void MakeDpiAware() { SetProcessDPIAware(); }

    static WinInfo InfoOf(IntPtr h, bool fg)
    {
        RECT r;
        if (!GetWindowRect(h, out r)) return null;
        return new WinInfo { Hwnd = h.ToInt64(), Title = TextOf(h), ClassName = ClassOf(h), X = r.Left, Y = r.Top, W = r.Right - r.Left, H = r.Bottom - r.Top, Foreground = fg };
    }

    public static WinInfo Foreground()
    {
        IntPtr h = GetForegroundWindow();
        return h == IntPtr.Zero ? null : InfoOf(h, true);
    }

    public static WinInfo Find(string titleLike, bool wantForeground)
    {
        if (wantForeground)
        {
            IntPtr f = GetForegroundWindow();
            return f == IntPtr.Zero ? null : InfoOf(f, true);
        }
        WinInfo best = null;
        int bestScore = -1;
        string needle = titleLike.ToLowerInvariant();
        EnumWindows((h, lp) =>
        {
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            string t = TextOf(h);
            if (t.Length == 0) return true;
            string tl = t.ToLowerInvariant();
            // Exact title beats prefix, prefix beats a loose contains.
            // Without this a window titled "QQ" lost to a bigger DSH window whose session title
            // merely contained "QQ" —— clickText then OCR'd the wrong window's text.
            int score = tl == needle ? 3 : (tl.StartsWith(needle) ? 2 : (tl.Contains(needle) ? 1 : 0));
            if (score == 0) return true;
            WinInfo wi = InfoOf(h, false);
            if (wi == null || wi.W < 80 || wi.H < 60) return true;
            if (best == null || score > bestScore || (score == bestScore && (long)wi.W * wi.H > (long)best.W * best.H)) { best = wi; bestScore = score; }
            return true;
        }, IntPtr.Zero);
        return best;
    }

    static bool LooksBlank(Bitmap bmp)
    {
        int min = 255, max = 0;
        int transparent = 0, total = 0;
        for (int y = 0; y < bmp.Height; y += Math.Max(1, bmp.Height / 36))
        {
            for (int x = 0; x < bmp.Width; x += Math.Max(1, bmp.Width / 48))
            {
                Color c = bmp.GetPixel(x, y);
                total++;
                if (c.A < 16) transparent++;
                int lum = (c.R * 299 + c.G * 587 + c.B * 114) / 1000;
                if (lum < min) min = lum;
                if (lum > max) max = lum;
            }
        }
        if (total == 0) return true;
        if (transparent >= total * 0.98) return true;
        return (max - min) <= 7;
    }

    // Returns: "printwindow" | "screen" | "blank" | "error:..."
    public static string Capture(long hwnd, int x, int y, int w, int h, string outPath)
    {
        if (w < 32 || h < 32 || w > 6000 || h > 4000) return "error:bad-size";
        try
        {
            using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
            {
                bool printed = false;
                try
                {
                    using (var g = Graphics.FromImage(bmp))
                    {
                        g.Clear(Color.Transparent);
                        IntPtr hdc = g.GetHdc();
                        try { printed = PrintWindow((IntPtr)hwnd, hdc, 2); }
                        finally { g.ReleaseHdc(hdc); }
                    }
                }
                catch { printed = false; }
                if (printed && !LooksBlank(bmp))
                {
                    bmp.Save(outPath, ImageFormat.Png);
                    return "printwindow";
                }

                try
                {
                    using (var g = Graphics.FromImage(bmp))
                    {
                        g.Clear(Color.Transparent);
                        IntPtr hdc = g.GetHdc();
                        IntPtr screen = GetDC(IntPtr.Zero);
                        bool ok = false;
                        try { ok = BitBlt(hdc, 0, 0, w, h, screen, x, y, 0x00CC0020 | 0x40000000); }
                        finally { ReleaseDC(IntPtr.Zero, screen); g.ReleaseHdc(hdc); }
                        if (ok && !LooksBlank(bmp))
                        {
                            bmp.Save(outPath, ImageFormat.Png);
                            return "screen";
                        }
                    }
                }
                catch { }
                return "blank";
            }
        }
        catch (Exception e) { return "error:" + e.Message; }
    }
}
'@ -ReferencedAssemblies System.Drawing

[GdiCaptureHelper]::MakeDpiAware()

try {
  $useForeground = [string]::IsNullOrWhiteSpace($TitleLike)
  $info = [GdiCaptureHelper]::Find($TitleLike, $useForeground)

  # 若指定的标题在 EnumWindows 找不到（例如特殊 UWP 宿主），再退到 UIA 的同名窗口兜底找当前前台。
  if ($null -eq $info) {
    $fg = [GdiCaptureHelper]::Foreground()
    if ($null -ne $fg -and -not [string]::IsNullOrWhiteSpace($TitleLike) -and $fg.Title.ToLowerInvariant().Contains($TitleLike.ToLowerInvariant())) { $info = $fg }
  }
  if ($null -eq $info) {
    [pscustomobject]@{ ok = $false; error = 'window-not-found'; titleLike = $TitleLike } | ConvertTo-Json -Compress
    exit 0
  }
  if ([string]::IsNullOrWhiteSpace($Out)) { $Out = Join-Path $env:TEMP ('screenact-gdi-' + [guid]::NewGuid().ToString('N') + '.png') }
  $method = [GdiCaptureHelper]::Capture($info.Hwnd, $info.X, $info.Y, $info.W, $info.H, $Out)
  if ($method -eq 'blank' -or $method.StartsWith('error:')) {
    [pscustomobject]@{ ok = $false; error = $method; hwnd = $info.Hwnd; title = $info.Title; className = $info.ClassName; windowRect = @($info.X, $info.Y, $info.W, $info.H); foreground = $info.Foreground } | ConvertTo-Json -Compress
    exit 0
  }
  [pscustomobject]@{ ok = $true; method = $method; path = $Out; hwnd = $info.Hwnd; title = $info.Title; className = $info.ClassName; windowRect = @($info.X, $info.Y, $info.W, $info.H); foreground = $info.Foreground } | ConvertTo-Json -Compress
} catch {
  [pscustomobject]@{ ok = $false; error = [string]$_.Exception.Message } | ConvertTo-Json -Compress
}
