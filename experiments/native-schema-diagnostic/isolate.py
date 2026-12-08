"""Run only this experiment in a fresh Linux network namespace."""
import fcntl, os, socket, struct, sys

def ns():
    return os.readlink('/proc/self/ns/net')

if len(sys.argv) != 5 or ns() == sys.argv[1]:
    sys.exit('Need a fresh network namespace')
if [line.split(':')[0].strip() for line in open('/proc/net/dev').readlines()[2:]] != ['lo']:
    sys.exit('Not a loopback-only namespace')
with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as control:
    request = struct.pack('16sh14s', b'lo', 0, b'')
    flags = struct.unpack('16sh14s', fcntl.ioctl(control, 0x8913, request))[1]
    fcntl.ioctl(control, 0x8914, struct.pack('16sh14s', b'lo', flags|1, b''))
with socket.socket() as probe:
    probe.settimeout(0.25)
    try:
        probe.connect(('192.0.2.1', 9))
    except OSError as exc:
        if exc.errno not in (101, 113): raise
    else:
        sys.exit('Non-loopback connection unexpectedly reachable')
cpus = sorted(os.sched_getaffinity(0))[:2]
if len(cpus) < 2: sys.exit('Need two allowed vCPUs')
os.sched_setaffinity(0, cpus)
print(f'ISOLATION_OK: separate namespace, lo only, non-loopback unreachable, affinity={cpus}', flush=True)
root = os.path.dirname(os.path.realpath(__file__))
os.execv('/usr/bin/setpriv', ['setpriv', '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all',
    '--no-new-privs', sys.argv[2], os.path.join(root, 'native.mjs'), *sys.argv[3:]])
