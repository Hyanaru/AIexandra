$ErrorActionPreference = "Stop"
$url = $env:AIEX_YOUTUBE_URL
if (-not $url) { exit 2 }

Add-Type -Namespace Aiex -Name BraveWindow -MemberDefinition @"
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
"@

function Get-BraveWindow {
  Get-Process -Name brave -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 } |
    Sort-Object { if ($_.MainWindowTitle -match "YouTube") { 0 } else { 1 } } |
    Select-Object -First 1
}

function Test-BraveForeground {
  $foreground = [Aiex.BraveWindow]::GetForegroundWindow()
  $processId = 0
  [void][Aiex.BraveWindow]::GetWindowThreadProcessId($foreground, [ref]$processId)
  if ($processId -eq 0) { return $false }
  return (Get-Process -Id $processId -ErrorAction SilentlyContinue).ProcessName -eq "brave"
}

function Focus-Brave([IntPtr]$handle) {
  [Aiex.BraveWindow]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [Aiex.BraveWindow]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  if ([Aiex.BraveWindow]::IsIconic($handle)) {
    [void][Aiex.BraveWindow]::ShowWindow($handle, 9)
  }
  [void][Aiex.BraveWindow]::SetForegroundWindow($handle)
  Start-Sleep -Milliseconds 200
  return Test-BraveForeground
}

function Minimize-Brave {
  foreach ($wait in 1..8) {
    Get-Process -Name brave -ErrorAction SilentlyContinue |
      Where-Object { $_.MainWindowHandle -ne 0 } |
      ForEach-Object {
        [void][Aiex.BraveWindow]::ShowWindow($_.MainWindowHandle, 6)
        [void][Aiex.BraveWindow]::ShowWindow($_.MainWindowHandle, 11)
      }
    Start-Sleep -Milliseconds 250
  }
}

$window = Get-BraveWindow
if (-not $window) {
  if (-not $env:AIEX_BRAVE_EXE) { exit 2 }
  Start-Process -FilePath $env:AIEX_BRAVE_EXE -ArgumentList $url -WindowStyle Minimized
  for ($i = 0; $i -lt 15 -and -not (Get-BraveWindow); $i++) { Start-Sleep -Milliseconds 200 }
  Minimize-Brave
  exit 4
}

$focused = $false
foreach ($try in 1..3) {
  if (Focus-Brave $window.MainWindowHandle) { $focused = $true; break }
}
if ($focused) {
  Set-Clipboard -Value $url
  $shell = New-Object -ComObject WScript.Shell
  Start-Sleep -Milliseconds 80
  $shell.SendKeys("^l")
  Start-Sleep -Milliseconds 120
  $shell.SendKeys("^a")
  Start-Sleep -Milliseconds 40
  $shell.SendKeys("^v")
  Start-Sleep -Milliseconds 60
  $shell.SendKeys("{ENTER}")
}
Minimize-Brave
exit 0
