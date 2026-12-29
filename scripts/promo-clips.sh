#!/bin/sh
# Tanıtım filmlerinin (promo, promo-tr) içinde oynayan klipleri üretir: out/ içindeki render'lardan,
# yalnızca anahtar karelerden oluşan küçük kopyalar (kare kare aramak hızlı ve kesin olsun diye).
# Önce filmleri render edin (npm run render <id>), sonra: sh scripts/promo-clips.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p public/promo
clip() { # ad, başlangıç sn, süre sn, ölçek
  [ -f "out/$1.mp4" ] || { echo "eksik: out/$1.mp4 (npm run render $1)"; return; }
  ffmpeg -v error -y -ss "$2" -t "$3" -i "out/$1.mp4" -an -vf "scale=$4,fps=30" -c:v libx264 -preset fast -crf 18 -g 1 -pix_fmt yuv420p -movflags +faststart "public/promo/$1.mp4"
  echo "✔ public/promo/$1.mp4"
}
W=1920:1080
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
clip product-launch-square 1 14 1080:1080
clip reel 1 14 1080:1920
clip sale 1 10 1080:1080
clip product-launch-reel 1 14 1080:1920
clip app-promo 1 12 1080:1920
# İngilizce tanıtım (promo) için ek klipler
clip forest-friends 0 23 $W
clip midnight-snack 0 22 $W
clip the-guest 0 28 $W
clip come-in 0 27 $W
clip asli 0 13.5 $W
clip cold-pour 0 19 $W
clip flask 0 8 $W
clip website-launch 0 23.5 $W
clip open-water 0 15 $W
clip orbital-dawn 0 16 $W
clip deep-forest 0 18 $W
for n in ada omar mei lena; do clip welcome-$n 0 6.8 $W; done
clip snowflake 0 31 $W
clip apple-thief 0 24 $W
