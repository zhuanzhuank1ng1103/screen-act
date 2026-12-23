param(
  [string]$Op = 'observe',
  [string]$Title = '',
  [string]$Type = '',
  [string]$Name = '',
  [string]$Aid = '',
  [int]$Index = 0,
  [string]$Value = '',
  [switch]$RequireUnambiguous
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }
Add-Type -AssemblyName UIAutomationClient | Out-Null
Add-Type -AssemblyName UIAutomationTypes | Out-Null
if (-not ('ScreenActUiaWin32' -as [type])) {
  Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class ScreenActUiaWin32 {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int maxCount);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
  public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  public static bool IsPasswordEdit(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    return (GetWindowLong(hWnd, -16) & 0x0020) != 0; // GWL_STYLE & ES_PASSWORD
  }
  public static string GetText(IntPtr hWnd) {
    var sb = new StringBuilder(2048);
    GetWindowText(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }
}
"@
}
$AE = [System.Windows.Automation.AutomationElement]
$root = $AE::RootElement
$trueCond = [System.Windows.Automation.Condition]::TrueCondition

function Out-Json($obj) { $obj | ConvertTo-Json -Depth 8 -Compress }

function Get-TopWindows {
  $list = @()
  try {
    foreach ($w in $root.FindAll([System.Windows.Automation.TreeScope]::Children, $trueCond)) {
      try { if ($w.Current.Name) { $list += [string]$w.Current.Name } } catch {}
    }
  } catch {}
  return $list
}

function Find-Window([string]$t) {
  $first = $null
  foreach ($w in $root.FindAll([System.Windows.Automation.TreeScope]::Children, $trueCond)) {
    try {
      $n = [string]$w.Current.Name
      if (-not $n) { continue }
      if ($t -and $n -eq $t) { return $w }
      if ($t -and $n -like "*$t*") { if (-not $first) { $first = $w } }
    } catch {}
  }
  return $first
}

function Get-Elements($win) {
  $out = New-Object System.Collections.ArrayList
  $all = $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, $trueCond)
  foreach ($e in $all) {
    try {
      $c = $e.Current
      $r = $c.BoundingRectangle
      if ($r.Width -le 1 -or $r.Height -le 1) { continue }
      $ct = ([string]$c.ControlType.ProgrammaticName) -replace '^ControlType\.', ''
      $cls = ''
      try { $cls = [string]$c.ClassName } catch {}
      $hwnd = 0
      try { $hwnd = [int]$c.NativeWindowHandle } catch {}
      # WinForms controls can arrive through the UIA proxy as Pane + no patterns, but their
      # native window class + HWND let us name them semantically and act via Win32 messages.
      $type = $ct
      if ($ct -eq 'Pane' -and $cls -match '^WindowsForms') {
        if ($cls -match '\.BUTTON\.') { $type = 'Button' }
        elseif ($cls -match '\.EDIT\.') { $type = 'Edit' }
        elseif ($cls -match '\.STATIC\.') { $type = 'Text' }
      }
      $val = ''
      $settable = $false
      try {
        $vp = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        if ($vp) { $val = [string]$vp.Current.Value; $settable = $true }
      } catch {}
      $inv = $false
      try {
        $p = $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
        if ($p) { $inv = $true }
      } catch {}
      $isPassword = $false
      try { $isPassword = [bool]$c.IsPassword } catch {}
      if (-not $isPassword -and $hwnd -ne 0) { try { $isPassword = [ScreenActUiaWin32]::IsPasswordEdit([IntPtr]$hwnd) } catch {} }
      if ($type -eq 'Edit' -and $hwnd -ne 0 -and $cls -match '\.EDIT\.') {
        $settable = $true
        if (-not $val) { try { $val = [string][ScreenActUiaWin32]::GetText([IntPtr]$hwnd) } catch {} }
      }
      if ($type -eq 'Button' -and $hwnd -ne 0 -and $cls -match '\.BUTTON\.') { $inv = $true }
      [void]$out.Add([pscustomobject]@{
        type = $type
        rawType = $ct
        cls = $cls
        hwnd = $hwnd
        name = [string]$c.Name
        aid = [string]$c.AutomationId
        value = $val
        enabled = [bool]$c.IsEnabled
        x = [int]$r.X
        y = [int]$r.Y
        w = [int]$r.Width
        h = [int]$r.Height
        invokable = $inv
        settable = $settable
        isPassword = $isPassword
      })
    } catch {}
  }
  return ,$out
}

