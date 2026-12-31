#!/bin/sh
# Tanıtım filmlerinin (promo, promo-tr) içinde oynayan klipleri üretir: out/ içindeki render'lardan,
# yalnızca anahtar karelerden oluşan küçük kopyalar (kare kare aramak hızlı ve kesin olsun diye).
# Önce filmleri render edin (npm run render <id>), sonra: sh scripts/promo-clips.sh
#
# 4K tanıtım için: sh scripts/promo-clips.sh 4k   (sonra: npm run render promo -- --scale 2)
#   1080p klipler olduğu gibi kalır; yalnızca kadrajı dolduran çekimlerin kare aralıkları (aşağıdaki `big` satırları) filmden
#   3840×2160 çizilir (out/4k/<ad>.<ilk>-<son>.mp4; sayılar filmin kareleri, varsa yeniden çizilmez) ve klip başına tek dosyada art arda dizilir:
#   public/promo/4k/<ad>.mp4, hangi kareleri tuttuğu public/promo/4k/clips.json içinde. Kompozisyon büyüttüğü karede bu dosyaya,
#   dosyada olmayan karede 1080p klibe bakar; kurgu değişip aralıklar eskirse eksik olanları render sırasında `big …` satırları olarak yazar.
#   Yalnız bazı klipler: sh scripts/promo-clips.sh 4k snowflake asli   (clips.json her seferinde var olan bütün 4K kliplerden yazılır)
#   Bir film değiştiyse out/4k içindeki parçalarını silin. CRF4K=20 daha küçük dosya verir (klipler bütünüyle belleğe alınır).
#
# Temiz görüntü: CLEAN listesindeki filmlerin kendi altyazısı tanıtımın altyazısının altında görünmesin diye bu klipler altyazısız
#   render'dan kesilir (render --subtitles off). 1080p klip out/clean/<ad>.mp4 dosyasından gelir (yoksa burada render edilir), 4K parçaları
#   aynı seçenekle çizilir (out/4k/<ad>.clean.<ilk>-<son>.mp4). Kurulu vithree bu seçeneği tanımıyorsa klipler altyazılı kalır ve bu söylenir.
set -e
cd "$(dirname "$0")/.."
MODE=${1:-1080}
[ "$MODE" = 4k ] && shift
ONLY="$*"
mkdir -p public/promo
CLEAN="snowflake apple-thief come-in midnight-snack the-guest starry-night great-wave golden-tree"
NOSUBS=""
if node cli/vithree.js render --help 2>/dev/null | grep -q -- '--subtitles'; then NOSUBS="--subtitles off"; else echo "▸ render --subtitles off yok: CLEAN klipleri altyazılı kalır"; fi
clean() { [ -n "$NOSUBS" ] && case " $CLEAN " in *" $1 "*) true ;; *) false ;; esac; }
clip() { # ad, başlangıç sn (tam sayı), süre sn, ölçek
  eval "START_$(echo "$1" | tr - _)=$2"   # 4K parçaları aynı başlangıçtan sayılır: tek kaynak bu satırlar
  [ "$MODE" = 4k ] && return 0
  src="out/$1.mp4"
  if clean "$1"; then
    src="out/clean/$1.mp4"
    [ -f "$src" ] || node cli/vithree.js render "$1" $NOSUBS --out "$src"
  fi
  [ -f "$src" ] || { echo "eksik: $src (npm run render $1)"; return; }
  ffmpeg -v error -y -ss "$2" -t "$3" -i "$src" -an -vf "scale=$4,fps=30" -c:v libx264 -preset fast -crf 18 -g 1 -pix_fmt yuv420p -movflags +faststart "public/promo/$1.mp4"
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
clip midnight-snack 0 24.6 $W
clip the-guest 0 28 $W
clip come-in 0 27.6 $W
clip asli 0 13.5 $W
clip cold-pour 0 19 $W
clip flask 0 8 $W
clip website-launch 0 23.5 $W
clip open-water 0 15 $W
clip orbital-dawn 0 16 $W
clip deep-forest 0 18 $W
for n in ada omar mei lena; do clip welcome-$n 0 6.8 $W; done
clip snowflake 0 31.2 $W
clip apple-thief 0 24 $W

# ---- 4K: kadrajı dolduran çekimler. Sayılar yukarıdaki klibin kareleridir (30 fps, uçlar dahil); ad yukarıda geçmeli. ----
LIST=""
big() { # ad, kare aralıkları…
  [ "$MODE" = 4k ] || return 0
  n=$1; shift
  eval "s=\${START_$(echo "$n" | tr - _)}"
  [ -n "$s" ] || { echo "✖ big $n: yukarıda böyle bir klip yok"; exit 1; }
  ins=""; chain=""; i=0; parts=""; total=0; tag=""; opt=""
  if clean "$n"; then tag="clean."; opt="$NOSUBS"; fi
  for r in "$@"; do
    a=${r%-*}; b=${r#*-}; A=$((s * 30 + a)); B=$((s * 30 + b)); f="out/4k/$n.$tag$A-$B.mp4"
    ins="$ins -i $f"; chain="$chain[$i:v]"; i=$((i + 1)); parts="$parts${parts:+, }[$a, $b]"; total=$((total + b - a + 1))
  done
  if [ -z "$ONLY" ] || case " $ONLY " in *" $n "*) true ;; *) false ;; esac; then
    for r in "$@"; do
      a=${r%-*}; b=${r#*-}; A=$((s * 30 + a)); B=$((s * 30 + b)); f="out/4k/$n.$tag$A-$B.mp4"
      [ -f "$f" ] || node cli/vithree.js render "$n" --scale 2 --frames "$A-$B" --crf 12 $opt --out "$f"
    done
    ffmpeg -v error -y $ins -filter_complex "${chain}concat=n=$i:v=1:a=0,scale=3840:2160,setpts=N/30/TB[v]" -map "[v]" -an -fps_mode passthrough -c:v libx264 -preset fast -crf "${CRF4K:-18}" -g 1 -pix_fmt yuv420p -movflags +faststart "public/promo/4k/$n.mp4"
    got=$(ffprobe -v error -count_packets -select_streams v:0 -show_entries stream=nb_read_packets -of csv=p=0 "public/promo/4k/$n.mp4")
    [ "$got" = "$total" ] || { echo "✖ public/promo/4k/$n.mp4: $got kare, aralıklar $total ediyor (film daha mı kısa?)"; rm -f "public/promo/4k/$n.mp4"; exit 1; }
    echo "✔ public/promo/4k/$n.mp4  ($total kare)"
  fi
  [ -f "public/promo/4k/$n.mp4" ] && LIST="$LIST${LIST:+,}
    \"$n\": { \"file\": \"$n.mp4\", \"parts\": [$parts] }"
  return 0
}
[ "$MODE" = 4k ] && mkdir -p public/promo/4k out/4k
big after-dark 132-211
big snowflake 256-312 411-448 705-774
big asli 48-113 162-191
big orbital-dawn 90-226
big apple-thief 219-239 642-682
big open-water 120-171
big the-guest 27-70 126-136 663-677 771-823
big come-in 199-223 745-791
big midnight-snack 429-471 491-532
big starry-night 192-216
big great-wave 126-147
big golden-tree 240-277
big deep-forest 90-134
big first-light 75-101 150-161
big product-launch 36-70
big cold-pour 30-39
big website-launch 108-220
if [ "$MODE" = 4k ]; then
  printf '{\n  "fps": 30,\n  "clips": {%s\n  }\n}\n' "$LIST" > public/promo/4k/clips.json
  echo "✔ public/promo/4k/clips.json"
  du -ch public/promo/4k/*.mp4 | tail -1
fi
