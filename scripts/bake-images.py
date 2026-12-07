"""Turn the bake (wide.png, tall.png) into what the page loads:
src/assets/hero/wide-{1280,1920,2560}.{avif,webp}, src/assets/hero/tall-{720,1080}.{avif,webp}, public/og.jpg.
(Under src/ so Vite gives them hashed names that can be cached for a year.)
Usage: python3 scripts/bake-images.py <bake-out-dir>
"""
import os, sys
from PIL import Image

src = sys.argv[1]
os.makedirs("src/assets/hero", exist_ok=True)
for name, widths in (("wide", (1280, 1920, 2560)), ("tall", (720, 1080))):
    full = Image.open(os.path.join(src, f"{name}.png")).convert("RGB")
    W, H = full.size
    for w in widths:
        im = full if w == W else full.resize((w, round(H * w / W)), Image.LANCZOS)
        im.save(f"src/assets/hero/{name}-{w}.webp", quality=80, method=6)
        im.save(f"src/assets/hero/{name}-{w}.avif", quality=58, speed=4)
    if name == "wide":
        # social card: the desk, a little tighter
        full.resize((1280, 720), Image.LANCZOS).crop((40, 45, 1240, 675)).save("public/og.jpg", quality=86, optimize=True, progressive=True)

for f in sorted(os.listdir("src/assets/hero")):
    print(f, os.path.getsize(f"src/assets/hero/{f}") // 1024, "KB")
print("og.jpg", os.path.getsize("public/og.jpg") // 1024, "KB")
