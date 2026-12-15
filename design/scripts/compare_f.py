"""Builds design/compare/F-vs-ref.jpg and F-zoom-vs-ref.jpg (4 rows, same width)."""
from PIL import Image, ImageDraw
D = "/home/claude/karaoke/design-lab/design"
ref = Image.open(f"{D}/refs/ref-1-silver-player.png").convert("RGB")
home = Image.open(f"{D}/screenshots/home-F-desktop.png").convert("RGB")
mixer = Image.open(f"{D}/screenshots/mixer-F-desktop.png").convert("RGB")

def fit_h(im, h): return im.resize((int(im.width * h / im.height), h), Image.LANCZOS)
def fit_w(im, w): return im.resize((w, int(im.height * w / im.width)), Image.LANCZOS)

# overview
H = 600
r = fit_h(ref, H); a = fit_h(home.crop((220, 100, 1060, 520)), H // 2); b = fit_h(mixer.crop((86, 250, 1194, 556)), H // 2)
W = r.width + max(a.width, b.width) + 30
out = Image.new("RGB", (W, H + 40), "#fff"); d = ImageDraw.Draw(out)
out.paste(r, (10, 30)); out.paste(a, (r.width + 20, 30)); out.paste(b, (r.width + 20, 30 + H // 2))
d.text((10, 8), "Reference 1 (owner)", fill="#000"); d.text((r.width + 20, 8), "F: home player (top) + admin mixer (bottom)", fill="#000")
out.save(f"{D}/compare/F-vs-ref.jpg", quality=88)

# zoom: 4 rows at the same width
Wz = 1400
rows = [
    fit_w(ref.crop((0, 0, 290, 100)), Wz),
    fit_w(home.crop((230, 140, 1050, 420)), Wz),
    fit_w(ref.crop((0, 100, 400, 200)), Wz),
    fit_w(mixer.crop((90, 255, 1194, 556)), Wz),
]
Hz = sum(x.height for x in rows) + 10 * len(rows)
z = Image.new("RGB", (Wz, Hz), "#fff"); y = 0
for im in rows:
    z.paste(im, (0, y)); y += im.height + 10
z.save(f"{D}/compare/F-zoom-vs-ref.jpg", quality=86)
print("ok", out.size, z.size)

# wells: reference equaliser detail beside our desktop mixer and mobile faders
eq = Image.open(f"{D}/refs/ref-1-detail-equalizer-wells.png").convert("RGB")
mob = Image.open(f"{D}/screenshots/mixer-F-mobile.png").convert("RGB")
Hw = 420
p1 = fit_h(eq, Hw); p2 = fit_h(mixer.crop((90, 255, 1194, 556)), Hw); p3 = fit_h(mob.crop((16, 450, 374, 730)), Hw)
Ww = p1.width + p2.width + p3.width + 40
w = Image.new("RGB", (Ww, Hw + 30), "#fff"); dw = ImageDraw.Draw(w)
x = 10
for im, lbl in [(p1, "Reference equaliser wells"), (p2, "F mixer (desktop)"), (p3, "F faders (mobile)")]:
    w.paste(im, (x, 25)); dw.text((x, 6), lbl, fill="#000"); x += im.width + 10
w.save(f"{D}/compare/F-wells-vs-ref.jpg", quality=86)
print("wells", w.size)
