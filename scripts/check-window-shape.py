"""Check the production renderer in headless Edge. No installed app or settings are used.

Prerequisites: bun run build, pip install playwright pillow, Microsoft Edge.
Run: python scripts/check-window-shape.py
"""
from contextlib import ExitStack
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread

from PIL import Image
from playwright.sync_api import sync_playwright


class QuietFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_pixels(page, state):
    pixels = Image.open(BytesIO(page.screenshot(omit_background=True))).convert("RGBA")
    w, h = pixels.size
    corners = [(0, 0), (0, h - 1), (w - 1, 0), (w - 1, h - 1)]
    assert all(pixels.getpixel(p)[3] == 0 for p in corners), f"{state}: opaque window corners"
    assert pixels.getpixel((w // 2, h // 2))[3] > 0, f"{state}: missing content"


def main():
    dist = Path(__file__).resolve().parents[1] / "dist"
    if not (dist / "index.html").exists():
        raise SystemExit("Run bun run build first.")
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietFiles, directory=str(dist))) as server, ExitStack() as cleanup:
        Thread(target=server.serve_forever, daemon=True).start()
        cleanup.callback(server.shutdown)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel="msedge", headless=True)
            page = browser.new_page(viewport={"width": 88, "height": 88}, color_scheme="dark")
            page.add_init_script("""window.__TAURI_INTERNALS__ = {
              metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
              transformCallback: () => 1, async invoke(name) {
                if (name === 'main_window_ready') document.documentElement.dataset.fixtureReady = 'yes';
                if (name === 'load_settings') return {settingsVersion: 6, compassSize: 420};
                return name === 'plugin:event|listen' ? 1 : null;
              }
            }; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };""")
            page.goto(f"http://127.0.0.1:{server.server_port}")
            page.locator("html[data-fixture-ready]").wait_for(state="attached")
            check_pixels(page, "ball")
            page.locator(".floating-ball").click()
            page.set_viewport_size({"width": 420, "height": 490})
            view = page.locator(".compass-view")
            view.wait_for()
            view.evaluate("(el) => el.getAnimations().forEach(a => {a.pause(); a.currentTime = 85})")
            check_pixels(page, "unfolding")
            view.evaluate("(el) => el.getAnimations().forEach(a => a.finish())")
            check_pixels(page, "expanded")
            browser.close()
    print("Ball, unfolding menu, and expanded menu have visible content and transparent corners.")


if __name__ == "__main__":
    main()
