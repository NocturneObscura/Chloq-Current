#requires -Version 5.1
param([Parameter(Mandatory=$true)][string] $Exe,[Parameter(Mandatory=$true)][string] $ExpectedExeSha256,
 [Parameter(Mandatory=$true)][string] $ExpectedFrontendSha256,[Parameter(Mandatory=$true)][int] $ExpectedFrontendBytes,
 [Parameter(Mandatory=$true)][string] $ExpectedSourceRevision, [Parameter(Mandatory=$true)][string] $Manifest,
 [Parameter(Mandatory=$true)][string] $ExpectedManifestSha256, [switch] $HostedServerComparison)
$ErrorActionPreference = 'Stop'
$pin = $ExpectedExeSha256
if ($pin -cnotmatch '^[a-f0-9]{64}$' -or $ExpectedFrontendSha256 -cnotmatch '^[a-f0-9]{64}$' -or $ExpectedSourceRevision -cnotmatch '^[a-f0-9]{40}$' -or $ExpectedFrontendBytes -le 0) { throw 'Unexpected artifact control inputs' }
if ($ExpectedManifestSha256 -cnotmatch '^[a-f0-9]{64}$' -or
  (Get-FileHash -LiteralPath $Manifest -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ExpectedManifestSha256) { throw 'Wrong source manifest' }
$releaseManifest = Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json
if ($releaseManifest.sourceRevision -cne $ExpectedSourceRevision -or $releaseManifest.files.Count -lt 1) { throw 'Wrong manifest source revision' }
$windows = Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$build = 0
$architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if (-not [Environment]::Is64BitOperatingSystem -or [Environment]::OSVersion.Platform -ne 'Win32NT' -or
  $architecture -notin @('AMD64','ARM64') -or (($HostedServerComparison -and $windows.InstallationType -notin @('Server','Server Core')) -or (-not $HostedServerComparison -and $windows.InstallationType -cne 'Client')) -or
  -not [int]::TryParse($windows.CurrentBuildNumber,[ref]$build) -or $build -lt 22000) {
  throw 'Requires Windows 11 x64 or Arm, or an explicitly selected hosted Server comparison'
}
$exeItem = Get-Item -LiteralPath $Exe -Force
if ($exeItem.PSIsContainer -or ($exeItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
  $exeItem.FullName -cnotmatch '^[A-Za-z]:\\' -or $exeItem.Extension -ine '.exe') {
  throw 'Use the local regular software-shell EXE, not a link or network path'
}
$exePath = $exeItem.FullName
function Assert-Digest {
  if ((Get-FileHash -LiteralPath $exePath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $pin) {
    throw 'Unexpected EXE bytes; nothing was launched'
  }
}
$profilePath = [Environment]::GetFolderPath('UserProfile')
if ($profilePath -ine $env:USERPROFILE -or $profilePath -notmatch '^[A-Za-z]:\\Users\\[^\\]+$') {
  throw 'Requires a standard local Windows user profile'
}
$parent = Join-Path $profilePath 'AppData\Local'
$currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$trustedSids = @($currentSid,'S-1-5-18','S-1-5-32-544')
$mask = [Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor
  [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor
  [Security.AccessControl.FileSystemRights]::TakeOwnership
function Assert-PrivateDirectory([string] $Directory) {
  $item=Get-Item -LiteralPath $Directory -Force
  if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Reparse-point or non-directory stage' }
  $acl=Get-Acl -LiteralPath $Directory
  if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trustedSids) { throw 'Unexpected stage owner' }
  foreach ($ace in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
    if ($ace.AccessControlType -ne 'Allow' -or -not ($ace.FileSystemRights -band $mask)) { continue }
    $sid=$ace.IdentityReference.Value
    if ($sid -eq 'S-1-3-0' -and ($ace.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly)) { continue }
    if ($sid -notin $trustedSids) { throw 'Directory writable by an unexpected principal' }
  }
}
function Get-Stages {
  Get-ChildItem -LiteralPath $parent -Directory -Force -Filter 'CHLOQ-Private-Shell-*' | ForEach-Object FullName | Sort-Object
}
function Assert-NoNewStage {
  if ((@(Get-Stages) -join "`n") -cne ($initial -join "`n")) { throw 'Stage snapshot did not return to its initial state' }
}
function Start-Shell([string] $Arguments) {
  Assert-Digest
  $si=New-Object Diagnostics.ProcessStartInfo
  $si.FileName=$exePath
  $si.Arguments=$Arguments
  $si.WorkingDirectory=[IO.Path]::GetDirectoryName($exePath)
  $si.UseShellExecute=$false
  $si.CreateNoWindow=$true
  $si.RedirectStandardInput=$true
  $si.RedirectStandardOutput=$true
  $si.RedirectStandardError=$true
  $si.EnvironmentVariables.Clear()
  foreach ($name in @('SystemRoot','WINDIR','TEMP','TMP','USERPROFILE')) {
    $value=[Environment]::GetEnvironmentVariable($name)
    if (-not [string]::IsNullOrEmpty($value)) { $si.EnvironmentVariables[$name]=$value }
  }
  $si.EnvironmentVariables['CHLOQ_HOST']='0.0.0.0'
  $si.EnvironmentVariables['CHLOQ_PORT']='11111'
  if ($si.EnvironmentVariables.ContainsKey('PATH')) { throw 'Unexpected PATH' }

  # .NET Framework Process.Start uses Console.InputEncoding for redirected
  # stdin, then enables AutoFlush. A nonempty preamble would be sent at startup.
  $originalEncoding=[Console]::InputEncoding
  $restoreRequired=($originalEncoding.GetPreamble().Length -gt 0)
  $process=[Diagnostics.Process]::new()
  $process.StartInfo=$si
  try {
    try {
      if ($restoreRequired) { [Console]::InputEncoding=[Text.UTF8Encoding]::new($false) }
      if ([Console]::InputEncoding.GetPreamble().Length -ne 0) { throw 'Input encoding still has a preamble' }
      if (-not $process.Start()) { throw 'Process did not start' }
    } finally {
      if ($restoreRequired) {
        [Console]::InputEncoding=$originalEncoding
        $restored=[Console]::InputEncoding
        if ($restored.CodePage -ne $originalEncoding.CodePage -or
            [Convert]::ToBase64String($restored.GetPreamble()) -cne [Convert]::ToBase64String($originalEncoding.GetPreamble())) {
          throw 'Console input encoding was not restored'
        }
      }
    }
    if ($process.StandardInput.Encoding.GetPreamble().Length -ne 0) { throw 'Unexpected inherited stdin preamble' }
    return $process
  } catch {
    try {
      if (-not $process.HasExited) { $process.Kill(); $null=$process.WaitForExit(3000) }
    } catch {}
    $process.Dispose()
    throw 'Failed to establish a BOM-free private stdin transport'
  }
}
function Get-Text($Response) { [Text.Encoding]::UTF8.GetString($Response.Bytes) }
function Get-Json($Response) { ConvertFrom-Json -InputObject (Get-Text $Response) }
function Invoke-Loopback([int] $Port,[string] $Route,[string] $Json) {
  if ($Port -lt 1 -or $Port -gt 65535 -or $Route -notin @('/','/app.js','/api/orchestrate','/api/execute-task','/api/metrics','/api/models','/api/keys/add','/api/project-memory/save')) { throw 'Unexpected HTTP target' }
  $request=[Net.HttpWebRequest]::Create([Uri]("http://127.0.0.1:{0}{1}" -f $Port,$Route))
  $request.Proxy=$null
  $request.AllowAutoRedirect=$false
  $request.KeepAlive=$false
  $request.Timeout=4000
  $request.ReadWriteTimeout=4000
  if (-not [string]::IsNullOrEmpty($Json)) {
    $request.Method='POST'
    $request.ContentType='application/json'
    $encoded=[Text.Encoding]::UTF8.GetBytes($Json)
    $request.ContentLength=$encoded.Length
    $send=$request.GetRequestStream()
    try { $send.Write($encoded,0,$encoded.Length) } finally { $send.Dispose() }
  }
  try { $response=$request.GetResponse() } catch {
    $cause=$_.Exception.GetBaseException()
    if ($cause -isnot [Net.WebException] -or $null -eq $cause.Response) { throw }
    $response=$cause.Response
  }
  try {
    $result=New-Object IO.MemoryStream
    $stream=$response.GetResponseStream()
    $buffer=New-Object byte[] 8192
    try {
      while (($n=$stream.Read($buffer,0,$buffer.Length)) -gt 0) {
        if ($result.Length+$n -gt 1048576) { throw 'Unexpected HTTP response size' }
        $result.Write($buffer,0,$n)
      }
      [pscustomobject]@{Status=[int]$response.StatusCode; Type=$response.ContentType; Bytes=$result.ToArray()}
    } finally { $stream.Dispose(); $result.Dispose() }
  } finally { $response.Dispose() }
}
function Convert-NetstatListeners([string] $Lines) {
  # "-ano" enumerates IPv4 and IPv6. "-n" prevents name resolution.
  # Recognize the stock English LISTENING label. Unknown labels fail closed.
  foreach ($line in ($Lines -split '\r?\n')) {
    if ($line -notmatch '^\s*TCP\s+(\S+)\s+\S+\s+LISTENING\s+(\d+)\s*$') { continue }
    $endpoint=$Matches[1]
    $ownerId=0
    if (-not [int]::TryParse($Matches[2],[ref]$ownerId)) { continue }
    if ($endpoint -notmatch '^(.*):(\d{1,5})$') { continue }
    $listenAddress=$Matches[1]
    $listenPort=[int]$Matches[2]
    if ($listenPort -lt 1 -or $listenPort -gt 65535) { continue }
    [pscustomobject]@{ LocalAddress=$listenAddress; LocalPort=$listenPort; OwningProcess=$ownerId }
  }
}

function Read-NetstatListeners {
  $tool=Join-Path ([Environment]::SystemDirectory) 'netstat.exe'
  $config=[Diagnostics.ProcessStartInfo]::new()
  $config.FileName=$tool
  $config.Arguments='-ano'
  $config.UseShellExecute=$false
  $config.CreateNoWindow=$true
  $config.RedirectStandardOutput=$true
  $config.RedirectStandardError=$true
  $process=[Diagnostics.Process]::Start($config)
  try {
    $lines=$process.StandardOutput.ReadToEndAsync()
    $errors=$process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit(1500) -or -not $lines.Wait(200) -or -not $errors.Wait(200) -or
        $process.ExitCode -ne 0 -or $errors.Result.Length -ne 0 -or $lines.Result.Length -gt 1048576) {
      throw 'TCP table unavailable'
    }
    if ($lines.Result -notmatch '(?m)^\s*Proto\s+Local Address\s+Foreign Address\s+State\s+PID\s*$') {
      throw 'Unexpected TCP table format'
    }
    Convert-NetstatListeners $lines.Result
  } finally {
    if (-not $process.HasExited) { $process.Kill(); $null=$process.WaitForExit(500) }
    $process.Dispose()
  }
}

function Assert-OwnedLoopbackListener([Diagnostics.Process] $Child,[int] $Port) {
  if ($Port -lt 1 -or $Port -gt 65535) { throw 'Invalid reported TCP port' }
  $clock=[Diagnostics.Stopwatch]::StartNew()
  $foreignSeen=$false
  $tableSeen=$false
  while ($clock.ElapsedMilliseconds -lt 5000) {
    if ($Child.HasExited) { break }
    try {
      $all=@(Read-NetstatListeners)
      $tableSeen=$true
      $exactOwner=@($all | Where-Object {$_.OwningProcess -eq $Child.Id})
      $portRows=@($all | Where-Object {$_.LocalPort -eq $Port})
      $other=@($portRows | Where-Object {$_.OwningProcess -ne $Child.Id})
      if ($other.Count -gt 0) { $foreignSeen=$true }
      if ($exactOwner.Count -eq 1 -and $exactOwner[0].LocalAddress -ceq '127.0.0.1' -and
          $exactOwner[0].LocalPort -eq $Port -and $portRows.Count -eq 1 -and -not $foreignSeen -and
          -not $Child.HasExited) { return }
    } catch { }
    Start-Sleep -Milliseconds 100
  }
  throw ("No proof of sole exact loopback listener; childExited={0}; portSeenUnderDifferentPid={1}; tableRead={2}" -f
     $Child.HasExited,$foreignSeen,$tableSeen)
}


function Assert-ClosedLoopbackSocket([Diagnostics.Process] $Child,[int] $Port,[int] $TimeoutMs=3500) {
  if ($Port -lt 1 -or $Port -gt 65535 -or -not $Child.HasExited -or $Child.ExitCode -ne 0) {
    throw 'Post-Stop socket proof requires a valid port and known clean child exit'
  }
  $clock=[Diagnostics.Stopwatch]::StartNew()
  $consecutiveClear=0
  $tableFailures=0
  while ($clock.ElapsedMilliseconds -lt $TimeoutMs) {
    $tableOk=$false
    try { $rows=@(Read-NetstatListeners); $tableOk=$true } catch { $tableFailures++ }
    if ($tableOk) {
      $owned=@($rows | Where-Object {$_.OwningProcess -eq $Child.Id})
      $foreign=@($rows | Where-Object {$_.LocalPort -eq $Port -and $_.OwningProcess -ne $Child.Id})
      if ($owned.Count -gt 0 -or $foreign.Count -gt 0) {
        throw ("Post-Stop socket proof failed; ownedListenerPresent={0}; foreignListenerOnPort={1}" -f
          ($owned.Count -gt 0),($foreign.Count -gt 0))
      }
      $consecutiveClear++
      if ($consecutiveClear -eq 2) { return }
    } else {
      $consecutiveClear=0
    }
    Start-Sleep -Milliseconds 100
  }
  throw ("Post-Stop socket table proof incomplete; consecutiveClear={0}; tableFailures={1}" -f
    $consecutiveClear,$tableFailures)
}

function Get-RedactedExitReceipts([string] $Stdout,[string] $Stderr) {
  $stops=@(); $phases=@(); $failures=@()
  $preflight=$false; $portReceipt=$false; $otherOut=0; $otherErr=0
  foreach ($line in ($Stdout -split '\r?\n')) {
    if (-not $line) {continue}
    if ($line -cmatch '^CHLOQ 3\.0 Web Application running at http://localhost:\d{1,5}$') {$portReceipt=$true;continue}
    if ($line -cmatch '^\{"event":"private_shell_preflight","mode":"software_only".*"host":"127\.0\.0\.1","inference":false\}$') {$preflight=$true;continue}
    if ($line -cmatch '^\{"event":"private_shell_stop","reason":"(explicit|eof|invalid-control|transport-error)"\}$') {$stops+=@($Matches[1]);continue}
    $otherOut++
  }
  foreach ($line in ($Stderr -split '\r?\n')) {
    if (-not $line) {continue}
    if ($line -cmatch '^\[CHLOQ\] (SERVER_FAILED|SHUTDOWN_CLEANUP_INCOMPLETE|MEMORY_SHUTDOWN_CLEANUP_INCOMPLETE)$') {$failures+=@($Matches[1]);continue}
    if ($line -cmatch '^(SHELL_START_FAILED|SHELL_STAGE_PARENT_UNSAFE|SHELL_PAYLOAD_MISMATCH|SHELL_NOT_READY|SHELL_STAGED_FILE_MISMATCH)$') {$failures+=@($Matches[1]);continue}
    if ($line -cmatch '^\[CHLOQ\] Port \d{1,5} is already in use\. Kill the existing process or use a different port\.$') {$failures+=@('PORT_IN_USE');continue}
    if ($line -cmatch '"event":"private_shell_shutdown_phase","phase":"(app-handler-entered|http-callback|exit-code-set)"(?:,"outcome":"(closed|clean|failed)")?') {
      $phases+=@($Matches[1]);continue
    }
    $otherErr++
  }
  $reason=if ($stops.Count -gt 1) {'ambiguous'}
    elseif ($stops.Count -eq 1) {$stops[0]}
    elseif ($failures -contains 'SERVER_FAILED' -or $failures -contains 'PORT_IN_USE') {'server-failure'}
    elseif ($failures.Count -gt 0) {'shell-failure'} else {'unexpected-or-unobserved'}
  [ordered]@{preflight=$preflight;portReceipt=$portReceipt;childReason=$reason;stopCount=$stops.Count;
    phases=@($phases);errors=@($failures);unclassifiedStdout=$otherOut;unclassifiedStderr=$otherErr}
}
function Read-BoundedCapture($Task,[string] $AlreadyObserved) {
  $done=$false; $fault=$false; $truncated=$false
  $text=$AlreadyObserved
  if ($null -ne $Task) {
    try {
      $done=$Task.Wait(350)
      if ($done) {
        $remaining=$Task.Result
        $truncated=($text.Length+$remaining.Length -gt 8192)
        if ($remaining.Length -gt 0 -and $text.Length -lt 8192) {
          $text += $remaining.Substring(0,[Math]::Min($remaining.Length,8192-$text.Length))
        }
      }
    } catch {$fault=$true}
  }
  if ($text.Length -gt 8192) {$truncated=$true;$text=$text.Substring(0,8192)}
  @{Text=$text;Completed=$done;Fault=$fault;Truncated=$truncated}
}

Assert-Digest
foreach ($check in @($profilePath,(Join-Path $profilePath 'AppData'),$parent)) { Assert-PrivateDirectory $check }
$initial=@(Get-Stages)

$refused=Start-Shell ''
try {
  $offOut=$refused.StandardOutput.ReadToEndAsync()
  $offErr=$refused.StandardError.ReadToEndAsync()
  $refused.StandardInput.Close()
  if (-not $refused.WaitForExit(5000) -or -not $offOut.Wait(1000) -or -not $offErr.Wait(1000) -or
    $refused.ExitCode -ne 1 -or $offOut.Result -cne '' -or $offErr.Result -cnotmatch '^SHELL_EXPLICIT_CONSENT_REQUIRED\r?\n$') {
    throw 'Unexpected behavior without explicit consent'
  }
  Assert-NoNewStage
} finally { if (-not $refused.HasExited) { $refused.Kill() }; $refused.Dispose() }

$child=Start-Shell '--run-private-shell'
$trace=[Diagnostics.Stopwatch]::StartNew()
$phase='capture-initialization'; $stopAttempted=$false; $stageSeen=$false; $stdinCodePage=-1; $stdinPreambleSize=-1; $port=0
$errRead=$null; $remaining=$null; $next=$null
$lines=New-Object 'System.Collections.Generic.List[string]'
try {
  $stdinCodePage=$child.StandardInput.Encoding.CodePage
  $stdinPreambleSize=$child.StandardInput.Encoding.GetPreamble().Length
  $phase='startup'
  $errRead=$child.StandardError.ReadToEndAsync()
  $watch=[Diagnostics.Stopwatch]::StartNew()
  $next=$child.StandardOutput.ReadLineAsync(); $port=0
  while ($watch.ElapsedMilliseconds -lt 12000) {
    if (-not $next.Wait(100)) { if ($child.HasExited) { break }; continue }
    $line=$next.Result
    if ($null -eq $line) { break }
    if ($line.Length -gt 2048 -or $lines.Count -gt 32) { throw 'Unexpected startup output size' }
    $lines.Add($line)
    if ($line -cmatch '^CHLOQ 3\.0 Web Application running at http://localhost:(\d{1,5})$') { $port=[int]$Matches[1]; break }
    $next=$child.StandardOutput.ReadLineAsync()
  }
  if ($port -lt 1 -or $port -gt 65535 -or $port -eq 11111 -or $child.HasExited -or
    ($lines -join "`n") -cnotmatch '"mode":"software_only".*"host":"127\.0\.0\.1","inference":false') { throw 'Software-only loopback startup not verified' }
  if (($lines -join [Environment]::NewLine) -cnotmatch ('"baseRevision":"' + $ExpectedSourceRevision + '"')) {
    throw 'EXE did not report exact approved source revision'
  }
  $remaining=$child.StandardOutput.ReadToEndAsync()
  $phase='stage-acl'
  $newStages=@(Get-Stages | Where-Object {$initial -notcontains $_})
  if ($newStages.Count -ne 1 -or [IO.Path]::GetFileName($newStages[0]) -cnotmatch '^CHLOQ-Private-Shell-[a-zA-Z0-9]+$') {
    throw 'Expected one exact stage'
  }
  Assert-PrivateDirectory $newStages[0]
  $application=Join-Path $newStages[0] 'application'
  Assert-PrivateDirectory $application
  $staged=0
  foreach ($item in $releaseManifest.files) {
    if ($item.path -cnotmatch '^[a-zA-Z0-9._-]+(?:/[a-zA-Z0-9._-]+)*$' -or ($item.path.Split('/') | Where-Object {$_ -in @('.','..')})) { throw 'Invalid manifest entry' }
    $file=Get-Item -LiteralPath (Join-Path $application $item.path) -Force
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -ne $item.bytes -or
      (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -cne $item.sha256) { throw 'Staged source differs from manifest' }
    $staged++
  }
  if (@(Get-ChildItem -LiteralPath $application -Recurse -File -Force).Count -ne $staged) { throw 'Unexpected staged payload size' }
  $stageSeen=$true
  $phase='listener'
  Assert-OwnedLoopbackListener $child $port
  $phase='loopback-http'
  $ui=Invoke-Loopback $port '/' ''
  if ($ui.Status -ne 200 -or (Get-Text $ui) -cnotmatch 'CHLOQ') { throw 'UI not served' }
  $markup=Get-Text $ui
  if ($markup -cmatch '<svg\b' -or $markup -cnotmatch '<button\b[^>]*id="image-upload-trigger"[^>]*aria-label="Attach image"' -or
      $markup -cnotmatch '<button\b[^>]*id="send-button"[^>]*aria-label="Send message"') {
    throw 'Expected attributed-free native controls missing'
  }
  $asset=Invoke-Loopback $port '/app.js' ''
  $sha=[Security.Cryptography.SHA256]::Create()
  try { $assetHash=[BitConverter]::ToString($sha.ComputeHash($asset.Bytes)).Replace('-','').ToLowerInvariant() }
  finally { $sha.Dispose() }
  if ($asset.Status -ne 200 -or $asset.Type -cnotmatch '^text/javascript\b' -or $asset.Bytes.Length -ne $ExpectedFrontendBytes -or
    $assetHash -cne $ExpectedFrontendSha256) { throw 'Frontend asset mismatch' }
  $localOnly=Invoke-Loopback $port '/api/orchestrate' '{"prompt":"Local only","executionMode":"cloud","outboundPermissions":{"cloud":false,"web":false}}'
  if ($localOnly.Status -ne 403 -or (Get-Json $localOnly).error -cne 'OUTBOUND_CLOUD_DENIED') { throw 'Local Only refusal missing' }
  $grant=Invoke-Loopback $port '/api/orchestrate' '{"prompt":"Test disabled cloud","executionMode":"cloud","outboundPermissions":{"cloud":true,"web":true}}'
  if ($grant.Status -ne 503 -or (Get-Json $grant).error -cne 'OUTBOUND_CONFIG_DENIED') { throw 'Cloud configuration refusal missing' }
  $metrics=Invoke-Loopback $port '/api/metrics' ''
  if ($metrics.Status -ne 200) { throw 'Metrics did not respond' }
  $hardware=Get-Json $metrics
  foreach ($field in @('cpu_temp_celsius','windows_thermal_zone_celsius','battery_percent','is_plugged_in')) {
    if ($hardware.PSObject.Properties.Name -notcontains $field -or $null -ne $hardware.$field) { throw 'Software shell unexpectedly reported optional Windows hardware' }
  }
  $inventory=Invoke-Loopback $port '/api/models' ''
  if ($inventory.Status -ne 200) { throw 'Model inventory did not respond' }
  $modelSummary=Get-Json $inventory
  if ($modelSummary.PSObject.Properties.Name -contains 'modelDir' -or
    $modelSummary.runtime.PSObject.Properties.Name -contains 'executable' -or
    $modelSummary.runtime.present -ne $false -or
    $modelSummary.capabilities.scope -cne 'advisory_snapshot' -or
    $modelSummary.tiers.'3B'.state -cne 'missing' -or
    (Get-Text $inventory) -cmatch 'CHLOQ-Private-Shell-') { throw 'Unexpected inventory contents' }
  foreach ($property in $modelSummary.tiers.PSObject.Properties) {
    if ($property.Value.PSObject.Properties.Name | Where-Object {$_ -in @('path','companionPaths','files')}) { throw 'Unexpected tier path details' }
  }
  $keySave=Invoke-Loopback $port '/api/keys/add' '{"provider":"gemini","key":"INERT_TEST_VALUE"}'
  $projectSave=Invoke-Loopback $port '/api/project-memory/save' '{"projectId":"fixture","privateMode":false,"enabled":true,"expectedRevision":null,"note":{"text":"Synthetic public note","approved":true,"source":{"label":"Fixture","reference":"fixture:note","excerpt":"Synthetic public note"}}}'
  foreach ($save in @($keySave,$projectSave)) {
    if ($save.Status -ne 503 -or (Get-Json $save).error -cne 'PREVIEW_STORAGE_DISABLED') { throw 'Disposable preview falsely accepted a save' }
  }
  if ((Test-Path -LiteralPath (Join-Path $newStages[0] 'data/keys')) -or
      (Test-Path -LiteralPath (Join-Path $newStages[0] 'data/projects'))) { throw 'Disposable preview created a data store' }
  $greeting=Invoke-Loopback $port '/api/execute-task' '{"taskId":1,"description":"hello","hub":"local","selected_model":"local:greeting-rule","outboundPermissions":{"cloud":false,"web":false}}'
  if ($greeting.Status -ne 200 -or (Get-Json $greeting).llm_inference -ne $false) { throw 'Greeting did not prove non-inference' }
  $phase='explicit-stop'
  $stopAttempted=$true
  $child.StandardInput.BaseStream.WriteByte(83)
  $child.StandardInput.BaseStream.Flush()
  if (-not $child.WaitForExit(7000) -or -not $remaining.Wait(1000) -or -not $errRead.Wait(1000) -or $child.ExitCode -ne 0) {
    throw 'Explicit Stop did not produce a clean process exit'
  }
  if ($remaining.Result -cnotmatch '"event":"private_shell_stop","reason":"explicit"' -or
    $errRead.Result -cmatch 'SHUTDOWN_CLEANUP_INCOMPLETE|MEMORY_SHUTDOWN_CLEANUP_INCOMPLETE') { throw 'Clean Stop receipts missing' }
  $phase='post-stop'
  Assert-NoNewStage
  Assert-ClosedLoopbackSocket $child $port
  [pscustomobject][ordered]@{scope='software-shell-only';hostedServerComparison=[bool]$HostedServerComparison; exeSha256=$pin; sourceRevision=$ExpectedSourceRevision; optionalWmiDisabled=$true; build=$build; osArchitecture=$architecture; exeArchitecture='x64';
     stockWindowsPowerShell=$PSVersionTable.PSVersion.ToString(); childPathOmitted=$true; redirectedStdinPreambleBytes=$stdinPreambleSize; localAcl=$true; loopback=$true;
     exactFrontend=$true; accessibleControlMarkup=$true; inventoryPathless=$true; disposableSavesRefused=$true; stagedFilesMatched=$staged; manifestSha256=$ExpectedManifestSha256; localOnlyRefusal=$true; configuredOutboundRefusal=$true; noInferenceGreeting=$true;
     explicitStop=$true; stageRemoved=$true; portClosed=$true; postStopSocketProof='two_clean_numeric_tables'; activeConnectProbe='not_run'; nativeInference='not_tested'; release='blocked'} | ConvertTo-Json -Compress
} catch {
  # Before any fallback kill or stdin close, preserve this exact child's observation.
  if ($null -eq $remaining -and $null -ne $next) {
    try {
      if ($next.Wait(120)) {
        if ($null -ne $next.Result -and $next.Result.Length -le 2048) {$lines.Add($next.Result)}
        $remaining=$child.StandardOutput.ReadToEndAsync()
      }
    } catch {}
  }
  $head=($lines -join [Environment]::NewLine)
  if ($head.Length -gt 0) {$head += [Environment]::NewLine}
  $out=Read-BoundedCapture $remaining $head
  $err=Read-BoundedCapture $errRead ''
  $hasExited=$child.HasExited
  try { $stageStatus=if((@(Get-Stages) -join [Environment]::NewLine) -ceq ($initial -join [Environment]::NewLine)){'initial'}else{'changed'} }
  catch {$stageStatus='unavailable'}
  $safe=[ordered]@{event='consumer_child_before_fallback';checkpoint=$phase;elapsedMs=$trace.ElapsedMilliseconds;
    childExited=$hasExited;exitCode=$(if($hasExited){$child.ExitCode}else{$null});stopSendAttempted=$stopAttempted;
    hadParsedPort=($port -gt 0);stdinCodePage=$stdinCodePage;stdinPreambleBytes=$stdinPreambleSize;
    stageWasObserved=$stageSeen;stageSnapshot=$stageStatus;stdoutComplete=$out.Completed;stderrComplete=$err.Completed;
    captureFault=($out.Fault -or $err.Fault);captureTruncated=($out.Truncated -or $err.Truncated);
    receipts=(Get-RedactedExitReceipts $out.Text $err.Text)}
  Write-Host (ConvertTo-Json -InputObject $safe -Compress -Depth 4)
  throw
} finally { if (-not $child.HasExited) { $child.Kill(); $null=$child.WaitForExit(3000) }; $child.Dispose() }
