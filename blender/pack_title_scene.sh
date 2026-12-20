#!/bin/sh
set -eu
FROM="$1"
TO="$2"
ffmpeg -v error -y -i "$FROM/scene.png" -vf "crop=iw*0.42:ih" -frames:v 1 "$FROM/scene-tall.png"
ffmpeg -v error -y -i "$FROM/leaves.png" -vf "crop=iw*7.5/17.6:ih*6.3/9.9:(iw-ow)/2:ih*1.9/9.9" -frames:v 1 "$FROM/leaves-crop.png"
cwebp -quiet -q 80 -m 6 -sharp_yuv "$FROM/scene.png" -o "$TO/scene.webp"
cwebp -quiet -q 78 -m 6 -sharp_yuv "$FROM/scene-tall.png" -o "$TO/scene-tall.webp"
cwebp -quiet -q 80 -alpha_q 92 -m 6 -sharp_yuv "$FROM/leaves-crop.png" -o "$TO/leaves.webp"
cwebp -quiet -q 60 -alpha_q 70 -m 6 "$FROM/mist.png" -o "$TO/mist.webp"
ffmpeg -v error -y -i "$FROM/stones.png" -vf "lutrgb=r=0:g=0:b=0" -frames:v 1 "$FROM/stones-flat.png"
cwebp -quiet -q 0 -alpha_q 90 -m 6 "$FROM/stones-flat.png" -o "$TO/stones.webp"
