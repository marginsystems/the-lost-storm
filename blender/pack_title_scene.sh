#!/bin/bash
set -euo pipefail

painted="$1"
scene="$2"
gate="$(cd "$(dirname "$0")/../src/title-gate" && pwd)"
mkdir -p "$scene"

for asset in sky.webp sky.json; do
  if [[ ! -e "$scene/$asset" ]]; then
    cp "$gate/scene/$asset" "$scene/$asset"
  elif ! cmp -s "$gate/scene/$asset" "$scene/$asset"; then
    printf 'Refusing to replace %s with a different title sky\n' "$scene/$asset" >&2
    exit 1
  fi
done

colour() {
  cwebp -quiet -m 6 -sharp_yuv -q "$2" "$painted/$1.png" -o "$scene/$1.webp"
}

exact() {
  cwebp -quiet -m 6 -lossless -exact "$painted/$1.png" -o "$scene/$1.webp"
}

cut() {
  cwebp -quiet -m 6 -q "$2" -alpha_q 92 -exact "$painted/$1.png" -o "$scene/$1.webp"
}

preview() {
  cwebp -quiet -m 6 -sharp_yuv -resize "$3" "$4" -q "$5" "$painted/$1.png" -o "$painted/$1-$2.webp"
}

sheet() {
  local wide tall css
  wide="$(base64 < "$painted/wide-$1.webp" | tr -d '\n')"
  tall="$(base64 < "$painted/tall-$1.webp" | tr -d '\n')"
  css="$(awk -v wide="$wide" -v tall="$tall" '
    { count += sub(/base64,[[:alnum:]+\/=]+/, "base64," (count ? tall : wide)); print }
    END { if (count != 2) exit 1 }
  ' "$gate/gate-$1.css")"
  printf '%s\n' "$css" > "$scene/../gate-$1.css"
}

colour wide 83
colour tall 83
colour wide-shares 70
colour tall-shares 70
colour doors 80
colour relief 60
colour passage 78
exact wide-depth
exact tall-depth
cut bars 84
cut far 86
cut posts 84

preview wide hint 112 63 68
preview tall hint 64 138 60
preview wide soft 400 225 28
preview tall soft 200 433 27
sheet hint
sheet soft
ls -l "$scene"
