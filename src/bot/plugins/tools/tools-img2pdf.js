import { imageToPdfLocal } from '../../../services/ai-bridge.js';

export default {
    name: 'img2pdf',
    category: 'tools',
    commands: ['img2pdf', 'fotokepdf', 'i2pdf'],

    async execute(ctx) {
        const { sock, m, quoted, qmsg, mime, command, Reply } = ctx;
        const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
        const isImage = /image/i.test(mime) || /image/i.test(targetType);

        if (!isImage) {
            return Reply(`\`⌜ Gambar ke PDF (Lokal) ⌟\`\n> ◦ *Format :* reply/kirim foto dengan *${command}*`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            let imgBuffer = null;
            if (typeof qmsg?.download === 'function') {
                imgBuffer = await qmsg.download();
            } else if (m.quoted && typeof m.quoted.download === 'function') {
                imgBuffer = await m.quoted.download();
            } else if (quoted && typeof quoted.download === 'function') {
                imgBuffer = await quoted.download();
            } else if (typeof m.download === 'function') {
                imgBuffer = await m.download();
            } else if (typeof sock.downloadMediaMessage === 'function') {
                imgBuffer = await sock.downloadMediaMessage(m.quoted || quoted || m);
            }
            if (!imgBuffer || imgBuffer.length === 0) throw new Error('Gagal mengunduh gambar.');

            const pdfBuffer = await imageToPdfLocal(imgBuffer);
            const fileName = `asta_${Date.now()}.pdf`;

            await sock.sendMessage(m.chat, {
                document: pdfBuffer,
                mimetype: 'application/pdf',
                fileName,
                caption: `\`⌜ Gambar ke PDF (Lokal) ⌟\`\n> ◦ *Ukuran :* ${(pdfBuffer.length / 1024).toFixed(1)} KB\n> ◦ *Engine :* Python AI (Pillow)`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('Img2Pdf Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengubah gambar ke PDF: ${err?.message || err}`);
        }
        return true;
    }
};
