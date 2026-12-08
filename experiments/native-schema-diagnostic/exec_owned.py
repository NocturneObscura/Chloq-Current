"""Make the verified native worker die if its Node supervisor dies."""
import ctypes, os, resource, signal, sys

if len(sys.argv) < 3 or os.getppid() != int(sys.argv[1]):
    sys.exit('Owned supervisor missing')
libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(1, signal.SIGKILL, 0, 0, 0) != 0 or os.getppid() != int(sys.argv[1]):
    sys.exit('Cannot pin parent-death signal')
for limit, bounds in [(resource.RLIMIT_AS,(4718592000,4718592000)),
                     (resource.RLIMIT_CPU,(160,165)),
                     (resource.RLIMIT_CORE,(0,0)),
                     (resource.RLIMIT_NOFILE,(128,128))]:
    resource.setrlimit(limit,bounds)
os.execv(sys.argv[2], sys.argv[2:])
