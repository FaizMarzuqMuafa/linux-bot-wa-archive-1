import { convertToStickerWebp } from '../../../services/media-bridge.js';

export default {
    name: 'sticker',
    category: 'sticker',
    commands: ['s', 'stikers', 'sst'],

    async execute(ctx) {
        const { sock, m, command, quoted, mime, qmsg, Reply } = ctx;

        const isImage = /image/i.test(mime) || m.type === 'imageMessage' || (m.quoted && m.quoted.type === 'imageMessage');
        const isVideo = /video/i.test(mime) || m.type === 'videoMessage' || (m.quoted && m.quoted.type === 'videoMessage');

        if (!isImage && !isVideo) {
            return Reply(`\`⌜ Stiker Maker ⌟\`\n> ◦ *Format :* reply foto/video dengan ${command}`);
        }

        if (isVideo) {
            const duration = (qmsg.seconds || qmsg.duration || (quoted.msg && quoted.msg.seconds) || (m.msg && m.msg.seconds) || 0);
            if (duration > 15) {
                return Reply("❌ Durasi video terlalu panjang! Maksimal durasi stiker video adalah 10 detik.");
            }
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            let mediaBuffer = null;
            if (typeof qmsg.download === 'function') {
                mediaBuffer = await qmsg.download();
            } else if (typeof quoted.download === 'function') {
                mediaBuffer = await quoted.download();
            } else if (typeof m.download === 'function') {
                mediaBuffer = await m.download();
            } else {
                mediaBuffer = await sock.downloadMediaMessage(quoted || m);
            }

            if (!mediaBuffer || mediaBuffer.length === 0) {
                throw new Error("Gagal mengunduh media dari pesan.");
            }

            let sentViaGo = false;
            try {
                const goRes = await convertToStickerWebp(mediaBuffer, {
                    packname: global.packname || 'ASTA',
                    author: global.author || global.namaOwner || 'Alfredo Philia',
                    animated: isVideo
                });
                if (goRes?.buffer) {
                    await sock.sendMessage(m.chat, { sticker: goRes.buffer }, { quoted: m });
                    sentViaGo = true;
                }
            } catch (_) {}

            if (!sentViaGo) {
                await sock.sendAsSticker(m.chat, mediaBuffer, m, { packname: global.packname, author: global.namaOwner });
            }

            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('sticker maker error:', err);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal membuat stiker: ${err.message}`);
        }
        return true;
    }
};
