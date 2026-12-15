import { removeBackground } from '../../../services/ai-bridge.js';
import { convertToStickerWebp } from '../../../services/media-bridge.js';

export default {
    name: 'sbg',
    category: 'sticker',
    commands: ['sbg', 'stikernobg', 'snbg'],

    async execute(ctx) {
        const { sock, m, command, quoted, mime, qmsg, Reply } = ctx;

        const isImage = /image/i.test(mime) || m.type === 'imageMessage' || (m.quoted && m.quoted.type === 'imageMessage');
        if (!isImage) {
            return Reply(`\`⌜ Stiker Auto No-BG ⌟\`\n> ◦ *Format :* reply/kirim foto dengan *${command}*`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            let mediaBuffer = null;
            if (typeof qmsg?.download === 'function') mediaBuffer = await qmsg.download();
            else if (typeof quoted?.download === 'function') mediaBuffer = await quoted.download();
            else if (typeof m.download === 'function') mediaBuffer = await m.download();
            else mediaBuffer = await sock.downloadMediaMessage(quoted || m);

            if (!mediaBuffer || mediaBuffer.length === 0) throw new Error('Gagal mengunduh gambar.');

            const noBgPng = await removeBackground(mediaBuffer);
            let sent = false;
            try {
                const goRes = await convertToStickerWebp(noBgPng, {
                    packname: global.packname || 'ASTA',
                    author: global.author || global.namaOwner || 'Alfredo Philia',
                    animated: false
                });
                if (goRes?.buffer) {
                    await sock.sendMessage(m.chat, { sticker: goRes.buffer }, { quoted: m });
                    sent = true;
                }
            } catch (_) {}

            if (!sent) {
                await sock.sendAsSticker(m.chat, noBgPng, m, { packname: global.packname, author: global.namaOwner });
            }

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('SBG Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal membuat stiker tanpa background: ${err?.message || err}`);
        }
        return true;
    }
};
