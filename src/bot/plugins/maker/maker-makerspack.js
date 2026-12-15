import axios from 'axios';
import {
    extractRawArgs,
    getInputImageBuffer,
    getAvatarBuffer,
    canvasRoundedRectPath,
    assertImageBuffer,
    uploadTempImage
} from '../../../services/maker-helpers.js';
import {
    NAMA_BULAN,
    pastikanFontTersedia,
    daftarkanFont,
    gambarKalenderTahunan,
    gambarKalenderBulan
} from '../../../services/maker-kalender.js';
import { renderSpotify } from '../../../services/maker-fakespotify.js';

let createCanvas = null;
let loadImage = null;
try { ({ createCanvas, loadImage } = await import('@napi-rs/canvas').catch(() => import('canvas'))); } catch (_) {}
let sharp = null;
try { const m = await import('sharp'); sharp = m.default ?? m; } catch (_) {}

function wrapTextCanvas(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text || '').split(' ');
    let line = '';
    for (let n = 0; n < words.length; n++) {
        const testLine = line + words[n] + ' ';
        const testWidth = ctx.measureText(testLine).width;
        if (testWidth > maxWidth && n > 0) {
            ctx.fillText(line, x, y);
            line = words[n] + ' ';
            y += lineHeight;
        } else {
            line = testLine;
        }
    }
    ctx.fillText(line, x, y);
}

async function pixelArtSharp(inputBuffer, level) {
    if (!sharp) throw new Error('Modul sharp tidak tersedia.');
    const value = Math.min(Math.max(Number(level) || 12, 1), 40);
    const block = 41 - value;
    const image = sharp(inputBuffer, { limitInputPixels: false }).rotate().ensureAlpha();
    const meta = await image.metadata();
    const width = meta.width;
    const height = meta.height;
    const input = await image.raw().toBuffer();
    const output = Buffer.alloc(input.length);

    for (let y = 0; y < height; y += block) {
        for (let x = 0; x < width; x += block) {
            let r = 0, g = 0, b = 0, a = 0, count = 0;
            const maxY = Math.min(y + block, height);
            const maxX = Math.min(x + block, width);
            for (let yy = y; yy < maxY; yy++) {
                for (let xx = x; xx < maxX; xx++) {
                    const i = (yy * width + xx) * 4;
                    r += input[i];
                    g += input[i + 1];
                    b += input[i + 2];
                    a += input[i + 3];
                    count++;
                }
            }
            r = Math.round(r / count);
            g = Math.round(g / count);
            b = Math.round(b / count);
            a = Math.round(a / count);
            for (let yy = y; yy < maxY; yy++) {
                for (let xx = x; xx < maxX; xx++) {
                    const i = (yy * width + xx) * 4;
                    output[i] = r;
                    output[i + 1] = g;
                    output[i + 2] = b;
                    output[i + 3] = a;
                }
            }
        }
    }

    return sharp(output, { raw: { width, height, channels: 4 } })
        .png({ compressionLevel: 9, adaptiveFiltering: false })
        .toBuffer();
}

