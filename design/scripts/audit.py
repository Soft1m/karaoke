"""WCAG 2.1 AA audit of design F pages: axe-core scan, touch-target sizes (mobile),
keyboard focus visibility (first 25 Tab stops). Writes audit.json."""
import json

from playwright.sync_api import sync_playwright

BASE = "http://localhost:3100"
PAGES = {
    "home": "/design-preview/home", "queue": "/design-preview/queue", "login": "/login",
    "application": "/design-preview/application", "picker": "/design-preview/picker", "votes": "/design-preview/votes",
    "profile": "/design-preview/profile", "public-profile": "/design-preview/public-profile",
    "karaoke": "/design-preview/karaoke", "lyrics": "/design-preview/lyrics",
    "admin-dashboard": "/design-preview/admin/dashboard", "admin-queue": "/design-preview/admin/queue",
    "admin-applications": "/design-preview/admin/applications", "admin-users": "/design-preview/admin/users",
    "admin-voting": "/design-preview/admin/voting", "stage": "/design-preview/stage", "mixer": "/design-preview/mixer",
    "stage-window": "/design-preview/stage-window",
}
AXE = open("node_modules/axe-core/axe.min.js").read()

TARGETS_JS = """() => {
  const els = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=slider], [role=radio], [tabindex]:not([tabindex="-1"])')];
  const small = [];
  for (const e of els) {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (e.closest('p') && e.tagName === 'A') continue; // inline links in text are exempt
    if (r.width < 44 || r.height < 44) small.push({ tag: e.tagName.toLowerCase(), text: (e.innerText || e.getAttribute('aria-label') || e.value || '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return { total: els.length, small };
}"""

FOCUS_JS = """() => {
  const e = document.activeElement; if (!e || e === document.body) return null;
  const cs = getComputedStyle(e);
  const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
  return { tag: e.tagName.toLowerCase(), text: (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 30), visible };
}"""


def main():
    out = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        for vw, vh, tag in [(1280, 900, "desktop"), (390, 844, "mobile")]:
            ctx = b.new_context(viewport={"width": vw, "height": vh})
            ctx.add_cookies([{"name": "locale", "value": "uk", "url": BASE}])
            pg = ctx.new_page()
            for name, path in PAGES.items():
                pg.goto(BASE + path, wait_until="networkidle")
                pg.wait_for_timeout(600)
                pg.add_script_tag(content=AXE)
                res = pg.evaluate("""async () => { const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } });
                  return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length,
                    sample: v.nodes.slice(0, 3).map(n => ({ target: n.target.join(' '), summary: (n.failureSummary || '').slice(0, 220) })) })); }""")
                entry = {"axe": res}
                if tag == "mobile":
                    entry["targets"] = pg.evaluate(TARGETS_JS)
                else:
                    stops = []
                    pg.mouse.click(5, 5)
                    for _ in range(25):
                        pg.keyboard.press("Tab")
                        f = pg.evaluate(FOCUS_JS)
                        if f:
                            stops.append(f)
                    entry["focus_invisible"] = [s for s in stops if not s["visible"]]
                    entry["focus_stops"] = len(stops)
                out[f"{name}:{tag}"] = entry
            ctx.close()
        b.close()
    json.dump(out, open("audit.json", "w"), ensure_ascii=False, indent=1)
    # summary
    agg = {}
    for k, v in out.items():
        for viol in v["axe"]:
            a = agg.setdefault(viol["id"], {"impact": viol["impact"], "help": viol["help"], "pages": set(), "nodes": 0})
            a["pages"].add(k); a["nodes"] += viol["n"]
    for vid, a in sorted(agg.items(), key=lambda x: -x[1]["nodes"]):
        print(f"{vid:28} {a['impact']:9} nodes={a['nodes']:4} pages={len(a['pages']):2}  {a['help']}")
    small = {k: len(v["targets"]["small"]) for k, v in out.items() if "targets" in v}
    print("small touch targets (mobile):", small)
    fi = {k: len(v["focus_invisible"]) for k, v in out.items() if v.get("focus_invisible")}
    print("focus not visible (desktop):", fi)


if __name__ == "__main__":
    main()
