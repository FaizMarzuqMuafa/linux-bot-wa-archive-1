import stickerAudio from '../../../services/sticker-audio.js';
import { formatCard, toMono, toBoldSans, toSmallCaps } from '../../../utils/formatter.js';

export default {
    name: 'saudio',
    category: 'sticker',
    commands: ['saudio', 'stikersaudio', 'saud'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, botCtx, prefixMgr, usedPrefix } = ctx;

        const pfx = prefixMgr ? prefixMgr.getDisplayPrefix(global.db?.settings) : usedPrefix;
        const rawText = (text || '').trim();
        const rawArg = rawText.toLowerCase();

        if (/^(reset|del|hapus|cancel|batal)$/.test(rawArg)) {
            stickerAudio.clearSession(m.sender);
            return Reply('🗑️ Sesi Sticker Audio dibatalkan.');
        }

        const staticOnly = /\b(static|statis|foto|img|diam|frame)\b/i.test(rawText);
        const identity = botCtx && typeof botCtx.getBotIdentity === 'function' ? botCtx.getBotIdentity(sock) : {};
        let packname = identity.packname || global.packname || global.botname || 'ASTA';
        let author = identity.author || global.author || identity.namaOwner || global.namaOwner || global.author || 'Alfredo Philia';

        // Opsional custom WM: .saudio pack|author (atau .saudio foto pack|author)
        const wmCandidate = rawText.replace(/\b(static|statis|foto|img|diam|frame)\b/gi, '').trim();
        if (wmCandidate && wmCandidate.includes('|')) {
            const parts = wmCandidate.split('|');
            if (parts[0].trim()) packname = parts[0].trim();
            if (parts[1].trim()) author = parts[1].trim();
        }

        const helpText = formatCard({
            icon: '🎵',
            title: 'STICKER AUDIO (ANDROID & iOS)',
            body:
                `${toSmallCaps('gabungkan video ber-audio atau gambar/stiker + audio menjadi sticker audio ber-watermark')}\n\n` +
                `*${toBoldSans('Mode Video Langsung (1 Langkah)')}*\n` +
                `◦ Kirim / reply *video yang ada audionya* dengan ${toMono(`${pfx}saudio`)}\n` +
                `◦ Tambah ${toMono('foto')} (${toMono(`${pfx}saudio foto`)}) jika ingin visual diam (tetap bunyi di iOS & Android)\n` +
                `◦ Custom WM: ${toMono(`${pfx}saudio pack|author`)}\n\n` +
                `*${toBoldSans('Mode Sekali Tembak (2 Media)')}*\n` +
                `◦ Reply audio/VN + kirim gambar/stiker/video dengan ${toMono(`${pfx}saudio`)}\n` +
                `◦ Reply gambar/stiker + kirim audio/video dengan ${toMono(`${pfx}saudio`)}\n\n` +
                `*${toBoldSans('Mode 2 Langkah')}*\n` +
                `◦ 1. Kirim / reply gambar/stiker dengan ${toMono(`${pfx}saudio`)}\n` +
                `◦ 2. Kirim / reply audio/VN dengan ${toMono(`${pfx}saudio`)}`,
            footer: `WM otomatis: ${packname} • ${pfx}saudio reset untuk batal`
        });

        const quotedRaw = stickerAudio.getQuotedRawMessage(m);
        const [qMedia, curMedia] = await Promise.all([
            stickerAudio.extractMediaFromRawMessage(quotedRaw).catch(() => null),
            stickerAudio.extractMediaFromRawMessage(m.message).catch(() => null)
        ]);

        let audioBuf = null;
        let visualBuf = null;
        let videoMedia = null;
        for (const item of [qMedia, curMedia]) {
            if (!item) continue;
            if (item.kind === 'audio' && !audioBuf) audioBuf = item.buf;
            else if (item.kind === 'visual' && !visualBuf) visualBuf = item.buf;
            else if (item.kind === 'video' && !videoMedia) videoMedia = item;
        }

        let videoNoAudioNotice = false;
        if (videoMedia) {
            if (videoMedia.seconds > 120) {
                return Reply('❌ Durasi video terlalu panjang! Maksimal *120 detik (2 menit)* untuk Sticker Audio.');
            }
            await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
            try {
                const extracted = await stickerAudio.extractFromVideo(videoMedia.buf, {
                    staticOnly,
                    maxDuration: 8,
                    maxAudioDuration: 120
                });
                if (!visualBuf && extracted.visualBuf) {
                    visualBuf = extracted.visualBuf;
                }
                if (!audioBuf && extracted.hasAudio) {
                    audioBuf = extracted.audioBuf;
                } else if (!audioBuf && !extracted.hasAudio) {
                    videoNoAudioNotice = true;
                }
            } catch (vErr) {
                console.error('saudio video extract error:', vErr?.message || vErr);
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Gagal memproses video untuk Sticker Audio:\n${String(vErr?.message || vErr).slice(0, 260)}`);
            }
        }

        const saved = stickerAudio.getSession(m.sender) || { audioBuf: null, visualBuf: null };
        if (audioBuf) saved.audioBuf = audioBuf;
        if (visualBuf) saved.visualBuf = visualBuf;

        if (saved.audioBuf && saved.visualBuf) {
            stickerAudio.clearSession(m.sender);
            await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
            try {
                await stickerAudio.sendStickerAudio(sock, m.chat, saved.audioBuf, saved.visualBuf, {
                    packname,
                    author,
                    maxAudioDuration: 120
                });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            } catch (err) {
                console.error('saudio error:', err?.message || err);
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Gagal membuat Sticker Audio:\n${String(err?.message || err).slice(0, 300)}`);
            }
            return true;
        }

        if (saved.audioBuf || saved.visualBuf) {
            stickerAudio.setSession(m.sender, saved);
            if (videoNoAudioNotice && saved.visualBuf) {
                return Reply(`⚠️ Video tersebut tidak memiliki track audio.\nVisual stiker dari video sudah disimpan — sekarang kirim atau reply *audio/VN* dengan *${pfx}saudio*.\n⏳ Sesi berlaku 5 menit.`);
            }
            if (saved.audioBuf) {
                return Reply(`✅ Audio tersimpan.\nSekarang kirim atau reply *gambar/stiker/video* dengan *${pfx}saudio*.\n⏳ Sesi berlaku 5 menit.`);
            }
            return Reply(`✅ Gambar/stiker tersimpan.\nSekarang kirim atau reply *audio/VN* dengan *${pfx}saudio*.\n⏳ Sesi berlaku 5 menit.`);
        }

        return Reply(helpText);
    }
};
