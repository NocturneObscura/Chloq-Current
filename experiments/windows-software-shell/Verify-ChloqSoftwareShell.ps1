#requires -Version 5.1
param([Parameter(Mandatory=$true)][string] $Exe)
$ErrorActionPreference = 'Stop'
$pin = '7119a876c0ac1a4eb121b9aaa7238c690a911c494f241973c560f44fca231e70'
$windows = Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$build = 0
$architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if (-not [Environment]::Is64BitOperatingSystem -or [Environment]::OSVersion.Platform -ne 'Win32NT' -or
  $architecture -notin @('AMD64','ARM64') -or $windows.InstallationType -cne 'Client' -or
  -not [int]::TryParse($windows.CurrentBuildNumber,[ref]$build) -or $build -lt 22000) {
  throw 'Requires Windows 11 x64 or Windows 11 on Arm (with x64 emulation)'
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
  [Diagnostics.Process]::Start($si)
}
function Get-Text($Response) { [Text.Encoding]::UTF8.GetString($Response.Bytes) }
function Get-Json($Response) { ConvertFrom-Json -InputObject (Get-Text $Response) }
function Invoke-Loopback([int] $Port,[string] $Route,[string] $Json) {
  if ($Port -lt 1 -or $Port -gt 65535 -or $Route -notin @('/','/app.js','/api/orchestrate','/api/execute-task','/api/metrics')) { throw 'Unexpected HTTP target' }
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
function Test-PortOpen([int] $Port) {
  $tcp=[Net.Sockets.TcpClient]::new([Net.Sockets.AddressFamily]::InterNetwork)
  try {
    $pending=$tcp.BeginConnect([Net.IPAddress]::Loopback,$Port,$null,$null)
    try {
      if (-not $pending.AsyncWaitHandle.WaitOne(1500)) { throw 'Loopback connect did not resolve' }
      try { $tcp.EndConnect($pending); return $true }
      catch {
        $cause=$_.Exception.GetBaseException()
        if ($cause -isnot [Net.Sockets.SocketException] -or $cause.SocketErrorCode -ne [Net.Sockets.SocketError]::ConnectionRefused) { throw }
        return $false
      }
    } finally { $pending.AsyncWaitHandle.Close() }
  } finally { $tcp.Close() }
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
try {
  $errRead=$child.StandardError.ReadToEndAsync()
  $watch=[Diagnostics.Stopwatch]::StartNew()
  $lines=New-Object 'System.Collections.Generic.List[string]'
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
  $remaining=$child.StandardOutput.ReadToEndAsync()
  $newStages=@(Get-Stages | Where-Object {$initial -notcontains $_})
  if ($newStages.Count -ne 1 -or [IO.Path]::GetFileName($newStages[0]) -cnotmatch '^CHLOQ-Private-Shell-[a-zA-Z0-9]+$') {
    throw 'Expected one exact stage'
  }
  Assert-PrivateDirectory $newStages[0]
  Assert-OwnedLoopbackListener $child $port
  $ui=Invoke-Loopback $port '/' ''
  if ($ui.Status -ne 200 -or (Get-Text $ui) -cnotmatch 'CHLOQ') { throw 'UI not served' }
  $asset=Invoke-Loopback $port '/app.js' ''
  $sha=[Security.Cryptography.SHA256]::Create()
  try { $assetHash=[BitConverter]::ToString($sha.ComputeHash($asset.Bytes)).Replace('-','').ToLowerInvariant() }
  finally { $sha.Dispose() }
  if ($asset.Status -ne 200 -or $asset.Type -cnotmatch '^text/javascript\b' -or $asset.Bytes.Length -ne 80818 -or
    $assetHash -cne 'b3d522fad6d209f54737f8d419c3740ff1c18a726e23c482ad89be1f87881d6b') { throw 'Frontend asset mismatch' }
  $localOnly=Invoke-Loopback $port '/api/orchestrate' '{"prompt":"Local only","executionMode":"cloud","outboundPermissions":{"cloud":false,"web":false}}'
  if ($localOnly.Status -ne 403 -or (Get-Json $localOnly).error -cne 'OUTBOUND_CLOUD_DENIED') { throw 'Local Only refusal missing' }
  $grant=Invoke-Loopback $port '/api/orchestrate' '{"prompt":"Test disabled cloud","executionMode":"cloud","outboundPermissions":{"cloud":true,"web":true}}'
  if ($grant.Status -ne 503 -or (Get-Json $grant).error -cne 'OUTBOUND_CONFIG_DENIED') { throw 'Cloud configuration refusal missing' }
  $greeting=Invoke-Loopback $port '/api/execute-task' '{"taskId":1,"description":"hello","hub":"local","selected_model":"local:greeting-rule","outboundPermissions":{"cloud":false,"web":false}}'
  if ($greeting.Status -ne 200 -or (Get-Json $greeting).llm_inference -ne $false) { throw 'Greeting did not prove non-inference' }
  $child.StandardInput.Write('S')
  $child.StandardInput.Flush()
  if (-not $child.WaitForExit(7000) -or -not $remaining.Wait(1000) -or -not $errRead.Wait(1000) -or $child.ExitCode -ne 0) {
    throw 'Explicit Stop did not produce a clean process exit'
  }
  if ($remaining.Result -cnotmatch '"event":"private_shell_stop","reason":"explicit"' -or
    $errRead.Result -cnotmatch '"phase":"http-callback","outcome":"closed"' -or
    $errRead.Result -cnotmatch '"phase":"exit-code-set","outcome":"clean"') { throw 'Clean Stop receipts missing' }
  Assert-NoNewStage
  if (Test-PortOpen $port) { throw 'Closed port remained reachable' }
  [pscustomobject][ordered]@{scope='software-shell-only'; exeSha256=$pin; build=$build; osArchitecture=$architecture; exeArchitecture='x64';
     stockWindowsPowerShell=$PSVersionTable.PSVersion.ToString(); childPathOmitted=$true; localAcl=$true; loopback=$true;
     exactFrontend=$true; localOnlyRefusal=$true; configuredOutboundRefusal=$true; noInferenceGreeting=$true;
     explicitStop=$true; stageRemoved=$true; portClosed=$true; nativeInference='not_tested'; release='blocked'} | ConvertTo-Json -Compress
} finally { if (-not $child.HasExited) { $child.Kill(); $null=$child.WaitForExit(3000) }; $child.Dispose() }
