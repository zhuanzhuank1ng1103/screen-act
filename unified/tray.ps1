param(
  [string]$Proc = ''
)

$ErrorActionPreference = 'Stop'
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;

public static class TrayWinProbe {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int c);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  public struct RECT { public int L, T, R, B; }

  public static string Big(string procName) {
    if (String.IsNullOrEmpty(procName)) return "";
    string result = "";
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || IsIconic(h)) return true;
      RECT r; if (!GetWindowRect(h, out r)) return true;
      int w = r.R - r.L, hgt = r.B - r.T;
      if (w < 260 || hgt < 260) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      string pn = "";
      try { pn = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { }
      if (!String.Equals(pn, procName, StringComparison.OrdinalIgnoreCase)) return true;
      var sb = new StringBuilder(300); GetWindowText(h, sb, 300);
      result = "0x" + h.ToInt64().ToString("X") + "|" + w + "|" + hgt + "|" + sb.ToString();
      return false;
    }, IntPtr.Zero);
    return result;
  }
}
'@

function Get-OverflowWindow {
  $top = [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
    [System.Windows.Automation.TreeScope]::Children,
    [System.Windows.Automation.Condition]::TrueCondition)
  for ($i = 0; $i -lt $top.Count; $i++) {
    if ($top[$i].Current.ClassName -eq 'TopLevelWindowForOverflowXamlIsland') { return $top[$i] }
  }
  return $null
}
function Open-Overflow {
  if ($null -ne (Get-OverflowWindow)) { return $true }
  $tr = [System.Windows.Automation.AutomationElement]::FromHandle([TrayWinProbe]::FindWindow('Shell_TrayWnd', $null))
  if ($env:SA_TRAY_DEBUG) { [Console]::Error.WriteLine("Open-Overflow: tr=" + ($null -ne $tr) + " class=[" + $tr.Current.ClassName + "] name=[" + $tr.Current.Name + "] rect=" + $tr.Current.BoundingRectangle) }
  if ($null -eq $tr) { return $false }
  # UIA's taskbar tree can be momentarily empty right after the panel closes; retry a few times.
  for ($attempt = 0; $attempt -lt 5; $attempt++) {
    $all = $tr.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    if ($env:SA_TRAY_DEBUG) { [Console]::Error.WriteLine("Open-Overflow attempt ${attempt}: n=" + $all.Count) }
    if ($env:SA_TRAY_DEBUG -and $attempt -eq 0) { for ($d = 0; $d -lt [Math]::Min(30, $all.Count); $d++) { [Console]::Error.WriteLine("  d${d}: [" + $all[$d].Current.Name + "] " + $all[$d].Current.ControlType.ProgrammaticName) } }
    for ($i = 0; $i -lt $all.Count; $i++) {
      if ($env:SA_TRAY_DEBUG -and $all[$i].Current.Name -like '*图标*') { [Console]::Error.WriteLine("  icon-like name=[" + $all[$i].Current.Name + "] type=[" + $all[$i].Current.ControlType.ProgrammaticName + "]") }
      if ($all[$i].Current.Name -like '显示隐藏的图标*' -and $all[$i].Current.ControlType.ProgrammaticName -eq 'ControlType.Button') {
        $clicked = $false
        try { $all[$i].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); $clicked = $true } catch { }
        if ($env:SA_TRAY_DEBUG) { [Console]::Error.WriteLine("Open-Overflow: clicked=" + $clicked) }
        if (-not $clicked) {
          try {
            [void][TrayWinProbe]::SetProcessDPIAware()
            $r = $all[$i].Current.BoundingRectangle
            $cx = [int]($r.X + $r.Width / 2); $cy = [int]($r.Y + $r.Height / 2)
            [void][TrayWinProbe]::SetCursorPos($cx, $cy)
            Start-Sleep -Milliseconds 100
            [TrayWinProbe]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
            Start-Sleep -Milliseconds 60
            [TrayWinProbe]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
          } catch { }
        }
        for ($k = 0; $k -lt 8; $k++) {
          Start-Sleep -Milliseconds 200
          if ($null -ne (Get-OverflowWindow)) { return $true }
        }
      }
    }
    Start-Sleep -Milliseconds 300
  }
  return $false
}
function Get-TrayButtons {
  $w = Get-OverflowWindow
  if ($null -eq $w) { return @() }
  $d = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $out = @()
  for ($i = 0; $i -lt $d.Count; $i++) {
    if ($d[$i].Current.ControlType -eq [System.Windows.Automation.ControlType]::Button) {
      $out += [pscustomobject]@{ el = $d[$i]; name = [string]$d[$i].Current.Name; rect = ("" + $d[$i].Current.BoundingRectangle) }
    }
  }
  return $out
}
function Invoke-TrayButton($b) {
  try { $b.el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); return $true } catch { return $false }
}

# Already restored? (a big visible window for the target process exists)
$before = [TrayWinProbe]::Big($Proc)
if ($env:SA_TRAY_DEBUG) { [Console]::Error.WriteLine("tray: before=[" + $before + "]") }
if ($before -ne '') { [pscustomobject]@{ ok = $true; method = 'already'; window = $before } | ConvertTo-Json -Compress; exit 0 }

if (-not (Open-Overflow)) { [pscustomobject]@{ ok = $false; error = 'tray-overflow-unavailable' } | ConvertTo-Json -Compress; exit 0 }
$buttons = @(Get-TrayButtons)
$named = @($buttons | Where-Object { $_.name -and $_.name.ToLower().Contains($Proc.ToLower()) })
$tried = New-Object 'System.Collections.Generic.HashSet[string]'
$candidates = @()
if ($named.Count -gt 0) { $candidates = $named }
else { $candidates = @($buttons | Where-Object { -not $_.name }) }

foreach ($b in $candidates) {
  $key = [string]$b.rect
  if (-not $tried.Add($key)) { continue }
  if ($null -eq (Get-OverflowWindow)) { if (-not (Open-Overflow)) { break }; $buttons = @(Get-TrayButtons); $b = ($buttons | Where-Object { ("" + $_.rect) -eq $key } | Select-Object -First 1); if ($null -eq $b) { continue } }
  [void](Invoke-TrayButton $b)
  Start-Sleep -Milliseconds 800
  $got = [TrayWinProbe]::Big($Proc)
  if ($got -ne '') { [pscustomobject]@{ ok = $true; method = 'tray-icon'; window = $got } | ConvertTo-Json -Compress; exit 0 }
}
[pscustomobject]@{ ok = $false; error = 'tray-icon-not-found'; tried = $tried.Count } | ConvertTo-Json -Compress
