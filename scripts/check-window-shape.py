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


def probe_frame(page, sequence):
    return page.evaluate("""async sequence => {
        const nextFrame = () => new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(Error('Frame timed out')), 2500);
            requestAnimationFrame(() => { clearTimeout(timeout); resolve(); });
        });
        const start = window.frameReplies.length;
        window.emitProbe(sequence);
        window.emitProbe(sequence); // A repeated probe must not queue a second reply.
        await nextFrame();
        if (window.frameReplies.length !== start) throw Error('Acknowledged before a paint opportunity');
        await nextFrame();
        await nextFrame();
        return window.frameReplies.slice(start);
    }""", sequence)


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
            page.add_init_script("""
            const callbacks = [], listeners = new Map();
            window.frameReplies = [];
            window.hiddenReports = 0;
            window.simulateHide = () => {
              Object.defineProperty(document, 'hidden', { configurable: true, value: true });
              document.dispatchEvent(new Event('visibilitychange'));
              delete document.hidden;
              document.dispatchEvent(new Event('visibilitychange'));
              return window.hiddenReports;
            };
            window.emitProbe = payload => listeners.get('compass-frame-probe')({ payload });
            window.__TAURI_INTERNALS__ = {
              metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
              transformCallback: fn => callbacks.push(fn), async invoke(name, args) {
                if (name === 'plugin:event|listen') {
                  listeners.set(args.event, callbacks[args.handler - 1]);
                  return args.handler;
                }
                if (name === 'compass_frame_ready') {
                  window.frameReplies.push(args.sequence);
                  if (args.sequence === 41) return new Promise(() => {}); // Lost IPC response
                }
                if (name === 'compass_view_hidden') window.hiddenReports++;
                if (name === 'main_window_ready') document.documentElement.dataset.fixtureReady = 'yes';
                if (name === 'load_settings') return {settingsVersion: 6, compassSize: 420, autoHide: false};
                return null;
              }
            }; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };""")
            page.goto(f"http://127.0.0.1:{server.server_port}")
            page.locator("html[data-fixture-ready]").wait_for(state="attached")
            view = page.locator(".compass-view")
            view.wait_for(state="attached")
            assert not view.is_visible() and view.locator(".compass-item").count() == 8
            grid = view.locator(".compass-grid").element_handle()
            assert page.evaluate("simulateHide()") == 1
            assert probe_frame(page, 41) == [41]
            page.evaluate("() => { window.emitProbe(42); window.emitProbe(43); window.emitProbe(42); }")
            page.wait_for_function("() => window.frameReplies.includes(43)", timeout=3000)
            assert page.evaluate("window.frameReplies") == [41, 43]
            check_pixels(page, "ball")
            page.locator(".floating-ball").click()
            page.set_viewport_size({"width": 420, "height": 490})
            view.wait_for()
            assert grid.evaluate("el => el === document.querySelector('.compass-grid')")
            view.evaluate("(el) => el.getAnimations().forEach(a => {a.pause(); a.currentTime = 85})")
            check_pixels(page, "unfolding")
            view.evaluate("(el) => el.getAnimations().forEach(a => a.finish())")
            check_pixels(page, "expanded")
            assert page.evaluate("simulateHide()") == 1
            assert probe_frame(page, 44) == []
            view.locator(".compass-center").click()
            view.wait_for(state="hidden")
            page.set_viewport_size({"width": 88, "height": 88})
            assert grid.evaluate("el => el.isConnected")
            assert page.evaluate("simulateHide()") == 2
            assert probe_frame(page, 45) == [45]
            check_pixels(page, "collapsed")
            browser.close()
    print("Frame replies, retained grid, click/fold, and transparent window corners passed.")


if __name__ == "__main__":
    main()
