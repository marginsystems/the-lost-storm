#!/bin/bash
set -euo pipefail

painted="$1"
scene="$2"
mkdir -p "$scene"

colour() {
  cwebp -quiet -m 6 -sharp_yuv -q "$2" "$painted/$1.png" -o "$scene/$1.webp"
}

exact() {
  cwebp -quiet -m 6 -lossless -exact "$painted/$1.png" -o "$scene/$1.webp"
}

cut() {
  cwebp -quiet -m 6 -q "$2" -alpha_q 92 -exact "$painted/$1.png" -o "$scene/$1.webp"
}

hint() {
  printf "url('data:image/webp;base64,%s')" "$(base64 -i "$painted/$1-hint.webp" | tr -d '\n')"
}

colour wide 77
colour tall 77
colour wide-shares 70
colour tall-shares 70
colour doors 80
colour relief 60
colour passage 78
colour sky 88
exact wide-depth
exact tall-depth
cut bars 84
cut far 86
cut posts 84

for shape in wide tall; do
  cwebp -quiet -m 6 -q 60 "$painted/$shape-hint.png" -o "$painted/$shape-hint.webp"
done
{
  printf '.gate-poster {\n  background-image: %s;\n}\n\n' "$(hint wide)"
  printf '@media (max-aspect-ratio: 7/10) {\n  .gate-poster {\n    background-image: %s;\n  }\n}\n' "$(hint tall)"
} > "$scene/../gate-hint.css"
ls -l "$scene"
