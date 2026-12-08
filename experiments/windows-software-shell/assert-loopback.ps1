param([Parameter(Mandatory=$true)][int] $ProcessId,
      [Parameter(Mandatory=$true)][int] $Port)
$ErrorActionPreference = 'Stop'
if ($ProcessId -le 0 -or $Port -lt 1 -or $Port -gt 65535) { throw 'Invalid test listener' }
$listeners = @(Get-NetTCPConnection -OwningProcess $ProcessId -State Listen)
if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -cne '127.0.0.1' -or $listeners[0].LocalPort -ne $Port) {
  throw 'Expected a single loopback listener for the exact software-shell process'
}
