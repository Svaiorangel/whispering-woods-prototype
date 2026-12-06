#!/usr/bin/env python3
"""
End-to-end runtime, mechanics, performance, and visual WebGL capture verification
for Whispering Woods vertical slice using headless Chromium + Playwright.
"""
import base64
import json
import math
import os
from playwright.sync_api import sync_playwright

URL = os.environ.get("VERIFY_URL", "http://127.0.0.1:4173/")
SHOT_DIR = os.environ.get(
    "SHOT_DIR",
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/9995707e-4b23-4e28-b38f-8d1bc136febe/scratch/shots",
)
os.makedirs(SHOT_DIR, exist_ok=True)


def wait_frames(page, n=4):
    page.evaluate(
        f"""() => new Promise(resolve => {{
            let left = {n};
            function tick() {{
                if (--left <= 0) resolve();
                else requestAnimationFrame(tick);
            }}
            requestAnimationFrame(tick);
        }})"""
    )


def capture_shot(page, out_path):
    data_url = page.evaluate("() => window.__WHISPERING_WOODS__.captureWebGLDataUrl()")
    assert data_url.startswith("data:image/png;base64,"), f"Unexpected data URL prefix: {data_url[:40]}"
    raw_png = base64.b64decode(data_url.split(",", 1)[1])
    with open(out_path, "wb") as f:
        f.write(raw_png)
    print(f"Saved: {out_path} ({len(raw_png) // 1024} KB)", flush=True)


