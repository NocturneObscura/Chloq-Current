"""Fixture only: exercise the local app with actual Chromium keyboard events."""
import os
import re
import subprocess
import tempfile
from playwright.sync_api import sync_playwright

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
                page = browser.new_page(viewport={"width": width, "height": 760})
                page.route("**/*", lambda route: route.continue_()
                           if route.request.url.startswith(base + "/") else route.abort())
                sends = []
                page.on("request", lambda request: sends.append(request.url)
                        if request.method == "POST" and "/api/" in request.url else None)
                page.goto(base + "/")
                page.locator("#prompt-input").fill("Synthetic unsent draft")
                image_button = page.get_by_role("button", name="Attach image")
                for key in ["Enter", "Space"]:
                    image_button.focus()
                    with page.expect_file_chooser(timeout=5000):
                        page.keyboard.press(key)
                assert page.locator("#prompt-input").input_value() == "Synthetic unsent draft"
                assert not sends
                assert page.get_by_role("button", name="Send message").is_visible()
                print(f"Chromium {width}px: keyboard opens picker, exact draft kept, no API POST")
                page.close()
            browser.close()
    finally:
        app.terminate()
        if app.wait(timeout=5) != 0:
            raise RuntimeError("Local app did not stop cleanly")
