#!/bin/sh
# Tanıtım filminin (promo-tr) içinde oynayan klipleri üretir: out/ içindeki render'lardan,
# yalnızca anahtar karelerden oluşan küçük kopyalar (kare kare aramak hızlı ve kesin olsun diye).
# Önce filmleri render edin (npm run render <id>), sonra: sh scripts/promo-clips.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p public/promo
clip() { # ad, başlangıç sn, süre sn, ölçek
  [ -f "out/$1.mp4" ] || { echo "eksik: out/$1.mp4 (npm run render $1)"; return; }
  ffmpeg -v error -y -ss "$2" -t "$3" -i "out/$1.mp4" -an -vf "scale=$4,fps=30" -c:v libx264 -preset fast -crf 23 -g 1 -pix_fmt yuv420p -movflags +faststart "public/promo/$1.mp4"
  echo "✔ public/promo/$1.mp4"
}
W=960:540
clip catch 0 24.3 $W
clip catch-starry 0 24.3 $W
clip first-hello 3 20 $W
clip new-friend 4 20 $W
clip the-gift 6 16 $W
clip moonlight 4 20 $W
clip little-bot 6 20 $W
clip showreel 4 20 $W
clip starry-night 2 18 $W
clip great-wave 3 16 $W
clip golden-tree 3 16 $W
clip first-light 4 19 $W
clip fox-run 1 18 $W
clip after-dark 3 18 $W
clip littlest-tokyo 1 14 $W
clip robot-and-fox 5 14 $W
clip product-launch 1 14 $W
clip product-launch-square 1 14 720:720
clip reel 1 14 540:960
clip sale 1 10 720:720
clip product-launch-reel 1 14 540:960
clip app-promo 1 12 540:960
