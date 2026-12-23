param(
  [string]$Op = 'list',
  [string]$Title = '',
  [string]$Id = ''
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }
if (-not ('ScreenActWinOps' -as [type])) {
  Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class ScreenActWinOps {
  public struct RECT { public int L; public int T; public int R; public int B; }
  public delegate bool EnumCB(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumCB cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool altTab);

  public class Info {
    public string id;
    public long hwnd;
    public string title;
    public uint pid;
    public string process;
    public string cls;
    public int x;
    public int y;
    public int w;
    public int h;
    public bool visible;
    public bool minimized;
    public bool enabled;
    public bool foreground;
  }

  public static List<Info> List() {
    var list = new List<Info>();
    EnumWindows((h, l) => {
      var sb = new StringBuilder(1024);
      GetWindowText(h, sb, sb.Capacity);
      var title = sb.ToString();
      var cs = new StringBuilder(256);
      GetClassName(h, cs, cs.Capacity);
      var visible = IsWindowVisible(h);
      if (title.Length == 0) return true;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      string proc = "";
      try { proc = Process.GetProcessById((int)pid).ProcessName; } catch { }
      RECT r;
      GetWindowRect(h, out r);
      // Minimized windows always have a tiny placeholder rect (e.g. 158x26); keep them in the list.
      if (!IsIconic(h) && (r.R - r.L < 120 || r.B - r.T < 60) && h != GetForegroundWindow()) return true;
      list.Add(new Info {
        id = "0x" + h.ToInt64().ToString("X"),
        hwnd = h.ToInt64(),
        title = title,
        pid = pid,
        process = proc,
        cls = cs.ToString(),
        x = r.L,
        y = r.T,
        w = r.R - r.L,
        h = r.B - r.T,
        visible = visible,
        minimized = IsIconic(h),
        enabled = IsWindowEnabled(h),
        foreground = h == GetForegroundWindow()
      });
      return true;
    }, IntPtr.Zero);
    list.Sort((a, b) => {
      int c = b.foreground.CompareTo(a.foreground);
      if (c != 0) return c;
      c = b.visible.CompareTo(a.visible);
      if (c != 0) return c;
      return b.w.CompareTo(a.w);
    });
    if (list.Count > 80) list.RemoveRange(80, list.Count - 80);
    return list;
  }

  public static IntPtr Fg() { return GetForegroundWindow(); }

  public static bool TryForeground(IntPtr h) {
    if (h == IntPtr.Zero) return false;
    ShowWindowAsync(h, 9);
    BringWindowToTop(h);
    SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040);
    uint fgPid;
    uint fgThread = GetWindowThreadProcessId(GetForegroundWindow(), out fgPid);
    uint curThread = GetCurrentThreadId();
    bool attached = false;
    if (fgThread != 0 && fgThread != curThread) attached = AttachThreadInput(curThread, fgThread, true);
    SetForegroundWindow(h);
    BringWindowToTop(h);
    if (attached) AttachThreadInput(curThread, fgThread, false);
    SwitchToThisWindow(h, true);
    System.Threading.Thread.Sleep(250);
    return GetForegroundWindow() == h;
  }
}
"@
}

function Send-Json($obj) {
  $obj | ConvertTo-Json -Depth 7 -Compress
}

function Show-Slim($w) {
  return @{ id = $w.id; title = [string]$w.title; pid = [int]$w.pid; process = [string]$w.process; x = [int]$w.x; y = [int]$w.y; w = [int]$w.w; h = [int]$w.h; visible = [bool]$w.visible; minimized = [bool]$w.minimized; enabled = [bool]$w.enabled; foreground = [bool]$w.foreground }
}

$wins = @([ScreenActWinOps]::List())

if ($Op -eq 'list') {
  $fg = [ScreenActWinOps]::Fg()
  Send-Json @{ ok = $true; op = 'list'; act = 'windows'; foregroundId = ('0x{0:X}' -f $fg.ToInt64()); count = $wins.Count; windows = @($wins | ForEach-Object { Show-Slim $_ }) }
  exit
}

if ($Op -eq 'activate') {
  $target = $null
  if ($Id) {
    $norm = $Id.Trim().ToLower()
    $target = $wins | Where-Object { $_.id.ToLower() -eq $norm -or ([string]$_.hwnd) -eq $norm } | Select-Object -First 1
    if (-not $target) {
      Send-Json @{ ok = $false; op = 'activate'; act = 'activate'; error = 'window-id-not-found'; windowId = $Id; windows = @($wins | Select-Object -First 15 | ForEach-Object { Show-Slim $_ }) }
      exit
    }
  } elseif ($Title) {
    $needleTitle = $Title.ToLower()
    $allTitleMatches = @($wins | Where-Object { ([string]$_.title).ToLower().Contains($needleTitle) })
    $exactTitleMatches = @($allTitleMatches | Where-Object { ([string]$_.title).ToLower().Trim() -eq $needleTitle })
    # Exact title wins over "a bigger window whose title merely contains it" (e.g. window "QQ"
    # vs the DSH session title "…QQ发消息 — DeepSeek Harness"). Previously a sole visible
    # contains-match could be selected even though a hidden exact-title window existed.
    if ($exactTitleMatches.Count -gt 0) { $matches = $exactTitleMatches } else { $matches = $allTitleMatches }
    if ($matches.Count -eq 0) {
      Send-Json @{ ok = $false; op = 'activate'; act = 'activate'; error = 'window-not-found'; window = $Title; windows = @($wins | Select-Object -First 15 | ForEach-Object { Show-Slim $_ }) }
      exit
    }
    if ($matches.Count -gt 1) {
      $visibleMatches = @($matches | Where-Object { $_.visible })
      if ($visibleMatches.Count -eq 1) { $target = $visibleMatches[0] }
      else {
        Send-Json @{ ok = $false; op = 'activate'; act = 'activate'; error = 'window-ambiguous'; window = $Title; candidates = @($matches | ForEach-Object { Show-Slim $_ }); hint = 'Use act:"windows" then activate with windowId (id from the list).' }
        exit
      }
    } else {
      $target = $matches[0]
    }
  } else {
    Send-Json @{ ok = $false; op = 'activate'; act = 'activate'; error = 'window-required'; hint = 'Pass window (title fragment) or windowId from act:"windows".' }
    exit
  }

  $h = [IntPtr][long]$target.hwnd
  [void][ScreenActWinOps]::ShowWindowAsync($h, 9)
  $okFg = [ScreenActWinOps]::TryForeground($h)
  $fg2 = [ScreenActWinOps]::Fg()
  Send-Json @{ ok = $true; op = 'activate'; act = 'activate'; foreground = $okFg; foregroundId = ('0x{0:X}' -f $fg2.ToInt64()); target = (Show-Slim $target) }
  exit
}

Send-Json @{ ok = $false; op = $Op; error = 'bad-op'; detail = 'Supported op: list, activate' }
