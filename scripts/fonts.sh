#!/usr/bin/env bash
# Cut the display fonts down to the glyphs that are actually used.
#   src/fonts/   what the site loads: only the characters in index.html and src/*.ts|css
#   bake/fonts/  what the hero and film renderers load: those plus the kanji drawn into the picture and film
# Needs: pip install fonttools brotli. Run from the repo root after changing Japanese text.
set -euo pipefail
tmp=$(mktemp -d)
curl -sSLf -o "$tmp/dot.ttf" https://raw.githubusercontent.com/google/fonts/main/ofl/dotgothic16/DotGothic16-Regular.ttf
curl -sSLf -o "$tmp/min.ttf" https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/ShipporiMinchoB1-ExtraBold.ttf
curl -sSLf -o "$tmp/kufi.ttf" "https://raw.githubusercontent.com/google/fonts/main/ofl/reemkufi/ReemKufi%5Bwght%5D.ttf"
chars() {
  python3 - "$@" <<'PY'
import glob, sys
out, pats = sys.argv[1], sys.argv[2:]
chars = set()
for pat in pats:
    for f in glob.glob(pat, recursive=True):
        chars |= {c for c in open(f, encoding="utf-8").read() if ord(c) > 0x7E}
open(out, "w", encoding="utf-8").write("".join(sorted(chars)))
PY
}
chars "$tmp/site.txt" index.html "src/**/*.ts" "src/*.css"
chars "$tmp/bake.txt" index.html "src/**/*.ts" "src/*.css" "src/*.json" "bake/**/*.ts"
UI="U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+2190-2199,U+25A0-25FF,U+2605,U+266A,U+2713,U+2715"
sub() { pyftsubset "$1" --flavor=woff2 --layout-features='*' --output-file="$2" "${@:3}"; }
sub "$tmp/dot.ttf" src/fonts/dotgothic16-sub.woff2 --unicodes="U+0020-007E" --text-file="$tmp/site.txt" --layout-features=''
# On the site, the Mincho sets the headings, the narration (the line under the picture, the transcript) and つづく
sub "$tmp/min.ttf" src/fonts/mincho-800-sub.woff2 --unicodes="U+0020-007E,U+2014,U+2018-201D" --text="つづく" --layout-features=''

sub "$tmp/dot.ttf" bake/fonts/dotgothic16-bake.woff2 --unicodes="$UI,U+3000-303F,U+30FB,U+30FC" --text-file="$tmp/bake.txt"
sub "$tmp/min.ttf" bake/fonts/mincho-800-bake.woff2 --unicodes="U+0020-007E,U+00A0-00FF,U+2010-2027" --text-file="$tmp/bake.txt"
# the Arabic neon outside the window
sub "$tmp/kufi.ttf" bake/fonts/kufi-bake.woff2 --unicodes="U+0020" --text-file="$tmp/bake.txt"
rm -rf "$tmp"
ls -la src/fonts bake/fonts
