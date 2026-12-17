param([int64]$Hwnd)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class SaWinMetrics {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[void][SaWinMetrics]::SetProcessDPIAware()
$h = [IntPtr]$Hwnd
$r = New-Object SaWinMetrics+RECT
$hr = [SaWinMetrics]::DwmGetWindowAttribute($h, 9, [ref]$r, [System.Runtime.InteropServices.Marshal]::SizeOf($r))
$dpi = 0
try { $dpi = [int][SaWinMetrics]::GetDpiForWindow($h) } catch { }
if ($hr -eq 0 -and $r.Right -gt $r.Left -and $r.Bottom -gt $r.Top) {
  Write-Output ("{0} {1} {2} {3} {4}" -f $r.Left, $r.Top, $r.Right, $r.Bottom, $dpi)
} else {
  Write-Output ("fail {0} {1}" -f $hr, $dpi)
}