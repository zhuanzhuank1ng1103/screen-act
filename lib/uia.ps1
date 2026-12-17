param(
  [string]$TitleLike = '',
  [int]$MaxElements = 120,
  [string]$Types = 'Button,CheckBox,ComboBox,TabItem,MenuItem,Hyperlink,Edit,ListItem'
)

$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

Add-Type -AssemblyName UIAutomationClient | Out-Null
Add-Type -AssemblyName UIAutomationTypes | Out-Null

$sw = [Diagnostics.Stopwatch]::StartNew()
$root = [System.Windows.Automation.AutomationElement]::RootElement
$kids = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)

$win = $null
foreach ($k in $kids) {
  $n = $k.Current.Name
  if ($n -and $TitleLike -and $n -like "*$TitleLike*") { $win = $k; break }
}
if (-not $win) {
  $names = @()
  foreach ($k in $kids) { if ($k.Current.Name) { $names += $k.Current.Name } }
  [pscustomobject]@{ ok = $false; error = 'window-not-found'; windows = $names } | ConvertTo-Json -Compress
  exit
}

$wr = $win.Current.BoundingRectangle
$wx = [int]$wr.X; $wy = [int]$wr.Y; $ww = [int]$wr.Width; $wh = [int]$wr.Height

$typeMap = @{
  'Button'    = [System.Windows.Automation.ControlType]::Button
  'Edit'      = [System.Windows.Automation.ControlType]::Edit
  'TabItem'   = [System.Windows.Automation.ControlType]::TabItem
  'CheckBox'  = [System.Windows.Automation.ControlType]::CheckBox
  'ComboBox'  = [System.Windows.Automation.ControlType]::ComboBox
  'ListItem'  = [System.Windows.Automation.ControlType]::ListItem
  'MenuItem'  = [System.Windows.Automation.ControlType]::MenuItem
  'Hyperlink' = [System.Windows.Automation.ControlType]::Hyperlink
  'Text'      = [System.Windows.Automation.ControlType]::Text
}
$want = $Types -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $typeMap.ContainsKey($_) }

$seen = @{}
$items = New-Object System.Collections.ArrayList
foreach ($t in $want) {
  $c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $typeMap[$t])
  foreach ($e in $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, $c)) {
    $r = $e.Current.BoundingRectangle
    if ($r.IsEmpty -or $r.Width -le 1 -or $r.Height -le 1) { continue }
    # 只保留在窗口可见区域内的元素（滚出视口的 y 会是很大的负数）
    if ($r.X -lt $wx -or $r.Y -lt $wy -or ($r.X + $r.Width) -gt ($wx + $ww) -or ($r.Y + $r.Height) -gt ($wy + $wh)) { continue }
    $name = $e.Current.Name
    if (-not $name) { continue }
    if ($name.Length -gt 100) { $name = $name.Substring(0, 100) }
    $key = "$t|$name|$([int]$r.X)|$([int]$r.Y)"
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = 1
    [void]$items.Add([pscustomobject]@{
      type = $t
      name = $name
      x = [int]$r.X
      y = [int]$r.Y
      w = [int]$r.Width
      h = [int]$r.Height
      enabled = [bool]$e.Current.IsEnabled
      aid = $e.Current.AutomationId
    })
  }
}

$sorted = $items | Sort-Object -Property @{ Expression = { $_.y } }, @{ Expression = { $_.x } }
$total = $items.Count
$list = @($sorted | Select-Object -First $MaxElements)

[pscustomobject]@{
  ok = $true
  window = $win.Current.Name
  windowRect = @($wx, $wy, $ww, $wh)
  hwnd = [int64]$win.Current.NativeWindowHandle
  elapsedMs = $sw.ElapsedMilliseconds
  total = $total
  truncated = ($total -gt $MaxElements)
  elements = $list
} | ConvertTo-Json -Depth 4 -Compress
