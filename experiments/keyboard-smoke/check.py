"""Fixture only: exercise the local app with actual Chromium keyboard events."""
import os
import re
import subprocess
import tempfile
from playwright.sync_api import expect, sync_playwright

with tempfile.TemporaryDirectory(prefix="chloq-keyboard-live-") as home:
    env = {**os.environ, "HOME": home, "USERPROFILE": home,
           "CHLOQ_HOST": "127.0.0.1", "CHLOQ_PORT": "0",
           "CHLOQ_KEYSTORE_DIR": os.path.join(home, "keys"),
           "CHLOQ_PROJECT_MEMORY_DIR": os.path.join(home, "notes"),
           "GEMINI_API_KEY": "", "GOOGLE_API_KEY": "", "NVIDIA_API_KEY": ""}
    app = subprocess.Popen(["node", "backend/server.js"], env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        line = app.stdout.readline()
        match = re.search(r"localhost:(\d+)", line)
        if not match:
            raise RuntimeError("No local app startup receipt")
        base = "http://127.0.0.1:" + match.group(1)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.environ["CHLOQ_CHROME"])
            for width in [360, 1200]:
                for key in ["Enter", "Space"]:
                    page = browser.new_page(viewport={"width": width, "height": 760})
                    try:
                        page.route("**/*", lambda route: route.continue_()
                                   if route.request.url.startswith(base + "/") else route.abort())
                        sends, page_errors = [], []
                        page.on("request", lambda request: sends.append(request.url)
                                if request.method == "POST" and "/api/" in request.url else None)
                        page.on("pageerror", lambda error: page_errors.append(type(error).__name__))
                        page.goto(base + "/", wait_until="load")
                        page.locator("#prompt-input").fill("Synthetic unsent draft")
                        image_button = page.get_by_role("button", name="Attach image")
                        image_button.focus()
                        expect(image_button).to_be_focused()
                        try:
                            with page.expect_file_chooser(timeout=5000) as chooser:
                                image_button.press(key)
                            chooser.value.set_files([])
                        except Exception as error:
                            raise RuntimeError(f"Keyboard {key}, width {width}; page errors: {page_errors}") from error
                        assert page.locator("#prompt-input").input_value() == "Synthetic unsent draft"
                        assert not sends and not page_errors
                        assert page.get_by_role("button", name="Send message").is_visible()
                        print(f"Chromium {width}px {key}: picker opened, exact draft kept, no API POST")
                    finally:
                        page.close()
            page = browser.new_page()
            try:
                page.route("**/*", lambda route: route.continue_()
                           if route.request.url.startswith(base + "/") else route.abort())
                sends = []
                def intercept_plan(route):
                    sends.append(route.request.method)
                    route.fulfill(status=503, content_type="application/json", body="{}")
                page.route(base + "/api/orchestrate", intercept_plan)
                page.goto(base + "/", wait_until="load")
                prompt = page.locator("#prompt-input")
                prompt.fill("Synthetic keyboard draft")
                decisions = prompt.evaluate("""input => [
                    {isComposing: true},
                    {keyCode: 229},
                    {repeat: true}
                ].map(options => {
                    const event = new KeyboardEvent('keydown', {
                        key: 'Enter', bubbles: true, cancelable: true, ...options
                    });
                    input.dispatchEvent(event);
                    return event.defaultPrevented;
                })""")
                assert decisions == [False, False, True]
                assert prompt.input_value() == "Synthetic keyboard draft"
                assert not sends
                with page.expect_response(base + "/api/orchestrate"):
                    prompt.press("Enter")
                assert sends == ["POST"]
                print("Chromium: IME confirmation and holds did not send; plain Enter sent once")
            finally:
                page.close()
            for width in [360, 1200]:
                page = browser.new_page(viewport={"width": width, "height": 760})
                try:
                    outside = []
                    def local_only_route(route):
                        if route.request.url.startswith(base + "/"):
                            return route.continue_()
                        outside.append(route.request.url)
                        route.abort()
                    page.route("**/*", local_only_route)
                    page.goto(base + "/", wait_until="load")
                    mode = page.locator("#execution-mode-select")
                    mode.select_option("local")
                    privacy = page.locator("#private-mode-toggle")
                    privacy.check()
                    expect(mode).to_be_disabled()
                    privacy.uncheck()
                    expect(mode).to_be_enabled()
                    expect(mode).to_have_value("local")
                    prompt = page.locator("#prompt-input")
                    prompt.fill("Hello")
                    with page.expect_response(base + "/api/orchestrate") as planned, \
                         page.expect_response(base + "/api/execute-task") as greeting:
                        page.get_by_role("button", name="Send message").click()
                    assert planned.value.status == 200
                    denied = {"web": False, "cloud": False}
                    assert planned.value.request.post_data_json["outboundPermissions"] == denied
                    metadata = planned.value.json()["metadata"]
                    assert metadata["outbound_permissions"] == denied
                    assert greeting.value.status == 200
                    assert greeting.value.request.post_data_json["interaction"] == metadata["interaction"]
                    result = greeting.value.json()
                    assert result["model_used"] == "local:greeting-rule"
                    assert result["llm_inference"] is False
                    expect(page.locator("#chat-log")).to_contain_text("Hey! What would you like to work on?")
                    expect(prompt).to_have_value("")
                    assert not outside
                    print(f"Chromium {width}px: Local only survived private-mode round-trip; greeting used the real server with no outside browser requests")
                finally:
                    page.close()
            browser.close()
    finally:
        app.terminate()
        if app.wait(timeout=5) != 0:
            raise RuntimeError("Local app did not stop cleanly")