function Fingerprint($els) {
  $lines = @()
  foreach ($el in $els) {
    $lines += [string]$el.type + '|' + [string]$el.name + '|' + [string]$el.aid + '|' + [string]$el.value + '|' + [string]$el.enabled
  }
  return ($lines -join "`n")
}

function Out-Element($el) {
  $masked = [bool]$el.isPassword
  $v = ''
  $nm = ''
  if ($masked) { if ([string]$el.value) { $v = '已填写' } }
  else { $v = [string]$el.value }
  if ($masked) { $nm = '' } else { $nm = [string]$el.name }
  return [pscustomobject]@{
    type = [string]$el.type; rawType = [string]$el.rawType; cls = [string]$el.cls; hwnd = [int]$el.hwnd;
    name = $nm; nameRedacted = $masked; aid = [string]$el.aid; value = $v; enabled = [bool]$el.enabled;
    x = [int]$el.x; y = [int]$el.y; w = [int]$el.w; h = [int]$el.h;
    invokable = [bool]$el.invokable; settable = [bool]$el.settable; isPassword = $masked
  }
}
function Info-Of($els, [int]$max = 80) {
  $take = $els
  if ($els.Count -gt $max) { $take = @($els | Select-Object -First $max) }
  $out = @()
  foreach ($el in $take) { $out += (Out-Element $el) }
  return $out
}

