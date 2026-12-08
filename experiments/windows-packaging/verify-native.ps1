param([Parameter(Mandatory=$true)][string] $Exe, [Parameter(Mandatory=$true)][string] $ExpectedSha256)
$ErrorActionPreference = 'Stop'
if ($ExpectedSha256 -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid expected digest' }
$resolved = (Resolve-Path -LiteralPath $Exe).ProviderPath
if ((Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ExpectedSha256) {
  throw 'Artifact checksum mismatch before execution'
}

function Invoke-Captured([string] $Arguments) {
  $si = [Diagnostics.ProcessStartInfo]::new()
  $si.FileName = $resolved
  $si.Arguments = $Arguments
  $si.UseShellExecute = $false
  $si.CreateNoWindow = $true
  foreach ($name in @('NODE_OPTIONS','NODE_PATH')) { $null = $si.Environment.Remove($name) }
  $si.RedirectStandardOutput = $true
  $si.RedirectStandardError = $true
  $proc = [Diagnostics.Process]::Start($si)
  $stdout = [IO.MemoryStream]::new()
  $stderr = [IO.MemoryStream]::new()
  try {
    $readOut = $proc.StandardOutput.BaseStream.CopyToAsync($stdout)
    $readErr = $proc.StandardError.BaseStream.CopyToAsync($stderr)
    if (-not $proc.WaitForExit(10000)) { $proc.Kill(); throw 'Diagnostic execution timed out' }
    if (-not [Threading.Tasks.Task]::WaitAll(@($readOut,$readErr),2000)) { throw 'Diagnostic output timed out' }
    if ($proc.ExitCode -ne 0 -or $stderr.Length -ne 0 -or $stdout.Length -gt 200000) {
      throw 'Diagnostic process failed or emitted unexpected output'
    }
    return ,$stdout.ToArray()
  } finally {
    $stdout.Dispose(); $stderr.Dispose(); $proc.Dispose()
  }
}

$expected = '{"event":"packaging_preflight","validation":"manifest_and_files_verified","sourceRevision":"15a541fef11bd52953f9a10e61a21910b41b2db6","manifestSha256":"8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5","files":112,"nodeNoticesSha256":"ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9","appStarted":false,"nativeInferenceQualified":false,"release":"blocked"}'
$actual = [Text.Encoding]::UTF8.GetString((Invoke-Captured ''))
if ($actual -cne ($expected + "`n") -and $actual -cne ($expected + "`r`n")) { throw 'Unexpected app-payload receipt' }
$notices = Invoke-Captured '--node-notices'
$noticeDigest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($notices)).ToLowerInvariant()
if ($notices.Length -ne 160555 -or $noticeDigest -cne 'ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9') {
  throw 'Embedded notice output mismatch'
}
Write-Output $expected
Write-Output "Embedded Node notices: $noticeDigest"