export default {
    name: 'asta-makers',
    category: 'maker',
    commands: [
        'musiccard', 'buatmusiccard', 'msccrd',
        'mcard', 'buatmcard', 'mcrd',
        'fakespotify', 'buatfakespotify', 'fkspfy',
        'topixel', 'buatpixel', 'tpxl',
        'darkness', 'buatdarkness', 'drknss',
        'kalender', 'buatkalender', 'klndr',
        'fakefbkomen', 'buatfakefbkomen', 'fkfbmn'
    ],

    async execute(ctx) {
        const { sock, m, command, args, Reply, usedPrefix, uploadUniversalTourl } = ctx;

        const pfx = usedPrefix || '.';
        const cmd = String(command || '').toLowerCase();
        const raw = extractRawArgs(ctx);

        try {
            // 1. MUSICCARD / MCARD (Elysia API nexray + fallback renderSpotify lokal)
            if (cmd === 'musiccard' || cmd === 'mcard') {
                const imgBuf = await getInputImageBuffer(ctx);
                if (!imgBuf) {
                    return Reply(`🎵 Kirim atau reply *gambar* dengan caption:\n> \`${pfx}${cmd} Judul Lagu | Nama Artis\`\n> Contoh: \`${pfx}${cmd} Rewrite The Stars | James Arthur\``);
                }
                if (!raw) {
                    return Reply(`🎵 Judul lagu dan artis belum diisi!\n> Format: \`${pfx}${cmd} Judul | Nama Artis\``);
                }
                const parts = raw.split('|');
                const judul = (parts[0] || 'Untitled').trim();
                const nama = (parts[1] || m.pushName || 'Unknown Artist').trim();

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

                let cardBuffer = null;
                try {
                    const imgUrl = await uploadTempImage(imgBuf, 'cover.jpg', 'image/jpeg', uploadUniversalTourl);
                    const apiUrl = `https://api.nexray.eu.cc/canvas/musiccard?judul=${encodeURIComponent(judul)}&nama=${encodeURIComponent(nama)}&image_url=${encodeURIComponent(imgUrl)}`;
                    const res = await axios.get(apiUrl, { responseType: 'arraybuffer', timeout: 30000 });
                    cardBuffer = assertImageBuffer(Buffer.from(res.data), res.headers?.['content-type'] || '');
                } catch (_) {
                    if (createCanvas) {
                        const r = await renderSpotify({ cover: imgBuf, title: judul, artist: nama, isPlaying: true });
                        cardBuffer = r.buffer;
                    }
                }

                if (!cardBuffer) throw new Error('Gagal membuat Music Card.');

                await sock.sendMessage(m.chat, {
                    image: cardBuffer,
                    caption: `🎧 *MUSIC CARD*\n> ◦ *Judul :* ${judul}\n> ◦ *Artis :* ${nama}`
                }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 2. FAKESPOTIFY (Elysia 1080x2344 Spotify Now Playing UI)
            if (cmd === 'fakespotify') {
                let cover = await getInputImageBuffer(ctx);
                let textClean = raw;
                let isPlaying = false;
                if (/\bplay$/i.test(textClean)) {
                    isPlaying = true;
                    textClean = textClean.replace(/\s*\|?\s*play$/i, '');
                }

                if (!textClean && !cover) {
                    return Reply(
                        `🎧 *FAKE SPOTIFY*\n\nKirim atau balas *gambar* (jadi cover) dengan caption:\n` +
                        `\`${pfx}fakespotify judul|artis|playlist|durasi|waktu|jam|baterai\`\n\n` +
                        `Contoh:\n\`${pfx}fakespotify Sialan|Juicy Luicy|Radio Sialan|3:45|1:20|18.21|18\`\n\n` +
                        `Tambahkan *play* di akhir untuk tampilan sedang diputar.`
                    );
                }

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const [title, artist, playlistTitle, duration, currentTime, clock, battery] = textClean.split('|').map((s) => s.trim());
                const o = { cover, isPlaying };
                if (title) o.title = title;
                if (artist) o.artist = artist;
                if (playlistTitle) o.playlistTitle = playlistTitle;
                if (duration) o.duration = duration;
                if (currentTime) o.currentTime = currentTime;
                if (clock) o.clock = clock;
                if (battery) o.battery = battery;

                const r = await renderSpotify(o);
                await sock.sendMessage(m.chat, {
                    image: r.buffer,
                    caption: `🎧 *${o.title || 'Bersenja Gurau'}* — ${o.artist || 'Raim Laode'}`
                }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 3. TOPIXEL (Elysia sharp block pixelation level 1-40)
            if (cmd === 'topixel') {
                const imgBuf = await getInputImageBuffer(ctx);
                if (!imgBuf) {
                    return Reply(`👾 *PIXEL ART MAKER*\n> Kirim atau reply foto dengan \`${pfx}topixel [level 1-40]\``);
                }
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const level = args[0] || '12';
                const outBuf = await pixelArtSharp(imgBuf, level);
                await sock.sendMessage(m.chat, {
                    image: outBuf,
                    caption: `👾 *Pixel Art* (level ${Math.min(Math.max(Number(level) || 12, 1), 40)})`
                }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 4. DARKNESS (Elysia Canvas RGB subtraction 0-255)
            if (cmd === 'darkness') {
                const amountStr = raw || '50';
                const amount = parseInt(amountStr, 10);
                if (isNaN(amount) || amount < 0 || amount > 255) {
                    return Reply('⚠️ Parameter amount harus angka antara 0 - 255.');
                }
                const imgBuf = await getInputImageBuffer(ctx);
                if (!imgBuf) {
                    return Reply(`🌑 Kirim atau balas gambar dengan caption \`${pfx}darkness ${amount}\``);
                }
                if (!createCanvas || !loadImage) return Reply('❌ Modul `canvas` tidak tersedia.');

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const img = await loadImage(imgBuf);
                const canvas = createCanvas(img.width, img.height);
                const c = canvas.getContext('2d');
                c.drawImage(img, 0, 0);
                const data = c.getImageData(0, 0, canvas.width, canvas.height);
                for (let i = 0; i < data.data.length; i += 4) {
                    data.data[i] = Math.max(0, data.data[i] - amount);
                    data.data[i + 1] = Math.max(0, data.data[i + 1] - amount);
                    data.data[i + 2] = Math.max(0, data.data[i + 2] - amount);
                }
                c.putImageData(data, 0, 0);

                const outBuf = await canvas.encode('png');
                await sock.sendMessage(m.chat, {
                    image: outBuf,
                    caption: `🌙 Efek darkness diterapkan (amount: ${amount})`
                }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 5. KALENDER (Elysia Kalender Indonesia 2026 HD)
            if (cmd === 'kalender') {
                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                await pastikanFontTersedia();
                daftarkanFont();

                const argText = raw.toLowerCase();
                let mode = 'tahunan';
                let bulanNum = null;

                if (argText) {
                    const angka = parseInt(argText, 10);
                    if (!isNaN(angka) && angka >= 1 && angka <= 12) {
                        bulanNum = angka;
                        mode = 'bulanan';
                    } else {
                        const idx = NAMA_BULAN.findIndex((b) => b.toLowerCase().startsWith(argText));
                        if (idx !== -1) {
                            bulanNum = idx + 1;
                            mode = 'bulanan';
                        } else if (!/2026|tahun/.test(argText)) {
                            return Reply(`❌ Bulan "${raw}" tidak ditemukan. Contoh: \`${pfx}kalender januari\` atau \`${pfx}kalender\`.`);
                        }
                    }
                }

                const buffer = mode === 'tahunan'
                    ? await gambarKalenderTahunan()
                    : await gambarKalenderBulan(bulanNum);

                const caption = mode === 'tahunan'
                    ? '📅 *KALENDER INDONESIA 2026*\n\nKalender lengkap tahun 2026 dengan hari libur nasional dan cuti bersama.'
                    : `📅 *KALENDER ${NAMA_BULAN[bulanNum - 1].toUpperCase()} 2026*\n\nKalender bulan ${NAMA_BULAN[bulanNum - 1]} 2026 beserta daftar hari libur.`;

                await sock.sendMessage(m.chat, { image: buffer, caption }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }

            // 6. FAKEFBKOMEN (Elysia Facebook post + comment UI)
            if (cmd === 'fakefbkomen') {
                if (!raw || !raw.includes('|')) {
                    return Reply(`⚠️ Format: \`${pfx}fakefbkomen Nama | Komentar\` *(sambil kirim/reply foto)*`);
                }
                const imgBuf = await getInputImageBuffer(ctx);
                let avBuf = imgBuf;
                if (!avBuf) avBuf = await getAvatarBuffer(sock, m.quoted?.sender || m.sender);
                if (!avBuf) return Reply(`⚠️ Harap kirim atau reply foto dengan perintah \`${pfx}fakefbkomen\``);
                if (!createCanvas || !loadImage) return Reply('❌ Modul `canvas` tidak tersedia.');

                const [nama, ...komenArr] = raw.split('|');
                const komentar = komenArr.join('|').trim();

                await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
                const avatar = await loadImage(avBuf);
                const canvas = createCanvas(1280, 780);
                const c = canvas.getContext('2d');

                c.fillStyle = '#1877f2';
                c.fillRect(0, 0, canvas.width, 60);
                c.fillStyle = '#f0f2f5';
                c.fillRect(0, 60, canvas.width, canvas.height - 60);

                const postWidth = 800;
                const postX = (canvas.width - postWidth) / 2;
                const postY = 100;

                c.fillStyle = '#fff';
                c.shadowColor = 'rgba(0,0,0,0.1)';
                c.shadowBlur = 10;
                c.shadowOffsetY = 2;
                canvasRoundedRectPath(c, postX, postY, postWidth, 600, 10);
                c.fill();
                c.shadowColor = 'transparent';

                const postHeaderY = postY + 20;
                c.save();
                c.beginPath();
                c.arc(postX + 30, postHeaderY + 20, 25, 0, Math.PI * 2);
                c.closePath();
                c.clip();
                const minSide = Math.min(avatar.width, avatar.height);
                c.drawImage(avatar, (avatar.width - minSide) / 2, (avatar.height - minSide) / 2, minSide, minSide, postX + 5, postHeaderY, 50, 50);
                c.restore();

                c.fillStyle = '#050505';
                c.font = 'bold 15px sans-serif';
                c.fillText(nama.trim(), postX + 70, postHeaderY + 25);

                c.fillStyle = '#65676b';
                c.font = '13px sans-serif';
                c.fillText('baru saja · 🌍', postX + 70, postHeaderY + 45);

                const imgX = postX + 30;
                const imgY = postHeaderY + 80;
                const imgW = postWidth - 60;
                const imgH = 300;
                c.drawImage(avatar, imgX, imgY, imgW, imgH);

                c.fillStyle = '#050505';
                c.font = '16px sans-serif';
                wrapTextCanvas(c, komentar, imgX, imgY + imgH + 40, imgW, 28);

                c.fillStyle = '#65676b';
                c.font = 'bold 15px sans-serif';
                c.fillText('👍 Suka · 💬 Komentar · ↗️ Bagikan', postX + 30, postY + 580);

                const buffer = await canvas.encode('png');
                await sock.sendMessage(m.chat, { image: buffer, caption: '💬 *Fake FB Comment*' }, { quoted: m });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return true;
            }
        } catch (err) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal memproses \`${pfx}${cmd}\`: ${err?.message || err}`);
        }
        return true;
    }
};
