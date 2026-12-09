# AskBot LLM eval - send test questions to a local Ollama and score tool choice.
# Run:  powershell -ExecutionPolicy Bypass -File .\eval.ps1 -Model qwen2.5:3b
# Needs eval-config.json + questions.json in the same folder. Nothing leaves this computer
# (calls http://localhost:11434 only). Doc: docs/modules/askbot.md (section: AI)
# NOTE: keep this file ASCII-only - Windows PowerShell 5.1 misreads UTF-8 without BOM.
param(
  [string]$Model = 'qwen2.5:3b',
  [string]$Url = 'http://localhost:11434',
  [switch]$NoThink   # for qwen3: add "think": false (drop the switch if Ollama returns an error)
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

$cfg = [IO.File]::ReadAllText((Join-Path $here 'eval-config.json'), $utf8) | ConvertFrom-Json
$qs  = [IO.File]::ReadAllText((Join-Path $here 'questions.json'), $utf8) | ConvertFrom-Json

# work date: before 08:00 = previous day (same rule as getWorkDate())
$now = Get-Date
$work = if ($now.Hour -lt 8) { $now.AddDays(-1) } else { $now }
$system = $cfg.system.Replace('{{TODAY}}', $work.ToString('yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture))

function Ask([string]$question) {
  $body = @{
    model    = $Model
    stream   = $false
    messages = @(@{ role = 'system'; content = $system }, @{ role = 'user'; content = $question })
    tools    = $cfg.tools
    options  = @{ temperature = 0 }
  }
  if ($NoThink) { $body.think = $false }
  $json = ConvertTo-Json -InputObject $body -Depth 30 -Compress
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $r = Invoke-WebRequest -Uri "$Url/api/chat" -Method Post -UseBasicParsing `
        -ContentType 'application/json; charset=utf-8' -Body $utf8.GetBytes($json) -TimeoutSec 300
  $sw.Stop()
  $text = $utf8.GetString($r.RawContentStream.ToArray())
  return @{ msg = ($text | ConvertFrom-Json).message; sec = [math]::Round($sw.Elapsed.TotalSeconds, 1) }
}

# subject compare: lower-case, drop spaces/dashes and the word line, then "contains"
function NormS([string]$s) {
  if (-not $s) { return '' }
  $t = $s.ToLowerInvariant() -replace '[\s\-_/.]', ''
  $t = $t -replace 'line', ''
  $t = $t.Replace([string][char]0x0E44 + [char]0x0E25 + [char]0x0E19 + [char]0x0E4C, '')   # Thai word for line
  return $t
}

Write-Host "Model: $Model  |  warming up (first load is slow, not counted)..."
try { [void](Ask 'test') } catch { Write-Host "Cannot reach Ollama at $Url : $($_.Exception.Message)" -ForegroundColor Red; exit 1 }

$rows = @(); $i = 0
foreach ($t in $qs) {
  $i++
  try { $res = Ask $t.q } catch { $res = @{ msg = $null; sec = -1; err = $_.Exception.Message } }
  $call = $null; $targs = $null
  if ($res.msg -and $res.msg.tool_calls) {
    $call = $res.msg.tool_calls[0].'function'.name
    $targs = $res.msg.tool_calls[0].'function'.arguments
    if ($targs -is [string]) { try { $targs = $targs | ConvertFrom-Json } catch { $targs = $null } }
  }
  $toolOk = ($call -eq $t.tool) -or ((-not $call) -and (-not $t.tool))
  $detail = @()
  $argOk = $toolOk
  if ($toolOk -and $t.tool) {
    foreach ($k in 'period', 'shift', 'month') {
      if ($null -ne $t.$k) {
        $got = if ($targs) { $targs.$k } else { $null }
        if ("$got" -ne "$($t.$k)") { $argOk = $false; $detail += "$k=$got (want $($t.$k))" }
      }
    }
    if ($t.subject) {
      $got = if ($targs) { $targs.subject } else { $null }
      if (-not (NormS $got).Contains((NormS $t.subject))) { $argOk = $false; $detail += "subject=$got (want $($t.subject))" }
    }
  }
  $mark = if ($argOk) { 'OK  ' } elseif ($toolOk) { 'ARG ' } else { 'FAIL' }
  $color = if ($argOk) { 'Green' } elseif ($toolOk) { 'Yellow' } else { 'Red' }
  $gotTool = if ($call) { $call } else { '(none)' }
  Write-Host ("{0,2}. {1} {2,5}s  want={3,-14} got={4,-14} {5}" -f $i, $mark, $res.sec, ($(if ($t.tool) { $t.tool } else { '(none)' })), $gotTool, ($detail -join '; '))  -ForegroundColor $color
  $rows += [pscustomobject]@{
    no = $i; question = $t.q; source = $(if ($t.src) { $t.src } else { 'written' })
    want_tool = $t.tool; got_tool = $call
    got_args = $(if ($targs) { ConvertTo-Json -InputObject $targs -Compress } else { '' })
    tool_ok = $toolOk; all_ok = $argOk; seconds = $res.sec; note = ($detail -join '; ') + $res.err
    ai_text = $(if ($res.msg) { "$($res.msg.content)".Trim() } else { '' })
  }
}

$n = $rows.Count
$tOk = @($rows | Where-Object tool_ok).Count
$aOk = @($rows | Where-Object all_ok).Count
$secs = @($rows | Where-Object { $_.seconds -ge 0 } | ForEach-Object seconds)
$avg = if ($secs.Count) { [math]::Round(($secs | Measure-Object -Average).Average, 1) } else { 0 }
$max = if ($secs.Count) { ($secs | Measure-Object -Maximum).Maximum } else { 0 }

$safe = $Model -replace '[^A-Za-z0-9.\-]', '_'
$out = Join-Path $here "result-$safe.csv"
$csv = ($rows | ConvertTo-Csv -NoTypeInformation) -join "`r`n"
[IO.File]::WriteAllText($out, $csv, (New-Object System.Text.UTF8Encoding($true)))   # BOM = Excel shows Thai

Write-Host ''
Write-Host "==== $Model ===="
Write-Host "Right tool      : $tOk / $n"
Write-Host "Right tool+args : $aOk / $n"
Write-Host "Seconds avg/max : $avg / $max"
Write-Host "Saved           : $out"
