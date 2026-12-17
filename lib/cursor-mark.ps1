param(
  [int]$X = 100,
  [int]$Y = 100,
  [int]$DurationMs = 1200,
  [string]$Label = ''
)

Add-Type -AssemblyName System.Windows.Forms | Out-Null
Add-Type -AssemblyName System.Drawing | Out-Null
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class CursorWin32 {
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@

# 先声明 DPI 感知，保证传入的坐标就是物理像素（否则 200% 缩放下会画偏）
[CursorWin32]::SetProcessDPIAware() | Out-Null

$screen = [System.Windows.Forms.SystemInformation]::VirtualScreen
$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$form.Bounds = $screen
$form.TopMost = $true
$form.ShowInTaskbar = $false
$form.BackColor = [System.Drawing.Color]::Fuchsia
$form.TransparencyKey = [System.Drawing.Color]::Fuchsia
$form.DoubleBuffered = $true

$script:start = Get-Date
$markX = $X - $screen.X
$markY = $Y - $screen.Y

$form.Add_Paint({
  param($sender, $e)
  $g = $e.Graphics
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $t = [Math]::Min(1.0, ((Get-Date) - $script:start).TotalMilliseconds / [Math]::Max(1, $DurationMs))
  $alpha = [int](255 * (1 - $t))
  if ($alpha -lt 0) { $alpha = 0 }
  $ring = 14 + 26 * $t
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb($alpha, 56, 189, 248), 4)
  $g.DrawEllipse($pen, $markX - $ring, $markY - $ring, $ring * 2, $ring * 2)
  $fill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($alpha, 255, 255, 255))
  $g.FillEllipse($fill, $markX - 5, $markY - 5, 10, 10)
  $pen.Dispose()
  $fill.Dispose()
})

$form.Add_Shown({
  $ex = [CursorWin32]::GetWindowLong($form.Handle, -20)
  [CursorWin32]::SetWindowLong($form.Handle, -20, $ex -bor 0x20 -bor 0x80000 -bor 0x08000000) | Out-Null
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 30
$timer.Add_Tick({
  $form.Invalidate()
  if (((Get-Date) - $script:start).TotalMilliseconds -gt $DurationMs) {
    $timer.Stop()
    $form.Close()
  }
})
$timer.Start()

[System.Windows.Forms.Application]::Run($form)
