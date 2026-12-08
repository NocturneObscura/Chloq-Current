import os, re, selectors, subprocess, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with tempfile.TemporaryDirectory(prefix="chloq-draft-", dir=os.environ["RUNNER_TEMP"]) as home:
    env = {"PATH": os.environ["PATH"], "HOME": home, "CHLOQ_HOST": "127.0.0.1", "CHLOQ_PORT": "0",
           "CHLOQ_PROJECT_MEMORY_DIR": str(Path(home)/"notes"), "CHLOQ_KEYSTORE_DIR": str(Path(home)/"keys")}
    server = subprocess.Popen(["node", "backend/server.js"], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        with selectors.DefaultSelector() as selector:
            selector.register(server.stdout, selectors.EVENT_READ)
            deadline, output, m = time.monotonic()+12, bytearray(), None
            while time.monotonic() < deadline and not m:
                for _, _ in selector.select(.25):
                    chunk = os.read(server.stdout.fileno(), 4096)
                    assert chunk, output.decode(errors="replace")
                    output.extend(chunk)
                    m = re.search(rb"running at http://localhost:(\d+)", output)
        assert m, output.decode(errors="replace")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ["CHLOQ_CHROME"], headless=True)
            page = browser.new_page()
            base = "http://127.0.0.1:"+m[1].decode()
            page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base+"/") else route.abort())
            page.goto(base)
            page.locator("#project-memory-panel > summary").click()
            toggle = page.locator("#memory-open-toggle")
            note = page.locator("#memory-note-text")
            toggle.check()
            expect(note).to_be_enabled()
            note.fill("Unsaved synthetic draft")
            dialog_messages = []
            def dismiss(dialog):
                dialog_messages.append(dialog.message)
                dialog.dismiss()
            page.on("dialog", dismiss)
            toggle.click()
            expect(toggle).to_be_checked()
            expect(note).to_have_value("Unsaved synthetic draft")
            toggle.focus()
            toggle.press("Space")
            expect(toggle).to_be_checked()
            expect(note).to_have_value("Unsaved synthetic draft")
            assert len(dialog_messages) == 2 and all("Discard your unsaved note draft" in x for x in dialog_messages)
            page.remove_listener("dialog", dismiss)
            page.once("dialog", lambda d: d.accept())
            toggle.click()
            expect(toggle).not_to_be_checked()
            toggle.check()
            expect(note).to_be_enabled()
            expect(note).to_have_value("")
            page.on("dialog", dismiss)
            toggle.click()
            expect(toggle).not_to_be_checked()
            assert len(dialog_messages) == 2
            browser.close()
    finally:
        if server.poll() is None:
            server.terminate()
            try: assert server.wait(timeout=6) == 0
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait(timeout=5)
                raise
print("Chrome draft control passed: cancel via click and Space preserves draft; confirmed close clears it; clean close does not prompt.")