try {
  if ($Op -eq 'windows') {
    Out-Json ([pscustomobject]@{ ok = $true; op = 'windows'; windows = @(Get-TopWindows) })
    exit
  }
  if (-not $Title) {
    Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'window-title-required'; windows = @(Get-TopWindows | Select-Object -First 40) })
    exit
  }
  $win = Find-Window $Title
  if (-not $win) {
    Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'window-not-found'; windows = @(Get-TopWindows | Select-Object -First 40) })
    exit
  }
  $winTitle = ''
  try { $winTitle = [string]$win.Current.Name } catch {}

  if ($Op -eq 'observe') {
    $els = Get-Elements $win
    Out-Json ([pscustomobject]@{ ok = $true; op = 'observe'; window = $winTitle; count = $els.Count; elements = @(Info-Of $els) })
    exit
  }

  if ($Op -eq 'invoke' -or $Op -eq 'setvalue') {
    $before = Get-Elements $win
    $cands = @()
    foreach ($el in $before) {
      if ($Type -and ($el.type -ne $Type)) { continue }
      if ($Aid -and ($el.aid -ne $Aid)) { continue }
      $cands += $el
    }
    if ($Name) {
      $exact = @($cands | Where-Object { $_.name -eq $Name })
      if ($exact.Count -gt 0) { $cands = $exact }
      else { $cands = @($cands | Where-Object { $_.name -like "*$Name*" }) }
    }
    if ($cands.Count -eq 0) {
      Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'element-not-found'; window = $winTitle; count = $before.Count; types = @($before | ForEach-Object { $_.type } | Select-Object -Unique) })
      exit
    }
    if ($RequireUnambiguous -and $cands.Count -gt 1) {
      $candidateInfo = @($cands | Select-Object -First 8 | ForEach-Object {
        $ciName = if ([bool]$_.isPassword) { '' } else { [string]$_.name }
        [pscustomobject]@{ type = $_.type; name = $ciName; aid = $_.aid; x = $_.x; y = $_.y; w = $_.w; h = $_.h; isPassword = [bool]$_.isPassword }
      })
      Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'ambiguous'; window = $winTitle; targetCount = $cands.Count; candidates = $candidateInfo })
      exit
    }
    if ($Index -lt 0 -or $Index -ge $cands.Count) {
      Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'index-out-of-range'; targetCount = $cands.Count })
      exit
    }
    $info = $cands[$Index]
    # Resolve the real AutomationElement again for the picked candidate.
    $real = $null
    if ($info.hwnd -ne 0) {
      try { $real = $AE::FromHandle([IntPtr]$info.hwnd) } catch {}
    }
    if (-not $real) {
      $wantRaw = $info.rawType
      if (-not $wantRaw) { $wantRaw = $info.type }
      foreach ($e in $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, $trueCond)) {
        try {
          $c = $e.Current
          $rawNow = ([string]$c.ControlType.ProgrammaticName) -replace '^ControlType\.', ''
          if ($rawNow -ne $wantRaw) { continue }
          if ([string]$c.Name -ne $info.name) { continue }
          if ([string]$c.AutomationId -ne $info.aid) { continue }
          $r = $c.BoundingRectangle
          if ([int]$r.X -ne $info.x -or [int]$r.Y -ne $info.y) { continue }
          $real = $e
          break
        } catch {}
      }
    }
    if (-not $real) {
      Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'element-stale' })
      exit
    }
    $patternError = ''
    $via = ''
    try {
      if ($Op -eq 'invoke') {
        $done = $false
        try {
          $p = $real.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
          if ($p) { $p.Invoke(); $done = $true; $via = 'InvokePattern' }
        } catch {}
        if (-not $done -and $info.hwnd -ne 0 -and $info.cls -match '\.BUTTON\.') {
          [void][ScreenActUiaWin32]::SendMessage([IntPtr]$info.hwnd, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
          $done = $true
          $via = 'BM_CLICK'
        }
        if (-not $done) { throw 'InvokePattern not available' }
      } else {
        $done = $false
        try {
          $p = $real.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
          if ($p) { $p.SetValue($Value); $done = $true; $via = 'ValuePattern' }
        } catch {}
        if (-not $done -and $info.hwnd -ne 0 -and $info.cls -match '\.EDIT\.') {
          [void][ScreenActUiaWin32]::SendMessage([IntPtr]$info.hwnd, 0x000C, [IntPtr]::Zero, $Value)
          $done = $true
          $via = 'WM_SETTEXT'
        }
        if (-not $done) { throw 'ValuePattern not available' }
      }
    } catch { $patternError = [string]$_.Exception.Message }
    if ($patternError) {
      Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'pattern-failed'; detail = $patternError; matched = (Out-Element $info) })
      exit
    }
    Start-Sleep -Milliseconds 80
    $after = Get-Elements $win
    $changed = (Fingerprint $before) -ne (Fingerprint $after)

    $changes = @()
    try {
      foreach ($b in $before) {
        $a = $null
        foreach ($cand in $after) {
          if ([string]$cand.type -eq [string]$b.type -and [string]$cand.name -eq [string]$b.name -and [string]$cand.aid -eq [string]$b.aid -and [int]$cand.x -eq [int]$b.x -and [int]$cand.y -eq [int]$b.y) { $a = $cand; break }
        }
        if ($null -eq $a) { continue }
        if ([string]$b.value -ne [string]$a.value) {
          $sensitive = [bool]$b.isPassword -or [bool]$a.isPassword -or ([string]$b.name -match '密码|口令|password|passwd|验证码|token|secret|pin')
          $dispName = if ($sensitive) { '密码框' } else { [string]$b.name }
          $fromVal = if ($sensitive) { if ([string]$b.value) { '已填写' } else { '' } } else { [string]$b.value }
          $toVal = if ($sensitive) { if ([string]$a.value) { '已填写' } else { '' } } else { [string]$a.value }
          $changes += [pscustomobject]@{ type = [string]$b.type; name = $dispName; aid = [string]$b.aid; field = 'value'; from = $fromVal; to = $toVal }
        }
        if ([bool]$b.enabled -ne [bool]$a.enabled) {
          $ename = if ([bool]$b.isPassword -or [bool]$a.isPassword -or ([string]$b.name -match '密码|口令|password|passwd|验证码|token|secret|pin')) { '密码框' } else { [string]$b.name }
          $changes += [pscustomobject]@{ type = [string]$b.type; name = $ename; aid = [string]$b.aid; field = 'enabled'; from = [string]$b.enabled; to = [string]$a.enabled }
        }
      }
    } catch { $changes = @() }    Out-Json ([pscustomobject]@{
      ok = $true
      op = $Op
      action = $Op
      window = $winTitle
      matched = (Out-Element $info)
      via = $via
      targetCount = $cands.Count
      uiChanged = $changed
      changes = @($changes)
      count = $after.Count
      elements = @(Info-Of $after)
    })
    exit
  }

  Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'bad-op' })
} catch {
  $msg = [string]$_.Exception.Message
  Out-Json ([pscustomobject]@{ ok = $false; op = $Op; error = 'uia-exception'; detail = $msg })
}
