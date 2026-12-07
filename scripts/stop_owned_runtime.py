#!/usr/bin/python3
"""Bounded Linux pidfd cleanup of one ORIGINAL owned process, not its family."""
import json
import math
import os
import re
import select
import signal
import sys
import time

sys.dont_write_bytecode = True
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", re.IGNORECASE)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("invalid identity")
        result[key] = value
    return result


def parse_identity():
    if len(sys.argv) != 3 or sys.argv[1] != '--identity':
        raise ValueError("invalid arguments")
    text = sys.argv[2]
    if len(text.encode('utf-8')) > 1024:
        raise ValueError("invalid identity")
    value = json.loads(text, object_pairs_hook=unique_object)
    if (not isinstance(value, dict) or set(value) != {'pid', 'startTime', 'bootId'}
            or type(value['pid']) is not int or not 1 < value['pid'] <= 2147483647
            or value['pid'] in (os.getpid(), os.getppid())
            or not isinstance(value['startTime'], str)
            or not re.fullmatch(r'[0-9]{1,20}', value['startTime'])
            or not isinstance(value['bootId'], str) or not UUID.fullmatch(value['bootId'])):
        raise ValueError("invalid identity")
    return value


class Budget:
    def __init__(self):
        self.mono = self.previous_mono = time.monotonic()
        self.boot = self.previous_boot = time.clock_gettime(time.CLOCK_BOOTTIME)

    def elapsed(self):
        mono = time.monotonic()
        boot = time.clock_gettime(time.CLOCK_BOOTTIME)
        if (not all(math.isfinite(x) for x in (self.mono, self.boot, mono, boot))
                or mono < self.previous_mono or boot < self.previous_boot):
            raise RuntimeError("clock unavailable")
        self.previous_mono, self.previous_boot = mono, boot
        return max(mono - self.mono, boot - self.boot)


def bounded_text(file):
    with open(file, 'r', encoding='ascii') as source:
        text = source.read(16385)
    if len(text) > 16384:
        raise ValueError("invalid observation")
    return text


def current_identity(pid):
    boot = bounded_text('/proc/sys/kernel/random/boot_id').strip()
    if not UUID.fullmatch(boot):
        raise ValueError("invalid observation")
    try:
        text = bounded_text('/proc/' + str(pid) + '/stat')
    except FileNotFoundError:
        return None
    end = text.rfind(')')
    fields = text[end + 2:].split()
    if (end < 0 or not text.startswith(str(pid) + ' (') or len(fields) <= 19
            or not re.fullmatch(r'[0-9]{1,20}', fields[19])):
        raise ValueError("invalid observation")
    return {'pid': pid, 'startTime': fields[19], 'bootId': boot.lower()}


def terminal(poller):
    events = poller.poll(0)
    if any(mask & (select.POLLERR | select.POLLNVAL) for _, mask in events):
        raise RuntimeError("pidfd observation unavailable")
    # HUP/ERR alone is not proof of exit. Linux pidfds report readable on exit.
    return any(mask & select.POLLIN for _, mask in events)


def wait_exit(poller, budget, deadline):
    while True:
        elapsed = budget.elapsed()
        if terminal(poller):
            return True
        remaining = min(deadline, 2.5) - elapsed
        if remaining <= 0:
            return False
        poller.poll(max(1, min(50, int(remaining * 1000))))


def terminate(identity):
    if (sys.platform != 'linux' or not callable(getattr(os, 'pidfd_open', None))
            or not callable(getattr(signal, 'pidfd_send_signal', None))
            or not hasattr(time, 'CLOCK_BOOTTIME') or not hasattr(select, 'poll')):
        return False
    budget = Budget()
    try:
        fd = os.pidfd_open(identity['pid'], 0)
    except ProcessLookupError:
        return True
    try:
        poller = select.poll()
        poller.register(fd, select.POLLIN)
        budget.elapsed()
        if terminal(poller):
            return True
        observed = current_identity(identity['pid'])
        expected = dict(identity, bootId=identity['bootId'].lower())
        if observed is None:
            return terminal(poller)  # Missing /proc is not proof while the handle is live.
        if observed != expected:
            return True  # Original is gone; never signal a PID's replacement.
        for requested_signal in (signal.SIGTERM, signal.SIGKILL):
            if budget.elapsed() >= 2.5:
                return terminal(poller)
            try:
                signal.pidfd_send_signal(fd, requested_signal)
            except ProcessLookupError:
                pass  # Still require terminal pidfd observation, not kill success.
            except PermissionError:
                return terminal(poller)
            if wait_exit(poller, budget, min(budget.elapsed() + 1.0, 2.5)):
                return True
        return False
    finally:
        os.close(fd)


def main():
    try:
        identity = parse_identity()
    except Exception:
        sys.stderr.write('RUNTIME_TERMINATION_REFUSED\n')
        return 2
    try:
        confirmed = terminate(identity)
    except Exception:
        confirmed = False
    sys.stdout.write('{"confirmed":true}\n' if confirmed else '{"confirmed":false}\n')
    if not confirmed:
        sys.stderr.write('RUNTIME_TERMINATION_UNCONFIRMED\n')
    return 0 if confirmed else 1


if __name__ == '__main__':
    sys.exit(main())
