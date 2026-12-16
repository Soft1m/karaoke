"""Usage: python shoot.py <name> <path> [locale] [--design X] [--desktop-only|--mobile-only]
Read-only: only navigates and screenshots. Never clicks or submits."""
import sys
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith("--")]
flags = [a for a in sys.argv[1:] if a.startswith("--")]
name, path = args[0], args[1]
locale = args[2] if len(args) > 2 else "uk"
design = None
for f in flags:
    if f.startswith("--design="):
        design = f.split("=", 1)[1]
OUT = "/home/claude/karaoke/design-lab/design/screenshots"
sizes = [("desktop", 1280, 800), ("mobile", 390, 844)]
if "--desktop-only" in flags: sizes = sizes[:1]
if "--mobile-only" in flags: sizes = sizes[1:]
with sync_playwright() as p:
    b = p.chromium.launch()
    for label, w, h in sizes:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        cookies = [{"name": "locale", "value": locale, "url": "http://localhost:3100"}]
        if design:
            cookies.append({"name": "design", "value": design, "url": "http://localhost:3100"})
        ctx.add_cookies(cookies)
        pg = ctx.new_page()
        pg.goto("http://localhost:3100" + path, wait_until="networkidle", timeout=120000)
        pg.add_style_tag(content="nextjs-portal{display:none!important}")
        pg.wait_for_timeout(2400)
        for f in flags:
            if f.startswith("--click="):
                # Local UI state only (e.g. open the vote picker). Guarded to preview routes with fake ids.
                assert path.startswith("/design-preview/"), "clicks allowed only on preview routes"
                pg.get_by_role("button", name=f.split("=", 1)[1]).first.click(timeout=15000)
                pg.wait_for_timeout(500)
                pg.mouse.move(0, 0)
                pg.evaluate("window.scrollTo(0, 0)")
                pg.wait_for_timeout(300)
        pg.evaluate("window.scrollTo(0, 0)")
        pg.wait_for_timeout(200)
        full = "--viewport" not in flags
        pg.screenshot(path=f"{OUT}/{name}-{label}.png", full_page=full)
        print("saved", f"{OUT}/{name}-{label}.png")
        ctx.close()
    b.close()
