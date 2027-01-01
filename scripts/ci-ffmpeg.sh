#!/bin/bash
# CI (Ubuntu): ffmpeg'i kurar. Önce önbellekteki paketlerden (ağ gerekmez); olmazsa apt ile, ikinci denemeden başlayarak Ubuntu'nun ana sunucusundan.
# Paket sunucusu dört denemede de yanıt vermeyince testler ffmpeg'siz başlıyor ve kodla ilgisi olmayan hatalar veriyordu.
debs=${1:-$HOME/ffmpeg-debs}; mkdir -p "$debs"
have() { command -v ffmpeg > /dev/null && command -v ffprobe > /dev/null && ffmpeg -version > /dev/null 2>&1; }
done_() { ffmpeg -version | head -1; exit 0; }
have && done_
if ls "$debs"/*.deb > /dev/null 2>&1; then
  echo "installing ffmpeg from $(ls "$debs"/*.deb | wc -l) cached packages"
  sudo DEBIAN_FRONTEND=noninteractive dpkg -i "$debs"/*.deb > /tmp/dpkg.log 2>&1 && have && done_
  tail -5 /tmp/dpkg.log; echo "the cached packages do not fit this image; using apt"; sudo DEBIAN_FRONTEND=noninteractive apt-get -y --fix-broken --no-download install > /dev/null 2>&1; rm -f "$debs"/*.deb
fi
apt() { sudo timeout -k 5 "$1" env DEBIAN_FRONTEND=noninteractive apt-get -q -o Acquire::Retries=2 -o Acquire::http::Timeout=15 -o Acquire::ForceIPv4=true "${@:2}"; }
for i in 1 2 3 4; do
  if [ "$i" = 2 ]; then echo "switching to archive.ubuntu.com"; sudo sed -i -E 's#(https?://)?azure\.archive\.ubuntu\.com/ubuntu/?#http://archive.ubuntu.com/ubuntu/#; s#mirror\+file:[^ ]*#http://archive.ubuntu.com/ubuntu/#' /etc/apt/sources.list /etc/apt/sources.list.d/*.sources /etc/apt/sources.list.d/*.list 2> /dev/null; fi
  # İnen paketler denemeler arasında durur: yarıda kesilen indirme baştan başlamaz.
  apt 60 update | tail -2; apt 120 install -y --no-install-recommends --download-only ffmpeg | tail -2
  apt 90 install -y --no-install-recommends ffmpeg | tail -2
  if have; then cp /var/cache/apt/archives/*.deb "$debs"/ 2> /dev/null; done_; fi
  echo "attempt $i did not install ffmpeg"; sleep 5
done
echo "::error::ffmpeg could not be installed: the Ubuntu package servers did not answer. This is not a fault in the code; run the job again."; exit 1
