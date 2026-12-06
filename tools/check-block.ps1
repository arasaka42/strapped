& {
$ErrorActionPreference = 'Stop'
# The test gate on the user's PC, pasted into PowerShell 7. Claude fills the SLOTS and
# sends the block whole; everything below the slots stays as tested. It runs main's
# tools/check.js (fetch, pin, clean tree, switch, node --test verdict) from scratch/,
# and copies its output to the clipboard whether the check passes or not.
[Console]::OutputEncoding = [Text.Encoding]::UTF8
# ===== SLOTS =====
$Candidates = @((Join-Path $HOME 'Desktop\Projects\strapped'))
$Branch = 'main'
$Pin    = '0000000000000000000000000000000000000000'
$Tests  = 140
# =================
$Out = [System.Collections.Generic.List[string]]::new()
$log = $null
function Say([string]$m) { $m; $Out.Add($m); if ($log) { Add-Content -LiteralPath $log -Value $m -Encoding utf8 } }
function Nat([string]$Exe, [string[]]$A) {
  $o = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  $r = @(& $Exe @A 2>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE
  $ErrorActionPreference = $o
  return [pscustomobject]@{ Code = $c; Lines = $r }
}
try {
  $Main = @($Candidates | Where-Object { Test-Path -LiteralPath (Join-Path $_ '.git') -PathType Container }) | Select-Object -First 1
  if (-not $Main) { throw "no main folder (a .git directory, not a worktree) at: $($Candidates -join ', ')" }
  $scr = Join-Path $Main 'scratch'
  $null = New-Item -ItemType Directory -Force -Path $scr
  $log = Join-Path $scr 'check.log'
  Say ("[{0}] fetch main for tools/check.js" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
  $f = Nat git @('-C', $Main, 'fetch', 'origin', 'main')
  if ($f.Code -ne 0) { throw "git fetch origin main exit $($f.Code): $($f.Lines -join ' ')" }
  $s = Nat git @('-C', $Main, 'show', 'origin/main:tools/check.js')
  if ($s.Code -ne 0) { throw "origin/main has no tools/check.js yet: $($s.Lines -join ' ')" }
  $script = Join-Path $scr 'check.js'
  [IO.File]::WriteAllText($script, (($s.Lines -join "`n") + "`n"), [Text.UTF8Encoding]::new($false))
  Push-Location -LiteralPath $Main
  try { $r = Nat node @($script, '--root', $Main, '--branch', $Branch, '--pin', $Pin, '--tests', "$Tests") } finally { Pop-Location }
  $r.Lines | ForEach-Object { Say $_ }
  if ($r.Code -ne 0) { Say "check exit $($r.Code): read the REFUSED lines above" }
} catch {
  Say "ERROR: $($_.Exception.Message)"
} finally {
  $Out | Set-Clipboard
  if ($log) { Add-Content -LiteralPath $log -Value '--- copied to clipboard ---' -Encoding utf8 }
  "$($Out.Count) lines copied to clipboard"
}
}
