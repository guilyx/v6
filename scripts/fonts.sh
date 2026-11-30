#!/usr/bin/env bash
# Rebuild the two subset fonts in src/fonts from the full Google Fonts files.
# Needs: pip install fonttools brotli. Run from the repo root after adding new Japanese text.
set -euo pipefail
tmp=$(mktemp -d)
curl -sSLf -o "$tmp/dot.ttf" https://raw.githubusercontent.com/google/fonts/main/ofl/dotgothic16/DotGothic16-Regular.ttf
curl -sSLf -o "$tmp/min.ttf" https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/ShipporiMinchoB1-ExtraBold.ttf
# every non-ASCII character the site uses
python3 - "$tmp/extra.txt" <<'PY'
import glob, sys
chars = set()
for f in ["index.html", *glob.glob("src/**/*.ts", recursive=True), *glob.glob("src/*.json"), *glob.glob("bake/**/*.ts", recursive=True), *glob.glob("src/*.css")]:
    chars |= {c for c in open(f, encoding="utf-8").read() if ord(c) > 0x7E}
open(sys.argv[1], "w", encoding="utf-8").write("".join(sorted(chars)))
PY
pyftsubset "$tmp/dot.ttf" --unicodes="U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+2190-2199,U+25A0-25FF,U+2605,U+2606,U+266A,U+2713,U+2715,U+3000-3003,U+300C-300F,U+30FB,U+30FC" \
  --text-file="$tmp/extra.txt" --flavor=woff2 --layout-features='*' --output-file=src/fonts/dotgothic16-sub.woff2
pyftsubset "$tmp/min.ttf" --unicodes="U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+3000-3003,U+30FB,U+30FC" \
  --text-file="$tmp/extra.txt" --flavor=woff2 --layout-features='*' --output-file=src/fonts/mincho-800-sub.woff2
rm -rf "$tmp"
ls -la src/fonts
