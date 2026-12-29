#!/bin/bash
# Install Furina hemat RAM: dicicil per kelompok kecil, tiap kelompok
# proses npm sendiri-sendiri supaya puncak RAM < 400 MB.
# Disk kepakai lebih besar (cache + folder sementara), itu disengaja.
set -e
cd "$(dirname "$0")"
export NODE_OPTIONS=--max-old-space-size=160
export PUPPETEER_SKIP_DOWNLOAD=true
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
mkdir -p node_modules .install-tmp
echo "== Kelompok 1/12 =="
mkdir -p .install-tmp/b1 && cd .install-tmp/b1
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "@adiwajshing/keyed-db@^0.2.4" "@ffmpeg-installer/ffmpeg@^1.1.0" "@google/generative-ai@^0.24.0" "@hapi/boom@^10.0.1" "@kyzzknz/femboy-canvas@^1.0.0" "@napi-rs/canvas@^1.2.1" "anime-wallpaper@^1.0.2" "api-dylux@^1.8.5"
cd ../..
cp -rn .install-tmp/b1/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b1
echo "== Kelompok 2/12 =="
mkdir -p .install-tmp/b2 && cd .install-tmp/b2
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "archiver@^7.0.1" "atob@2.1.2" "awesome-phonenumber@^5.9.0" "axios@^0.24.0" "axios-cookiejar-support@^2.0.1" "bycf@latest" "canvafy@latest" "canvas@3.1.2"
cd ../..
cp -rn .install-tmp/b2/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b2
echo "== Kelompok 3/12 =="
mkdir -p .install-tmp/b3 && cd .install-tmp/b3
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "cfonts@^3.3.0" "chalk@4.1.2" "cheerio@^1.0.0-rc.10" "cloudscraper@^4.6.0" "colors@^1.4.0" "cookie@^0.5.0" "crypto-js@^4.2.0" "dhn-api@^1.1.3"
cd ../..
cp -rn .install-tmp/b3/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b3
echo "== Kelompok 4/12 =="
mkdir -p .install-tmp/b4 && cd .install-tmp/b4
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "didyoumean@^1.2.2" "emoji-api@^1.0.2" "fake-useragent@^1.0.1" "ffmpeg-static@^5.2.0" "figlet@^1.5.0" "file-type@^16.5.3" "fluent-ffmpeg@^2.1.3" "form-data@^4.0.0"
cd ../..
cp -rn .install-tmp/b4/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b4
echo "== Kelompok 5/12 =="
mkdir -p .install-tmp/b5 && cd .install-tmp/b5
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "fs-extra@^10.0.0" "g-i-s@^2.1.6" "genshin-api@^2.1.0" "google-it@^1.6.2" "google-tts-api@^2.0.2" "got@^11.8.3" "human-readable@^0.2.1" "javascript-obfuscator@latest"
cd ../..
cp -rn .install-tmp/b5/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b5
echo "== Kelompok 6/12 =="
mkdir -p .install-tmp/b6 && cd .install-tmp/b6
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "jimp@^0.22.12" "jsdom@^26.1.0" "libphonenumber-js@^1.10.20" "lodash@^4.17.21" "mal-scraper@^2.11.4" "mathjs@^11.3.0" "megajs@^1.3.7" "mime-types@^2.1.35"
cd ../..
cp -rn .install-tmp/b6/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b6
echo "== Kelompok 7/12 =="
mkdir -p .install-tmp/b7 && cd .install-tmp/b7
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "miniget@^4.2.2" "moment-timezone@^0.5.34" "mongoose@^6.2.1" "ms@^2.1.3" "mumaker@^1.0.0" "node-cache@^5.1.2" "node-cron@^3.0.0" "node-fetch@^2.6.1"
cd ../..
cp -rn .install-tmp/b7/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b7
echo "== Kelompok 8/12 =="
mkdir -p .install-tmp/b8 && cd .install-tmp/b8
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "node-id3@^0.2.3" "node-webpmux@^3.1.0" "node-youtube-music@^0.8.3" "object-query-string@^1.2.0" "parse-ms@^2.1.0" "performance-now@^2.1.0" "pino@^7.0.5" "qrcode@^1.5.0"
cd ../..
cp -rn .install-tmp/b8/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b8
echo "== Kelompok 9/12 =="
mkdir -p .install-tmp/b9 && cd .install-tmp/b9
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "qrcode-reader@^1.0.4" "qrcode-terminal@^0.12.0" "qs@^6.11.0" "request@^2.88.2" "rimraf@^3.0.2" "scrape-primbon@^1.1.0" "sharp@0.34.1" "similarity@^1.2.1"
cd ../..
cp -rn .install-tmp/b9/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b9
echo "== Kelompok 10/12 =="
mkdir -p .install-tmp/b10 && cd .install-tmp/b10
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "socket.io-client@^4.7.5" "spinnies@^0.5.1" "ssh2@^1.15.0" "syntax-error@*" "tough-cookie@^4.1.3" "translate-google-api@latest" "twemoji@^14.0.2" "undici@^6.21.0"
cd ../..
cp -rn .install-tmp/b10/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b10
echo "== Kelompok 11/12 =="
mkdir -p .install-tmp/b11 && cd .install-tmp/b11
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "uuid@^11.1.0" "wa-sticker-formatter@4.4.4" "ws@^8.18.0" "yargs@^17.2.1" "youtube-yts@^2.0.0" "yt-search@latest" "ytdl-core@latest" "ytmusic-api@^5.3.1"
cd ../..
cp -rn .install-tmp/b11/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b11
echo "== Kelompok 12/12 =="
mkdir -p .install-tmp/b12 && cd .install-tmp/b12
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "zencf@^1.2.3"
cd ../..
cp -rn .install-tmp/b12/node_modules/. node_modules/ 2>/dev/null || true
rm -rf .install-tmp/b12
echo "== cantarelllaa (kelompok sendiri biar dependency-nya ikut) =="
mkdir -p .install-tmp/canta && cd .install-tmp/canta
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error ../../cantarelllaa-1.2.2.tgz
cd ../..
cp -rn .install-tmp/canta/node_modules/. node_modules/ 2>/dev/null || true
# Versi dependency cantarelllaa yang beda dari punya Furina: paksa nested
mkdir -p node_modules/cantarelllaa/node_modules/@hapi
for d in axios pino uuid chalk; do
  [ -d ".install-tmp/canta/node_modules/$d" ] && cp -r ".install-tmp/canta/node_modules/$d" "node_modules/cantarelllaa/node_modules/$d"
