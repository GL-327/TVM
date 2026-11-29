# Drive headless Gemini agents in Antigravity. Picks the hub file whose language server is running.
#   gemini.ps1 new  "<title>" "<brief path>"     -> prints the conversation id
#   gemini.ps1 send "<conversation id>" "<message>"
param([string]$Action, [string]$A, [string]$B)
# Model: Gemini 4 Neon (medium) unless TVM_GEMINI_MODEL says otherwise (pro, flash, gemini-4-neon-xhigh, ...).
$model = if ($env:TVM_GEMINI_MODEL) { $env:TVM_GEMINI_MODEL } else { "gemini-4-neon-medium" }
$hub = Get-ChildItem "$env:USERPROFILE\.gemini\antigravity\daemon\hub_*.json" | Sort-Object LastWriteTime -Descending |
  ForEach-Object { Get-Content $_.FullName -Raw | ConvertFrom-Json } |
  Where-Object { Get-Process -Id $_.pid -ErrorAction SilentlyContinue } | Select-Object -First 1
if (-not $hub) { Write-Output "NO RUNNING ANTIGRAVITY"; exit 2 }
$env:ANTIGRAVITY_LS_ADDRESS = "127.0.0.1:$($hub.httpPort)"
$env:ANTIGRAVITY_CSRF_TOKEN = $hub.csrfToken
$bat = "$env:USERPROFILE\.gemini\antigravity\bin\agentapi.bat"
$out = if ($Action -eq 'new') {
  & $bat new-conversation "--model=$model" "--title=$A" "Read the job file $B in full and do the job exactly as written, using absolute paths and PowerShell. Finish by writing the report file it names, then stop." 2>$null
} elseif ($Action -eq 'send') {
  & $bat send-message $A $B 2>$null
} else { "usage: new|send" }
$text = ($out -join "`n")
$id = [regex]::Match($text, '"conversationId":\s*"([^"]+)"').Groups[1].Value
if ($id) { Write-Output $id } elseif ($text -match 'sendMessage') { Write-Output "sent" } else { Write-Output "FAILED: $($text.Substring(0, [Math]::Min(300, $text.Length)))" }
