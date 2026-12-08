from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
import os, mimetypes
assets=Path("frontend").resolve()
origin="http://127.0.0.1:38173"
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHLOQ_CHROME"),headless=True)
    for gesture in ["mouse","Enter","Space"]:
        page=browser.new_page()
        writes=[]; listed=[]
        def route(req):
            url=urlsplit(req.request.url)
            if url.netloc!="127.0.0.1:38173":return req.abort()
            path=url.path
            if path=="/api/project-memory/list":
                listed.append(path)
                return req.fulfill(json={"ok":True,"project":{"projectId":"chloq","enabled":True,"revision":"project:1","notes":[]},"selectionSizing":{"baseBytes":100,"notes":[]}})
            if req.request.method!="GET":
                writes.append(path)
                return req.abort()
            if path.startswith("/api/"):
                return req.fulfill(status=503,json={"ok":False})
            rel=path.lstrip("/") or "index.html"
            f=(assets/rel).resolve()
            if not f.is_relative_to(assets) or not f.is_file():return req.abort()
            return req.fulfill(body=f.read_bytes(),content_type=mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        page.route("**/*",route)
        page.goto(origin)
        panel=page.locator("#project-memory-panel")
        summary=panel.locator(":scope > summary")
        summary.click()
        page.locator("#memory-open-toggle").check()
        note=page.locator("#memory-note-text")
        expect(note).to_be_enabled()
        note.fill("PUBLIC pending");page.locator("#memory-source-excerpt").fill("PUBLIC excerpt");page.locator("#memory-approve").check()
        answers=[False,True];dialogs=[]
        def dialog(d):
            assert d.type=="confirm" and "Discard" in d.message
            dialogs.append(d.message)
            if answers.pop(0):d.accept()
            else:d.dismiss()
        page.on("dialog",dialog)
        def activate():
            if gesture=="mouse":summary.click()
            else:summary.focus();summary.press(gesture)
        activate();expect(panel).to_have_js_property("open",True)
        expect(note).to_have_value("PUBLIC pending")
        expect(page.locator("#memory-source-excerpt")).to_have_value("PUBLIC excerpt")
        expect(page.locator("#memory-approve")).to_be_checked()
        activate();expect(panel).to_have_js_property("open",False)
        expect(note).to_have_value("");expect(page.locator("#memory-source-excerpt")).to_have_value("")
        assert len(dialogs)==2 and not writes and len(listed)==1
        page.close();print(f"{gesture}: cancellation preserved draft, approval, excerpt; accepted close erased; zero writes")
    browser.close()