done
[ -d .install-tmp/canta/node_modules/@hapi/boom ] && cp -r .install-tmp/canta/node_modules/@hapi/boom node_modules/cantarelllaa/node_modules/@hapi/boom
rm -rf .install-tmp/canta
echo "== Perbaiki konflik versi (parse5 buat jsdom, env-paths buat ffmpeg-static) =="
mkdir -p .install-tmp/fix && cd .install-tmp/fix
[ -f package.json ] || npm init -y >/dev/null 2>&1
npm install --ignore-scripts --legacy-peer-deps --maxsockets=1 --no-audit --no-fund --loglevel=error "parse5@6.0.1" "env-paths@2.2.1"
cd ../..
mkdir -p node_modules/jsdom/node_modules node_modules/ffmpeg-static/node_modules
cp -r .install-tmp/fix/node_modules/parse5 node_modules/jsdom/node_modules/parse5
cp -r .install-tmp/fix/node_modules/env-paths node_modules/ffmpeg-static/node_modules/env-paths
if [ -d node_modules/emoji-api/node_modules/jsdom ]; then
  mkdir -p node_modules/emoji-api/node_modules/jsdom/node_modules
  cp -r .install-tmp/fix/node_modules/parse5 node_modules/emoji-api/node_modules/jsdom/node_modules/parse5
fi
rm -rf .install-tmp/fix
# Buang salinan bersarang sharp/canvas/chalk versi lama, pakai yang utama
find node_modules -mindepth 3 -type d \( -path "*/node_modules/sharp" -o -path "*/node_modules/canvas" -o -path "*/node_modules/chalk" \) -prune -exec rm -rf {} + 2>/dev/null || true
echo "== Binary canvas =="
npm rebuild canvas --loglevel=error || echo "canvas gagal rebuild, fitur canvas nonaktif tapi bot tetap jalan"
echo "== Binary ffmpeg =="
node node_modules/ffmpeg-static/install.js || echo "ffmpeg-static gagal download, fallback @ffmpeg-installer"
rm -rf .install-tmp
echo "SELESAI. Jalankan bot: npm start"
