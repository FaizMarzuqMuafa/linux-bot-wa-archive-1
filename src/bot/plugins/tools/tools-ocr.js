import { extractTextOcr } from '../../../services/ai-bridge.js';

export default {
    name: 'ocr',
    category: 'tools',
    commands: ['ocr', 'alatocr', 'ocral'],

    async execute(ctx) {
        const {
            sock, m, command, quoted, mime, qmsg, Reply, uploadToCDN, axios
        } = ctx;

        const isImage = /image/i.test(mime) || m.type === 'imageMessage' || (m.quoted && m.quoted.type === 'imageMessage');
        if (!isImage) {
            return Reply(`\`⌜ Scan OCR ⌟\`\n> ◦ *Format :* reply foto dengan ${command}`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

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
                throw new Error("Gagal mengunduh gambar.");
            }

            let ocrResult = '';
            try {
                ocrResult = await extractTextOcr(mediaBuffer, 'ind+eng');
            } catch (_) {
                const cdnUrl = await uploadToCDN(mediaBuffer, mime || 'image/jpeg');
                if (!cdnUrl) throw new Error("Gagal mengupload gambar ke CDN");

                const baseUrl = global.apiBaseUrl;
                const apiKey = global.apiKey;
                const res = await axios.get(`${baseUrl}/tools/ocr?apikey=${apiKey}&url=${encodeURIComponent(cdnUrl)}`, {
                    timeout: 35000
                });
                ocrResult = res.data?.result || '';
            }

            if (!ocrResult || ocrResult.trim().length === 0) {
                throw new Error("Teks tidak dapat dideteksi pada gambar.");
            }

            const replyMsg = `\`⌜ Hasil Scan OCR ⌟\`\n\n${ocrResult.trim()}`;
            await Reply(replyMsg);
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('OCR Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal OCR: ${err.response?.data?.error || err.message}`);
        }
        return true;
    }
};
