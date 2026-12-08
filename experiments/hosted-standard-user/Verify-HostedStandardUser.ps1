#requires -Version 5.1
[CmdletBinding(DefaultParameterSetName='Host')]
param(
  [Parameter(Mandatory=$true,ParameterSetName='Host')][switch] $AuthorizeEphemeralHostedFixture,
  [Parameter(Mandatory=$true,ParameterSetName='Host')][string] $Exe,
  [Parameter(Mandatory=$true,ParameterSetName='Host')][string] $Manifest,
  [Parameter(Mandatory=$true,ParameterSetName='Host')][string] $Harness,
  [Parameter(Mandatory=$true,ParameterSetName='Child')][switch] $Child,
  [Parameter(Mandatory=$true,ParameterSetName='Child')][string] $ExpectedSid
)
$ErrorActionPreference='Stop'
$pin=[ordered]@{
  Artifact='16145266651'
  Source='a4b8159e87ddae612fd25468b7b42628414bf291'
  Exe='02c29efa1217f3cab8335f3e64c159553af97609b79f84dbb2721f3836449cbb'
  Manifest='27b379db9580598665125ffe9906e066a79ade30269525bd6596af9707ab6d39'
  Frontend='f38ea66e05aebaa56601a4169c356069f28bd29d360a94bb2158da2af117cef5'
  FrontendBytes=83891
  Harness=@('47fb5ec2c1fed84d8b349672b110236106a96f39b69aa01e81e7ba5e287d27cd','f7182940e6ce73785dd09e1c6066cd7b91f891ed7c324fa94790fe0a060e8667')
}
function Assert-RegularInput([string] $Path,[string[]] $Digests) {
  $item=Get-Item -Force -LiteralPath $Path
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      $item.FullName -notmatch '^[A-Za-z]:\\') { throw 'FIXTURE_INPUT_NOT_REGULAR_LOCAL_FILE' }
  if ((Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -cnotin $Digests) {
    throw 'FIXTURE_INPUT_HASH_MISMATCH'
  }
  return $item.FullName
}
function Assert-StandardUser {
  if ($ExpectedSid -cnotmatch '^S-1-5-21-\d+-\d+-\d+-\d+$') { throw 'FIXTURE_EXPECTED_SID_INVALID' }
  $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
  try {
    $principal=[Security.Principal.WindowsPrincipal]::new($identity)
    if ($identity.User.Value -cne $ExpectedSid -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
      throw 'FIXTURE_NOT_EXACT_STANDARD_USER'
    }
  } finally { $identity.Dispose() }
  foreach ($name in [Environment]::GetEnvironmentVariables().Keys) {
    if ($name -cmatch '^(?:ACTIONS_[A-Z0-9_]*(?:TOKEN|SECRET|KEY)|GITHUB_TOKEN|GH_TOKEN|GITHUB_PAT|RUNNER_TRACKING_ID)$') {
      throw 'FIXTURE_INHERITED_RUNNER_AUTH'
    }
  }
  $whoami=Join-Path ([Environment]::SystemDirectory) 'whoami.exe'
  $groups=@(& $whoami /groups /fo csv /nh)
  if ($LASTEXITCODE -ne 0 -or ($groups -match '"S-1-5-32-544"') -or -not ($groups -match '"S-1-5-32-545"') -or
      -not ($groups -match '"S-1-16-8192"')) { throw 'FIXTURE_TOKEN_NOT_MEDIUM_STANDARD_USER' }
  $fixtureHome=[Environment]::GetFolderPath('UserProfile')
  if ($fixtureHome -ine $env:USERPROFILE -or $fixtureHome -notmatch '^[A-Za-z]:\\Users\\[^\\]+$') { throw 'FIXTURE_PROFILE_NOT_ORDINARY' }
  $profileItem=Get-Item -LiteralPath $fixtureHome -Force
  $owner=(Get-Acl -LiteralPath $fixtureHome).GetOwner([Security.Principal.SecurityIdentifier]).Value
  if (-not $profileItem.PSIsContainer -or ($profileItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $owner -cne $ExpectedSid) {
    throw 'FIXTURE_PROFILE_NOT_OWNED'
  }
}
function Invoke-VerificationChild {
  $childPhase='identity'
  try {
    Assert-StandardUser
    $childPhase='artifact'
    $programData=[Environment]::GetFolderPath('CommonApplicationData')
    if ((Split-Path -Parent $PSScriptRoot) -ine $programData -or (Split-Path -Leaf $PSScriptRoot) -cnotmatch '^CHLOQStd-[a-f0-9]{32}$') {
      throw 'FIXTURE_STAGE_LOCATION_REFUSED'
    }
    $e=Assert-RegularInput (Join-Path $PSScriptRoot 'candidate.exe') @($pin.Exe)
    $m=Assert-RegularInput (Join-Path $PSScriptRoot 'release-manifest.json') @($pin.Manifest)
    $h=Assert-RegularInput (Join-Path $PSScriptRoot 'Verify-ChloqSoftwareShell.ps1') $pin.Harness
    # The parent creates this read-only gate only after holding this exact
    # PowerShell process in a private kill-on-close Windows job.
    $childPhase='job-gate'
    $gate=Join-Path $PSScriptRoot 'owner-job-confirmed'
    $clock=[Diagnostics.Stopwatch]::StartNew()
    while (-not (Test-Path -LiteralPath $gate -PathType Leaf) -and $clock.ElapsedMilliseconds -lt 12000) {
      Start-Sleep -Milliseconds 50
    }
    if (-not (Test-Path -LiteralPath $gate -PathType Leaf) -or [IO.File]::ReadAllText($gate) -cne 'allow') {
      throw 'FIXTURE_OWNER_JOB_NOT_CONFIRMED'
    }
    $argsForCheck=@{Exe=$e;ExpectedExeSha256=$pin.Exe;ExpectedFrontendSha256=$pin.Frontend;
      ExpectedFrontendBytes=$pin.FrontendBytes;ExpectedSourceRevision=$pin.Source;
      Manifest=$m;ExpectedManifestSha256=$pin.Manifest;HostedServerComparison=$true}
    for ($i=1;$i -le 2;$i++) {
      $childPhase='app-cycle-'+$i
      $receipts=@(& $h @argsForCheck)
      if ($receipts.Count -ne 1) { throw 'FIXTURE_UNEXPECTED_HARNESS_RECEIPTS' }
      $proof=ConvertFrom-Json -InputObject ([string]$receipts[0])
      if ($proof.exeSha256 -cne $pin.Exe -or $proof.sourceRevision -cne $pin.Source -or
          $proof.manifestSha256 -cne $pin.Manifest -or $proof.scope -cne 'software-shell-only' -or
          $proof.nativeInference -cne 'not_tested' -or $proof.release -cne 'blocked' -or
          $proof.stagedFilesMatched -ne 113 -or $proof.postStopSocketProof -cne 'two_clean_numeric_tables' -or
          $proof.redirectedStdinPreambleBytes -ne 0) { throw 'FIXTURE_HARNESS_SCOPE_MISMATCH' }
      foreach ($property in @('childPathOmitted','localAcl','loopback','exactFrontend','inventoryPathless',
        'disposableSavesRefused','localOnlyRefusal','configuredOutboundRefusal','noInferenceGreeting',
        'explicitStop','stageRemoved','portClosed','optionalWmiDisabled')) {
        if ($proof.$property -isnot [bool] -or -not $proof.$property) { throw 'FIXTURE_HARNESS_REQUIRED_CHECK_MISSING' }
      }
    }
    [ordered]@{fixtureStandardUser=$true; mediumIntegrity=$true; exactProfile=$true; cycles=2;
      artifactId=$pin.Artifact; exeSha256=$pin.Exe; sourceRevision=$pin.Source; softwareOnly=$true} |
      ConvertTo-Json -Compress
    exit 0
  } catch {
    $reason='UNCLASSIFIED'
    if ($_.Exception.Message -cmatch '^(FIXTURE_(?:NOT_EXACT_STANDARD_USER|INHERITED_RUNNER_AUTH|TOKEN_NOT_MEDIUM_STANDARD_USER|PROFILE_NOT_ORDINARY|PROFILE_NOT_OWNED|INPUT_HASH_MISMATCH|STAGE_LOCATION_REFUSED|OWNER_JOB_NOT_CONFIRMED|UNEXPECTED_HARNESS_RECEIPTS|HARNESS_SCOPE_MISMATCH|HARNESS_REQUIRED_CHECK_MISSING))$') { $reason=$Matches[1] }
    [Console]::Error.WriteLine('STANDARD_USER_CHILD_REFUSED '+$childPhase+' '+$reason)
    exit 1
  }
}
if ($Child) { Invoke-VerificationChild; exit 1 }

# These workflow/OS checks are accident prevention, not remote attestation.
if (-not $AuthorizeEphemeralHostedFixture -or $env:GITHUB_ACTIONS -cne 'true' -or
    $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:RUNNER_OS -cne 'Windows' -or
    $env:RUNNER_FLAVOR -cne 'windows-2025' -or $env:ImageOS -cnotin @('win25','win25-vs2026') -or
    $PSVersionTable.PSEdition -cne 'Desktop' -or $env:PROCESSOR_ARCHITECTURE -cne 'AMD64') {
  throw 'FIXTURE_REFUSED_OUTSIDE_EXPLICIT_HOSTED_WINDOWS_2025'
}
$win=Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
if ($win.InstallationType -cne 'Server' -or $win.CurrentBuildNumber -ne '26100') { throw 'FIXTURE_OS_BUILD_REFUSED' }
$hostIdentity=[Security.Principal.WindowsIdentity]::GetCurrent()
try {
  $hostSid=$hostIdentity.User
  if (-not ([Security.Principal.WindowsPrincipal]::new($hostIdentity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'FIXTURE_HOST_ADMIN_REQUIRED'
  }
} finally { $hostIdentity.Dispose() }
try {
  $e=Assert-RegularInput $Exe @($pin.Exe)
  $m=Assert-RegularInput $Manifest @($pin.Manifest)
  $h=Assert-RegularInput $Harness $pin.Harness
} catch { throw 'FIXTURE_PINNED_INPUTS_REFUSED' }

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class ChloqFixtureHandles {
  [StructLayout(LayoutKind.Sequential)]
  public struct Basic {
    public long ProcessTime, JobTime;
    public uint Flags;
    public UIntPtr MinWorking, MaxWorking;
    public uint ActiveLimit;
    public UIntPtr Affinity;
    public uint Priority, Scheduling;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct IO {
    public ulong ReadCount, WriteCount, OtherCount, ReadBytes, WriteBytes, OtherBytes;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct Limits {
    public Basic BasicLimit;
    public IO Counters;
    public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct Accounting {
    public long TotalUser, TotalKernel, PeriodUser, PeriodKernel;
    public uint Faults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
  }
  [DllImport("kernel32.dll", SetLastError=true)]
  public static extern bool QueryInformationJobObject(IntPtr job, int kind, out Accounting info, uint size, IntPtr returned);
  [DllImport("kernel32.dll", SetLastError=true)]
  public static extern bool TerminateJobObject(IntPtr job, uint code);
  public static bool Drained(IntPtr h) {
    Accounting a;
    if(!QueryInformationJobObject(h,1,out a,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero))
      throw new Win32Exception();
    return a.ActiveProcesses==0;
  }
  [DllImport("kernel32.dll", SetLastError=true)]
  public static extern IntPtr CreateJobObject(IntPtr attributes, IntPtr name);
  [DllImport("kernel32.dll", SetLastError=true)]
  public static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits limits, uint size);
  [DllImport("kernel32.dll", SetLastError=true)]
  public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll", SetLastError=true)]
  public static extern bool CloseHandle(IntPtr handle);
  [DllImport("userenv.dll", EntryPoint="DeleteProfileW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool DeleteProfile(string sid, string path, string computer);
  public static IntPtr NewJob() {
    IntPtr h=CreateJobObject(IntPtr.Zero,IntPtr.Zero);
    if(h==IntPtr.Zero) throw new Win32Exception();
    Limits l=new Limits();l.BasicLimit.Flags=0x2000;
    if(SetInformationJobObject(h,9,ref l,(uint)Marshal.SizeOf(typeof(Limits)))) return h;
    int error=Marshal.GetLastWin32Error();CloseHandle(h);throw new Win32Exception(error);
  }
}
'@

function New-SecureFixturePassword {
  $target=[Security.SecureString]::new()
  $buffer=[byte[]]::new(32)
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    # Every randomized character is appended directly to SecureString, without
    # assembling a plaintext password. The alphabet length is exactly 64.
    $alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    $rng.GetBytes($buffer)
    foreach ($char in 'Az7!'.ToCharArray()) { $target.AppendChar($char) }
    foreach ($byte in $buffer) { $target.AppendChar($alphabet[$byte -band 63]) }
    $target.MakeReadOnly()
    return $target
  } finally {
    $rng.Dispose(); [Array]::Clear($buffer,0,$buffer.Length)
  }
}
function Set-FixtureAcl([string] $Path,[Security.Principal.SecurityIdentifier] $User) {
  $rules=[Security.AccessControl.DirectorySecurity]::new()
  $rules.SetOwner($hostSid)
  $rules.SetAccessRuleProtection($true,$false)
  $inherit=[Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
  foreach ($sid in @($hostSid,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'))) {
    $rules.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl',$inherit,'None','Allow'))
  }
  if ($null -ne $User) {
    $rules.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($User,'ReadAndExecute',$inherit,'None','Allow'))
  }
  Set-Acl -LiteralPath $Path -AclObject $rules
}

$guid=[Guid]::NewGuid().ToString('N')
$name='chloqci'+$guid.Substring(0,12)
$root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) ('CHLOQStd-'+$guid)
$usersSid=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-545')
$adminsSid=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$job=[IntPtr]::Zero; $launch=$null; $fixtureSid=$null; $password=$null
$ownedDirectory=$false; $attached=$false; $passed=$false; $cleanup=$true; $phase='provision'
$cleanupReason='none'
try {
  if (Get-LocalUser -Name $name -ErrorAction SilentlyContinue) { throw 'FIXTURE_ACCOUNT_ALREADY_EXISTS' }
  $null=New-Item -Path $root -ItemType Directory -ErrorAction Stop
  $ownedDirectory=$true
  Set-FixtureAcl $root $null
  $password=New-SecureFixturePassword
  $user=New-LocalUser -Name $name -Password $password -Description 'Disposable CHLOQ standard-user CI fixture' -ErrorAction Stop
  $fixtureSid=$user.SID
  if ($fixtureSid.Value -cnotmatch '^S-1-5-21-\d+-\d+-\d+-\d+$' -or $fixtureSid.Value -ceq $hostSid.Value) {
    throw 'FIXTURE_GENERATED_SID_INVALID'
  }
  $members=@(Get-LocalGroupMember -SID $usersSid)
  if ($members.SID.Value -notcontains $fixtureSid.Value) { Add-LocalGroupMember -SID $usersSid -Member $user }
  $admins=@(Get-LocalGroupMember -SID $adminsSid)
  if ($admins.SID.Value -contains $fixtureSid.Value) { throw 'FIXTURE_ACCOUNT_UNEXPECTEDLY_ADMIN' }
  Set-FixtureAcl $root $fixtureSid
  Copy-Item -LiteralPath $e -Destination (Join-Path $root 'candidate.exe')
  Copy-Item -LiteralPath $m -Destination (Join-Path $root 'release-manifest.json')
  Copy-Item -LiteralPath $h -Destination (Join-Path $root 'Verify-ChloqSoftwareShell.ps1')
  Copy-Item -LiteralPath $PSCommandPath -Destination (Join-Path $root 'Invoke-StandardFixture.ps1')
  $job=[ChloqFixtureHandles]::NewJob()
  $phase='start-standard-launcher'
  $si=[Diagnostics.ProcessStartInfo]::new()
  $si.FileName=Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
  $si.WorkingDirectory=$root
  $si.Arguments='-NoProfile -NonInteractive -File "'+(Join-Path $root 'Invoke-StandardFixture.ps1')+'" -Child -ExpectedSid '+$fixtureSid.Value
  $si.UseShellExecute=$false
  $si.CreateNoWindow=$true
  $si.UserName=$name
  $si.Domain=$env:COMPUTERNAME
  $si.Password=$password
  $si.LoadUserProfile=$true
  $si.RedirectStandardInput=$true
  $si.RedirectStandardOutput=$true
  $si.RedirectStandardError=$true
  # Do not touch ProcessStartInfo.EnvironmentVariables: the logon must obtain
  # the fixture's own environment instead of passing the CI environment.
  $launch=[Diagnostics.Process]::Start($si)
  $si.Password=$null
  $password.Dispose()
  $password=$null
  if (-not [ChloqFixtureHandles]::AssignProcessToJobObject($job,$launch.Handle)) { throw 'FIXTURE_OWNER_JOB_ASSIGNMENT_FAILED' }
  $attached=$true
  $launch.StandardInput.Close() # wrapper never reads stdin; the EXE has its own tested input pipe
  $gatePending=Join-Path $root 'owner-job-confirmed.pending'
  [IO.File]::WriteAllText($gatePending,'allow',[Text.Encoding]::ASCII)
  [IO.File]::Move($gatePending,(Join-Path $root 'owner-job-confirmed'))
  $phase='standard-verification'
  $outTask=$launch.StandardOutput.ReadToEndAsync()
  $errTask=$launch.StandardError.ReadToEndAsync()
  if (-not $launch.WaitForExit(70000) -or -not $outTask.Wait(2000) -or -not $errTask.Wait(2000) -or
      $launch.ExitCode -ne 0 -or $outTask.Result.Length -gt 2048 -or $errTask.Result.Length -ne 0) {
    if ($errTask.IsCompleted -and $errTask.Result -cmatch '^STANDARD_USER_CHILD_REFUSED (identity|artifact|job-gate|app-cycle-[12]) (UNCLASSIFIED|FIXTURE_[A-Z_]+)\s*$') {
      Write-Host ('{"event":"standard_child_refusal","phase":"'+$Matches[1]+'","code":"'+$Matches[2]+'"}')
    }
    throw 'FIXTURE_STANDARD_VERIFIER_FAILED'
  }
  $proof=ConvertFrom-Json -InputObject $outTask.Result
  if ($proof.fixtureStandardUser -ne $true -or $proof.mediumIntegrity -ne $true -or $proof.exactProfile -ne $true -or
      $proof.cycles -ne 2 -or $proof.artifactId -cne $pin.Artifact -or $proof.exeSha256 -cne $pin.Exe -or
      $proof.sourceRevision -cne $pin.Source -or $proof.softwareOnly -ne $true) { throw 'FIXTURE_ATTESTATION_MISMATCH' }
  $passed=$true
} catch {
  Write-Host ('{"event":"standard_fixture_failure","phase":"'+$phase+'"}')
} finally {
  if ($null -ne $password) { $password.Dispose() }
  if ($job -ne [IntPtr]::Zero) {
    try {
      if ($attached -and -not $passed -and -not [ChloqFixtureHandles]::TerminateJobObject($job,1)) { $cleanup=$false }
      $jobWait=[Diagnostics.Stopwatch]::StartNew()
      while (-not [ChloqFixtureHandles]::Drained($job) -and $jobWait.ElapsedMilliseconds -lt 5000) { Start-Sleep -Milliseconds 100 }
      if (-not [ChloqFixtureHandles]::Drained($job)) { $cleanup=$false }
    } catch { $cleanup=$false } finally {
      if (-not [ChloqFixtureHandles]::CloseHandle($job)) { $cleanup=$false }
    }
  }
  if ($null -ne $launch) {
    try {
      if (-not $attached -and -not $launch.HasExited) { $launch.Kill() }
      if (-not $launch.WaitForExit(5000)) { $cleanup=$false }
    } catch { $cleanup=$false } finally { $launch.Dispose() }
  }
  if ($null -ne $fixtureSid) {
    try {
      $exact=Get-LocalUser -SID $fixtureSid
      if ($exact.Name -cne $name) { throw 'FIXTURE_CLEANUP_SID_MISMATCH' }
      Disable-LocalUser -SID $fixtureSid -ErrorAction Stop
    } catch { $cleanup=$false }
  }
  if (-not $cleanup -and $cleanupReason -eq 'none') { $cleanupReason='job-launcher-or-exact-account-disable' }
  if ($null -ne $fixtureSid -and $cleanup) {
    try {
      $entry='HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\'+$fixtureSid.Value
      $hive='Registry::HKEY_USERS\'+$fixtureSid.Value
      $classes=$hive+'_Classes'
      $wait=[Diagnostics.Stopwatch]::StartNew()
      while (((Test-Path -LiteralPath $hive) -or (Test-Path -LiteralPath $classes)) -and $wait.ElapsedMilliseconds -lt 5000) {
        Start-Sleep -Milliseconds 100
      }
      if ((Test-Path -LiteralPath $hive) -or (Test-Path -LiteralPath $classes)) { throw 'FIXTURE_PROFILE_STILL_LOADED' }
      $userParent=Join-Path $env:SystemDrive 'Users'
      if (Test-Path -LiteralPath $entry) {
        $fixtureProfile=[Environment]::ExpandEnvironmentVariables((Get-ItemProperty -LiteralPath $entry).ProfileImagePath)
        if ((Split-Path -Parent $fixtureProfile) -ine $userParent -or (Split-Path -Leaf $fixtureProfile) -notmatch ('^'+$name+'(?:\.[A-Za-z0-9_-]+)?$')) {
          throw 'FIXTURE_CLEANUP_PROFILE_MISMATCH'
        }
        if (-not [ChloqFixtureHandles]::DeleteProfile($fixtureSid.Value,$null,$null) -or (Test-Path -LiteralPath $entry) -or
            (Test-Path -LiteralPath $fixtureProfile)) {
          throw 'FIXTURE_PROFILE_DELETE_FAILED'
        }
      } elseif (Test-Path -LiteralPath (Join-Path $userParent $name)) {
        throw 'FIXTURE_PROFILE_WITHOUT_SID_RECORD'
      }
      Remove-LocalUser -SID $fixtureSid -ErrorAction Stop
      if (Get-LocalUser -SID $fixtureSid -ErrorAction SilentlyContinue) { throw 'FIXTURE_ACCOUNT_DELETE_UNVERIFIED' }
    } catch {
      $cleanup=$false; $cleanupReason='profile-or-account-unverified'
      if ($_.Exception.Message -cmatch '^(FIXTURE_(?:PROFILE_STILL_LOADED|CLEANUP_PROFILE_MISMATCH|PROFILE_DELETE_FAILED|PROFILE_WITHOUT_SID_RECORD|ACCOUNT_DELETE_UNVERIFIED))$') { $cleanupReason=$Matches[1] }
    }
  }
  if ($ownedDirectory -and $cleanup) {
    try {
      $rootItem=Get-Item -LiteralPath $root -Force
      if (-not $rootItem.PSIsContainer -or ($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'FIXTURE_CLEANUP_STAGE_NOT_ORDINARY'
      }
      foreach ($file in @('candidate.exe','release-manifest.json','Verify-ChloqSoftwareShell.ps1','Invoke-StandardFixture.ps1','owner-job-confirmed','owner-job-confirmed.pending')) {
        $p=Join-Path $root $file
        if (Test-Path -LiteralPath $p -PathType Leaf) { Remove-Item -LiteralPath $p -Force -ErrorAction Stop }
      }
      [IO.Directory]::Delete($root,$false)
      if (Test-Path -LiteralPath $root) { throw 'FIXTURE_STAGE_DELETE_UNVERIFIED' }
    } catch { $cleanup=$false }
  }
}
if (-not $passed -or -not $cleanup) {
  Write-Host (ConvertTo-Json -Compress -InputObject @{event='standard_fixture_incomplete';verification=$passed;cleanup=$cleanup;cleanupReason=$cleanupReason})
  throw 'EPHEMERAL_STANDARD_USER_FIXTURE_NOT_VERIFIED'
}
[ordered]@{scope='hosted-windows-server-standard-user-software-only';artifactId=$pin.Artifact;exeSha256=$pin.Exe;
  sourceRevision=$pin.Source;standardUser=$true;mediumIntegrity=$true;cycles=2;fixtureAccountProfileAndStageRemoved=$true;
  nativeInference='not_tested';cleanConsumerWindows='not_tested';release='blocked'} | ConvertTo-Json -Compress
