import hashlib, ipaddress, json, os, re, selectors, signal, socket, subprocess, sys, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

pin = 'b8280798a811ac9e77440c7803a8c113903acef0'
payload = Path(sys.argv[1]).resolve()
expected = sys.argv[2]
parent = Path(sys.argv[3]).resolve()
assert os.geteuid() != 0
manifest = payload / 'release-manifest.json'
assert hashlib.sha256(manifest.read_bytes()).hexdigest() == expected
assert json.loads(manifest.read_bytes())['sourceRevision'] == pin
with tempfile.TemporaryDirectory(prefix='chloq-install-', dir=parent) as tmp:
    base = Path(tmp)
    env = {'PATH': os.environ['PATH'], 'HOME': str(base), 'USERPROFILE': str(base),
           'CHLOQ_PROJECT_MEMORY_DIR': str(base/'projects'), 'CHLOQ_KEYSTORE_DIR': str(base/'keys'),
           'CHLOQ_HOST': '127.0.0.1', 'CHLOQ_PORT': '0'}
    install = payload/'scripts/install_local_release.mjs'
    def install_at(destination):
        result = json.loads(subprocess.check_output(['node',str(install),'--directory',str(payload),
                '--expected-manifest-sha256',expected,'--destination',str(destination)], cwd=base, env=env, timeout=20))
        assert result == dict(status='INSTALLED_CODE_ONLY',sourceRevision=pin,manifestSha256=expected,
                qualification='not_performed',started=False,dataMigrated=False), result
    first, second = base/'first',base/'second'
    install_at(first)
    install_at(second)
    def node_start(directory, extra=None):
        return subprocess.Popen(['node','scripts/start_local_preview.mjs'],cwd=directory,env={**env, **(extra or {})},
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    marker = second/'.installing'
    marker.write_text('CHLOQ_INCOMPLETE_CODE_INSTALL\n')
    interrupted = node_start(second)
    msg,_ = interrupted.communicate(timeout=8)
    assert interrupted.returncode == 1 and b'PREVIEW_PREREQUISITES_UNAVAILABLE' in msg
    marker.unlink()
    def check_trace(prefix, pid):
        files = list(base.glob(prefix.name + '.*'))
        assert files, 'missing strace evidence'
        local = 0
        listener_seen = False
        for trace in files:
            for line in trace.read_text().splitlines():
                if trace.suffix == f'.{pid}' and line.startswith('bind(') and '127.0.0.1' in line:
                    listener_seen = True
                if not re.match(r'^(connect|sendto|sendmsg|sendmmsg)\(', line):
                    continue
                if 'AF_INET' not in line:
                    # Connected sends have no new destination; connect/send destination
                    # is checked separately. AF_UNIX isn't IP network egress.
                    continue
                addresses = re.findall(r'(?:inet_addr\(|inet_pton\(AF_INET6, )"([^"]+)"',line)
                expected_addresses = len(re.findall(r'sa_family=AF_INET6?\b',line))
                assert expected_addresses and len(addresses)==expected_addresses, (
                    'could not identify an IP destination; evidence incomplete')
                for address in addresses:
                    ip = ipaddress.ip_address(address)
                    assert ip.is_loopback or (isinstance(ip, ipaddress.IPv6Address)
                        and ip.ipv4_mapped and ip.ipv4_mapped.is_loopback), 'non-loopback IP attempt'
                    local += 1
        assert listener_seen, 'trace did not observe owned Node loopback bind'
        return local

    def start(directory):
        nonlocal_marker = len(list(base.glob('owned-*.pid')))
        pidfile = base/f'owned-{nonlocal_marker}.pid'
        prefix = base/f'network-{nonlocal_marker}'
        p=subprocess.Popen(['strace','-ff','-s','512','-v','-e','trace=%network','-o',str(prefix),
            '/bin/sh','-c','echo "$$" > "$1"; exec node scripts/start_local_preview.mjs','chloq-owned',str(pidfile)],
            cwd=directory,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,start_new_session=True)
        s = selectors.DefaultSelector()
        s.register(p.stdout,selectors.EVENT_READ)
        deadline = time.monotonic()+12
        output = bytearray()
        try:
            while time.monotonic() < deadline:
                for _,_ in s.select(timeout=.3):
                    part=os.read(p.stdout.fileno(),4096)
                    output.extend(part)
                    match = re.search(rb'Web Application running at http://localhost:(\d+)',output)
                    if match:
                        assert b'local inference remains unqualified' in output
                        return p,int(match[1]),int(pidfile.read_text()),prefix
                    if not part: raise AssertionError(output.decode(errors='replace'))
            raise AssertionError(output.decode(errors='replace'))
        except BaseException:
            try: os.killpg(p.pid,signal.SIGKILL)
            except ProcessLookupError: pass
            p.wait(timeout=5); raise
        finally:
            s.close()
    def stop(p,port,pid,prefix):
        os.kill(pid,signal.SIGTERM)
        try:
            assert p.wait(timeout=5) == 0
        except subprocess.TimeoutExpired:
            os.kill(pid,signal.SIGKILL); p.wait(timeout=5); raise
        check_trace(prefix,pid)
        with socket.socket() as client:
            client.settimeout(1)
            assert client.connect_ex(('127.0.0.1',port)) != 0
    def notes(page):
        page.locator('#project-memory-panel > summary').click()
        page.locator('#memory-open-toggle').check()
        expect(page.locator('#memory-new-button')).to_be_enabled()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ['CHLOQ_CHROME'],headless=True)
        def cycle(directory,action):
            process,port,pid,prefix = start(directory)
            try:
                page=browser.new_page()
                unexpected=[]
                origin=f'http://127.0.0.1:{port}'
                def route(r):
                    if r.request.url.startswith(origin+'/'):
                        return r.continue_()
                    unexpected.append(r.request.url.split('?')[0])
                    r.abort()
                page.route('**/*', route)
                page.goto(origin)
                policy=page.locator('#execution-mode-select')
                expect(policy).to_have_value('local')
                action(page, policy)
                assert not unexpected, unexpected
                page.close()
            finally:
                stop(process,port,pid,prefix)
        def save(page,policy):
            page.locator('#private-mode-toggle').check()
            page.locator('#private-mode-toggle').uncheck()
            expect(policy).to_have_value('local')
            p=page.locator('#prompt-input');p.fill('hello')
            send=page.locator('#send-button')
            with page.expect_response(lambda response: '/api/execute-task' in response.url) as event:
                send.focus(); send.press('Enter')
            answer=event.value.json()
            assert answer.get('executed_hub')=='local' and answer.get('llm_inference') is False, answer
            notes(page)
            page.locator('#memory-note-text').fill('Lifecycle original note')
            page.locator('#memory-use-note-source').click()
            page.locator('#memory-approve').check()
            page.locator('#memory-save-button').click()
            expect(page.locator('.memory-note-text')).to_have_text('Lifecycle original note')
            page.get_by_role('button',name='Edit note',exact=True).click()
            page.locator('#memory-note-text').fill('Lifecycle revised note')
            page.locator('#memory-use-note-source').click()
            page.locator('#memory-approve').check()
            page.locator('#memory-save-button').click()
            expect(page.locator('.memory-note-text')).to_have_text('Lifecycle revised note')
            page.locator('.memory-select-note').click()
            expect(page.locator('.memory-select-note')).to_be_checked()
            expect(policy).to_have_value('local')
            page.locator('#memory-selection-clear').click()
            expect(policy).to_have_value('local')
        def verify(page,policy):
            notes(page)
            expect(page.locator('.memory-note-text')).to_have_text('Lifecycle revised note')
        cycle(first,save)
        cycle(second,verify)
        cycle(first,verify)
        browser.close()
print('Exact Linux package installed; incomplete install refused; browser local-only checked across private and selected-note transitions; keyboard greeting worked; revised note survived separate installation and same-version rollback; each owned Node listener stopped. Browser outside requests: zero observed (blocked by harness); owned Node plus descendants showed no non-loopback IP destinations on the traced connect/send syscalls; AF_UNIX, browser OS-level traffic, native model ownership and Stop UI not evaluated.')
