import hashlib, json, os, re, selectors, signal, socket, subprocess, sys, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

pin = '38de14867ff588f5bb4d9cdaf8ecd55a9703d8bb'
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
    def start(directory):
        p = node_start(directory)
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
                        return p,int(match[1])
                    if not part: raise AssertionError(output.decode(errors='replace'))
            raise AssertionError(output.decode(errors='replace'))
        except BaseException:
            p.kill(); p.wait(timeout=5); raise
        finally:
            s.close()
    def stop(p,port):
        p.send_signal(signal.SIGTERM)
        try:
            assert p.wait(timeout=5) == 0
        except subprocess.TimeoutExpired:
            p.kill(); p.wait(timeout=5); raise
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
            process,port = start(directory)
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
                stop(process,port)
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
print('Exact Linux package installed; incomplete install refused; browser local-only checked across private and selected-note transitions; keyboard greeting worked; revised note survived separate installation and same-version rollback; each owned Node listener stopped. Browser outside requests: zero observed (blocked by harness); backend egress, native model ownership and Stop UI not evaluated.')
