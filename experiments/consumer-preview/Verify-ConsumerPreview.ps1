#requires -Version 5.1
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string] $ArtifactDirectory,
  [Parameter(Mandatory=$true)][switch] $FreshStandardProfileWithoutNode
)
$ErrorActionPreference='Stop'
if (-not $FreshStandardProfileWithoutNode) {
  throw 'Use a fresh, dedicated standard-user profile on Windows 11, with no external Node installation.'
}
if ($PSVersionTable.PSEdition -cne 'Desktop' -or -not [Environment]::Is64BitProcess -or
    $env:PROCESSOR_ARCHITECTURE -cne 'AMD64' -or $env:PROCESSOR_ARCHITEW6432) {
  throw 'Use the native x64 Windows PowerShell 5.1 console.'
}
$win=Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$build=0
if ($win.InstallationType -cne 'Client' -or
    -not [int]::TryParse($win.CurrentBuildNumber,[ref]$build) -or $build -lt 22000 -or
    $env:GITHUB_ACTIONS -eq 'true' -or $env:RUNNER_ENVIRONMENT -eq 'github-hosted') {
  throw 'Requires an ordinary Windows 11 x64 client, not a hosted runner.'
}
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
try {
  $principal=[Security.Principal.WindowsPrincipal]::new($identity)
  $administrator='S-1-5-32-544'
  if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or
     @($identity.Groups | ForEach-Object {$_.Value}) -contains $administrator) {
    throw 'An elevated or filtered administrator token does not qualify.'
  }
} finally { $identity.Dispose() }
$groups=@(& (Join-Path ([Environment]::SystemDirectory) 'whoami.exe') /groups /fo csv /nh)
if ($LASTEXITCODE -ne 0 -or ($groups -match '"S-1-5-32-544"') -or -not ($groups -match '"S-1-16-8192"')) {
  throw 'A medium-integrity, nonadministrator user token could not be verified.'
}
if (Get-Command node -ErrorAction SilentlyContinue) { throw 'Node is visible on PATH.' }
foreach ($root in @($env:ProgramFiles,${env:ProgramFiles(x86)},$env:LOCALAPPDATA) | Where-Object {$_}) {
  if (Test-Path -LiteralPath (Join-Path $root 'nodejs/node.exe')) {
    throw 'Found Node in a common installation directory.'
  }
}
$harness=Join-Path $PSScriptRoot '../windows-software-preview/Verify-ChloqSoftwareShell.ps1'
$harnessItem=Get-Item -LiteralPath $harness -Force
if ($harnessItem.PSIsContainer -or ($harnessItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    (Get-FileHash -LiteralPath $harness -Algorithm SHA256).Hash.ToLowerInvariant() -cnotin @(
      'f5b5402e452f5ee035d2e123e918139df14d052675f8975a75d2a5ddeab311c6','77e95b3a4ba070074de97dbeb45a291ca190ecefede0d9ffab78e2357cd8eef9'
    )) { throw 'The verifier differs from the pinned recipe.' }
$exe=Join-Path $ArtifactDirectory 'chloq-private-shell-win-x64-unsigned.exe'
$manifest=Join-Path $ArtifactDirectory 'release-manifest.json'
$argsForCheck=@{
  Exe=$exe; Manifest=$manifest
  ExpectedExeSha256='a9b90812af641d2a8974bedc9c21626a3dcae7724f658835899496420bb18cb9'
  ExpectedManifestSha256='fa2cfd47e4963f5bf2ddfc29aec61168670cd71a20abc44456de12eb02f86a07'
  ExpectedFrontendSha256='feb0c1814bcb5e063648a19777410626f4fd1791c2d6a342c448ae365d880159'
  ExpectedFrontendBytes=84812
  ExpectedSourceRevision='218a104113d4078a95f716d14a9836e7ca0785b2'
}
$wrong=@{}
foreach ($key in $argsForCheck.Keys) {$wrong[$key]=$argsForCheck[$key]}
$wrong.ExpectedExeSha256='0'*64
$negative=$false
try { & $harness @wrong | Out-Null }
catch {
  if ($_.Exception.Message -cne 'Unexpected EXE bytes; nothing was launched') { throw }
  $negative=$true
}
if (-not $negative) { throw 'Wrong-digest negative control did not refuse.' }
for ($i=1;$i -le 2;$i++) {
  $rows=@(& $harness @argsForCheck)
  if ($rows.Count -ne 1) { throw 'Unexpected preview verification receipt.' }
  $receipt=ConvertFrom-Json -InputObject ([string]$rows[0])
  foreach ($field in @('localAcl','loopback','accessibleControlMarkup','inventoryPathless','disposableSavesRefused','configuredOutboundRefusal','explicitStop','stageRemoved','portClosed')) {
    if ($receipt.$field -isnot [bool] -or -not $receipt.$field) { throw 'Required consumer receipt check missing.' }
  }
  if ($receipt.osArchitecture -cne 'AMD64' -or $receipt.exeArchitecture -cne 'x64' -or
      $receipt.hostedServerComparison -ne $false -or $receipt.stagedFilesMatched -ne 113 -or
      $receipt.exeSha256 -cne $argsForCheck.ExpectedExeSha256 -or
      $receipt.manifestSha256 -cne $argsForCheck.ExpectedManifestSha256 -or
      $receipt.sourceRevision -cne $argsForCheck.ExpectedSourceRevision) { throw 'Wrong consumer verification scope.' }
}
[ordered]@{scope='consumer-windows11-x64-software-preview';build=$build;standardUser=$true;mediumIntegrity=$true;
  operatorAttestedFreshNodeFree=$true;nodeCommandAndCommonLocationsAbsent=$true;negativeDigestRefused=$true;
  cycles=2;sourceRevision=$argsForCheck.ExpectedSourceRevision;exeSha256=$argsForCheck.ExpectedExeSha256;
  nativeInference='not_tested';durableStorage='not_tested';publicClearance=$false}|ConvertTo-Json -Compress
