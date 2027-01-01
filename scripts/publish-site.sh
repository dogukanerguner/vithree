#!/bin/bash
# Sitenin medyasını yeniler ve siteyi yayımlar. Kullanım: bash scripts/publish-site.sh [medya klasörü]
# Klasör verilirse içindekiler (media/ içine girecek dosyalar) "site-media" sürümüne yüklenir; verilmezse yalnız sayfa yeniden yayımlanır. gh oturumu ister.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ $# -gt 0 ]; then
  dir=$(cd "$1" && pwd); tmp=$(mktemp -d)
  mkdir "$tmp/media"; cp "$dir"/* "$tmp/media/"
  COPYFILE_DISABLE=1 tar -cf "$tmp/site-media.tar" -C "$tmp" media
  gh release view site-media > /dev/null 2>&1 || gh release create site-media --prerelease --latest=false --title "Site media" \
    --notes "The videos and pictures of https://dogukanerguner.github.io/vithree/. Not a version of vithree."
  gh release upload site-media "$tmp/site-media.tar" --clobber
  rm -r "$tmp"
fi
gh workflow run site.yml --ref main