def main():
    console_errors = []
    page_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
                "--no-sandbox",
            ],
        )
        vw = int(os.environ.get("VERIFY_W", "960"))
        vh = int(os.environ.get("VERIFY_H", "540"))
        context = browser.new_context(viewport={"width": vw, "height": vh})
        page = context.new_page()

        page.on(
            "console",
            lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
        )
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))

        print(f"Navigating to {URL} ({vw}x{vh}) ...", flush=True)
        page.goto(URL, wait_until="domcontentloaded", timeout=30000)

        # 1. Wait for all GLB models to finish loading & start button enabled
        page.wait_for_function(
            "() => { const b = document.getElementById('btn-start'); return b && !b.disabled; }",
            timeout=30000,
        )
        wait_frames(page, 2)
        capture_shot(page, os.path.join(SHOT_DIR, "01_title_screen.png"))

        # 2. Enter gameplay
        page.locator("#btn-start").dispatch_event("click")
        wait_frames(page, 4)
        capture_shot(page, os.path.join(SHOT_DIR, "02_gameplay_start.png"))

        initial_state = page.evaluate("() => window.__WHISPERING_WOODS__.getPlayerState()")
        perf_start = page.evaluate("() => window.__WHISPERING_WOODS__.getPerf()")
        print("Initial player state:", json.dumps(initial_state), flush=True)
        print("Initial perf:", json.dumps(perf_start), flush=True)

        # 3. Verify WASD walking & camera-relative movement
        page.keyboard.down("KeyW")
        wait_frames(page, 10)
        page.keyboard.up("KeyW")
        wait_frames(page, 1)
        after_walk = page.evaluate("() => window.__WHISPERING_WOODS__.getPlayerState()")
        walk_dist = math.hypot(after_walk["x"] - initial_state["x"], after_walk["z"] - initial_state["z"])
        print(
            f"After KeyW walk: pos=({after_walk['x']:.2f}, {after_walk['y']:.2f}, {after_walk['z']:.2f}), delta={walk_dist:.2f}m",
            flush=True,
        )
        assert walk_dist > 0.4, f"Expected player to walk > 0.4m, got {walk_dist:.3f}m"
        assert not math.isnan(after_walk["x"]) and not math.isnan(after_walk["z"]), "NaN coordinates after walk"

        # 4. Verify Jump & Gravity
        base_y = after_walk["y"]
        page.keyboard.press("Space")
        peak_y = base_y
        saw_airborne = False
        for _ in range(8):
            wait_frames(page, 1)
            st = page.evaluate("() => window.__WHISPERING_WOODS__.getPlayerState()")
            if not st["grounded"]:
                saw_airborne = True
            if st["y"] > peak_y:
                peak_y = st["y"]
        wait_frames(page, 12)
        after_land = page.evaluate("() => window.__WHISPERING_WOODS__.getPlayerState()")
        print(
            f"Jump test: baseY={base_y:.2f}, peakY={peak_y:.2f}, airborne={saw_airborne}, "
            f"landedGrounded={after_land['grounded']}, landY={after_land['y']:.2f}",
            flush=True,
        )
        assert saw_airborne, "Player never became airborne on Space"
        assert peak_y > base_y + 0.45, f"Expected jump peak > baseY + 0.45, got {peak_y:.2f} vs {base_y:.2f}"
        assert after_land["grounded"], "Player failed to land cleanly back on ground"

        # 5. Verify NPC Interaction (Fener Bekcisi)
        page.evaluate("() => window.__WHISPERING_WOODS__.teleportPlayerForTest(1.4, 0.5, 6.2)")
        wait_frames(page, 6)
        prog_keeper = page.evaluate("() => window.__WHISPERING_WOODS__.getProgress()")
        print("Near Lantern Keeper progress:", json.dumps(prog_keeper), flush=True)
        assert prog_keeper["activePrompt"] is not None, "Expected interact prompt near Lantern Keeper"
        page.keyboard.press("KeyE")
        wait_frames(page, 4)
        toast_visible = page.locator("#hud-toast").is_visible()
        toast_text = page.locator("#hud-toast-text").inner_text()
        print(f"Lantern Keeper dialogue visible={toast_visible}: {toast_text}", flush=True)
        assert toast_visible and len(toast_text) > 10, "Expected NPC dialogue toast on KeyE"
        capture_shot(page, os.path.join(SHOT_DIR, "03_lantern_keeper_dialogue.png"))

        # 6. Verify Lantern 1 lighting (0/3 -> 1/3)
        page.evaluate("() => window.__WHISPERING_WOODS__.teleportPlayerForTest(-6.1, 0.5, 1.8)")
        wait_frames(page, 6)
        prog_before_l1 = page.evaluate("() => window.__WHISPERING_WOODS__.getProgress()")
        assert prog_before_l1["litLanterns"] == 0, f"Expected 0 lit before L1, got {prog_before_l1}"
        assert prog_before_l1["activePrompt"] is not None, "Expected prompt near lantern_moss"
        page.keyboard.press("KeyE")
        wait_frames(page, 10)
        prog_after_l1 = page.evaluate("() => window.__WHISPERING_WOODS__.getProgress()")
        hud_count_1 = page.locator("#hud-lantern-count").inner_text()
        print("After Lantern 1:", json.dumps(prog_after_l1), "| HUD:", hud_count_1, flush=True)
        assert prog_after_l1["litLanterns"] == 1, f"Expected 1 lit lantern, got {prog_after_l1}"
        assert "1 / 3" in hud_count_1, f"Expected HUD '1 / 3', got {hud_count_1}"
        capture_shot(page, os.path.join(SHOT_DIR, "04_lantern_lit_glow.png"))

        # 7. Verify Platform Ridge Lantern 2 (1/3 -> 2/3)
        page.evaluate("() => window.__WHISPERING_WOODS__.teleportPlayerForTest(9.9, 1.68, -4.8)")
        for _ in range(10):
            wait_frames(page, 2)
            st_ridge = page.evaluate("() => window.__WHISPERING_WOODS__.getPlayerState()")
            if st_ridge["grounded"]:
                break
        print(f"On East Ridge Platform: y={st_ridge['y']:.2f}, grounded={st_ridge['grounded']}", flush=True)
        assert st_ridge["grounded"] and st_ridge["y"] > 1.1, f"Expected grounded on elevated platform, got {st_ridge}"
        page.keyboard.press("KeyE")
        wait_frames(page, 5)
        prog_after_l2 = page.evaluate("() => window.__WHISPERING_WOODS__.getProgress()")
        print("After Lantern 2:", json.dumps(prog_after_l2), flush=True)
        assert prog_after_l2["litLanterns"] == 2, f"Expected 2 lit lanterns, got {prog_after_l2}"

        # 8. Verify Lantern 3 & Vertical Slice Completion (2/3 -> 3/3)
        page.evaluate("() => window.__WHISPERING_WOODS__.teleportPlayerForTest(-4.7, 0.35, -10.5)")
        for _ in range(8):
            wait_frames(page, 2)
            if page.evaluate("() => window.__WHISPERING_WOODS__.getPlayerState().grounded"):
                break
        page.keyboard.press("KeyE")
        wait_frames(page, 6)
        prog_after_l3 = page.evaluate("() => window.__WHISPERING_WOODS__.getProgress()")
        complete_visible = page.locator("#hud-complete").is_visible()
        print("After Lantern 3:", json.dumps(prog_after_l3), "| completeVisible:", complete_visible, flush=True)
        assert prog_after_l3["litLanterns"] == 3 and prog_after_l3["sliceCompleted"], "Expected 3/3 completion"
        assert complete_visible, "Expected completion overlay to appear"
        capture_shot(page, os.path.join(SHOT_DIR, "05_slice_complete.png"))

        # 9. Dismiss completion & visit celebrating Scarf Monster
        page.locator("#btn-continue-explore").dispatch_event("click")
        wait_frames(page, 3)
        page.evaluate("() => window.__WHISPERING_WOODS__.teleportPlayerForTest(0.4, 0.35, -12.6)")
        wait_frames(page, 5)
        page.keyboard.press("KeyE")
        wait_frames(page, 4)
        capture_shot(page, os.path.join(SHOT_DIR, "06_scarf_monster_lit.png"))

        # 10. Verify Escape Pause & Resume immediately without extra click
        page.keyboard.press("Escape")
        wait_frames(page, 2)
        pause_visible = page.locator("#pause-overlay").is_visible()
        print("Pause overlay visible after Escape:", pause_visible, flush=True)
        assert pause_visible, "Expected Escape to open pause menu immediately"
        page.locator("#btn-resume").dispatch_event("click")
        wait_frames(page, 2)
        assert not page.locator("#pause-overlay").is_visible(), "Expected Resume to close pause menu"

        perf_end = page.evaluate("() => window.__WHISPERING_WOODS__.getPerf()")
        print("Final perf:", json.dumps(perf_end), flush=True)
        print(f"Console errors: {len(console_errors)}, Page errors: {len(page_errors)}", flush=True)
        if console_errors:
            print("CONSOLE ERRORS:", console_errors, flush=True)
        if page_errors:
            print("PAGE ERRORS:", page_errors, flush=True)

        assert len(console_errors) == 0, f"Console errors found: {console_errors}"
        assert len(page_errors) == 0, f"Page errors found: {page_errors}"

        browser.close()
        print("ALL E2E VERIFICATION CHECKS PASSED!", flush=True)


if __name__ == "__main__":
    main()
