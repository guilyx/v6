"""Turn the bake (full.png, mask.png, marks.json) into what the page loads:
src/assets/hero/hero-{1280,1920,2560}.{avif,webp}, src/assets/hero/window-mask.png, src/hero.json,
public/og.jpg. (Under src/ so Vite gives them hashed names that can be cached for a year.)
Usage: python3 scripts/bake-images.py <bake-out-dir> [mincho.ttf] [pixel.ttf]
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

src = sys.argv[1]
full = Image.open(os.path.join(src, "full.png")).convert("RGB")
mask = Image.open(os.path.join(src, "mask.png")).convert("L")
marks = json.load(open(os.path.join(src, "marks.json")))
W, H = full.size
os.makedirs("src/assets/hero", exist_ok=True)

for w in (1280, 1920, 2560):
    im = full if w == W else full.resize((w, round(H * w / W)), Image.LANCZOS)
    im.save(f"src/assets/hero/hero-{w}.webp", quality=80, method=6)
    im.save(f"src/assets/hero/hero-{w}.avif", quality=58, speed=4)

# The window mask, cropped to the window, at quarter size: the browser clips the swarm to it with a CSS mask.
(x0, y0), (x1, y1) = marks["marks"]["window"]
box = (int(x0), int(y0), int(x1 + 1), int(y1 + 1))
m = mask.crop(box)
m = m.resize((m.width // 4, m.height // 4), Image.LANCZOS)
alpha = Image.merge("LA", (Image.new("L", m.size, 255), m))
alpha.save("src/assets/hero/window-mask.png", optimize=True)

hero = {"size": [W, H], "window": list(box), **{k: v for k, v in marks["marks"].items() if k != "window"}}
json.dump(hero, open("src/hero.json", "w"), indent=1)

# Social card
og = full.resize((1200, 675), Image.LANCZOS).crop((0, 22, 1200, 652))
if len(sys.argv) > 3:
    d = ImageDraw.Draw(og, "RGBA")
    for i in range(200):
        d.rectangle([0, 630 - i, 1200, 630 - i], fill=(6, 4, 22, int(190 * (1 - i / 200) ** 1.6)))
    pix = ImageFont.truetype(sys.argv[3], 22)
    min_ = ImageFont.truetype(sys.argv[2], 66)
    d.text((48, 470), "▶ PRESS PLAY", font=pix, fill=(255, 226, 122))
    d.text((46, 498), "Erwin Lejeune", font=min_, fill=(246, 241, 230))
    d.text((48, 580), "Robotics · Abu Dhabi · v6", font=pix, fill=(214, 218, 255))
og.save("public/og.jpg", quality=86, optimize=True, progressive=True)

for f in sorted(os.listdir("src/assets/hero")):
    print(f, os.path.getsize(f"src/assets/hero/{f}") // 1024, "KB")
print("og.jpg", os.path.getsize("public/og.jpg") // 1024, "KB")
