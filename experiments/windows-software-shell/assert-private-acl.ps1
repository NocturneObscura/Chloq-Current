param([Parameter(Mandatory=$true)][ValidateSet('parent','staged')][string] $Mode,
      [Parameter(Mandatory=$true)][string] $Path)
$ErrorActionPreference = 'Stop'
$parent = Join-Path ([Environment]::GetFolderPath('UserProfile')) 'AppData\Local'
$target = [IO.Path]::GetFullPath($Path)
if ($Mode -eq 'parent') {
  if ($target -ine $parent) { throw 'Unexpected profile parent' }
} else {
  if ((Split-Path -Parent $target) -ine $parent -or
      (Split-Path -Leaf $target) -cnotmatch '^CHLOQ-Private-Shell-[a-zA-Z0-9]+$') { throw 'Unexpected new stage' }
}
$item = Get-Item -LiteralPath $target -Force
if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
  throw 'Stage must be an ordinary directory'
}
$current = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$allowed = @($current,'S-1-5-18','S-1-5-32-544')
$acl = Get-Acl -LiteralPath $target
if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $allowed) {
  throw 'Unexpected owner of software-only test stage'
}
$modification = [Security.AccessControl.FileSystemRights]::Write -bor
  [Security.AccessControl.FileSystemRights]::Delete -bor
  [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles -bor
  [Security.AccessControl.FileSystemRights]::ChangePermissions -bor
  [Security.AccessControl.FileSystemRights]::TakeOwnership
foreach ($ace in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
  $sid = $ace.IdentityReference.Value
  if ($ace.AccessControlType -ne 'Allow' -or -not ($ace.FileSystemRights -band $modification)) { continue }
  if ($sid -eq 'S-1-3-0' -and ($ace.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly)) { continue }
  if ($sid -notin $allowed) { throw 'Unauthorized writable ACE on software-only test stage' }
}
