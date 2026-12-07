#!/usr/bin/env bash
# Cut the display fonts down to the glyphs that are actually used, by the page and by the scene (the kanji on
# the poster and the neon, the Arabic signs outside, the story's title cards). One set of files serves both
# the site and the bake. Needs: pip install fonttools brotli. Run from the repo root after changing text.
set -euo pipefail
tmp=$(mktemp -d)
curl -sSLf -o "$tmp/dot.ttf" https://raw.githubusercontent.com/google/fonts/main/ofl/dotgothic16/DotGothic16-Regular.ttf
curl -sSLf -o "$tmp/min.ttf" https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/ShipporiMinchoB1-ExtraBold.ttf
curl -sSLf -o "$tmp/kufi.ttf" "https://raw.githubusercontent.com/google/fonts/main/ofl/reemkufi/ReemKufi%5Bwght%5D.ttf"
python3 - "$tmp/text.txt" index.html "src/**/*.ts" "src/*.css" "src/*.json" "bake/**/*.ts" <<'PY'
import glob, sys
out, pats = sys.argv[1], sys.argv[2:]
chars = set()
for pat in pats:
    for f in glob.glob(pat, recursive=True):
        chars |= {c for c in open(f, encoding="utf-8").read() if ord(c) > 0x7E}
open(out, "w", encoding="utf-8").write("".join(sorted(chars)))
PY
UI="U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+2190-2199,U+25A0-25FF,U+2605,U+266A,U+2713,U+2715"
sub() { pyftsubset "$1" --flavor=woff2 --layout-features='*' --output-file="$2" "${@:3}"; }
sub "$tmp/dot.ttf" src/fonts/dotgothic16.woff2 --unicodes="$UI,U+3000-303F,U+30FB,U+30FC" --text-file="$tmp/text.txt"
sub "$tmp/min.ttf" src/fonts/mincho-800.woff2 --unicodes="U+0020-007E,U+00A0-00FF,U+2010-2027" --text-file="$tmp/text.txt"
sub "$tmp/kufi.ttf" src/fonts/kufi.woff2 --unicodes="U+0020" --text-file="$tmp/text.txt"
rm -rf "$tmp"
ls -la src/fonts
