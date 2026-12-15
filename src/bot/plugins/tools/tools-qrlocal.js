import { generateQrLocal, decodeImageRgba } from '../../../services/ai-bridge.js';

const SCAN_CMDS = new Set(['scanqr', 'bacaqr', 'qrread']);

export default {
    name: 'qrlocal',
    category: 'tools',
    commands: ['qr', 'buatqr', 'qrgen', 'scanqr', 'bacaqr', 'qrread'],

    async execute(ctx) {
        const { sock, m, quoted, qmsg, mime, command, text, Reply } = ctx;
        const cmd = String(command || '').toLowerCase();

        if (SCAN_CMDS.has(cmd)) {
            const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
            const isImage = /image/i.test(mime) || /image/i.test(targetType);
            if (!isImage) {
                return Reply(`\`⌜ Scan QR Code (Lokal) ⌟\`\n> ◦ *Format :* reply/kirim gambar QR dengan *${command}*`);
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

                const { width, height, rgba } = await decodeImageRgba(imgBuffer);
                const { default: jsQR } = await import('jsqr');
                const decoded = jsQR(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height);

                if (!decoded?.data) {
                    await sock.sendMessage(m.chat, { react: { text: '⚠️', key: m.key } }).catch(() => {});
                    return Reply('⚠️ QR Code tidak terdeteksi pada gambar tersebut. Pastikan gambar jelas dan tidak terpotong.');
                }

                await Reply(`\`⌜ Hasil Scan QR (Lokal) ⌟\`\n\n${decoded.data}`);
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            } catch (err) {
                console.error('ScanQR Error:', err?.message || err);
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Gagal membaca QR Code: ${err?.message || err}`);
            }
            return true;
        }

        const payload = (text || m.quoted?.text || m.quoted?.conversation || '').trim();
        if (!payload) {
            return Reply(`\`⌜ Buat QR Code (Lokal) ⌟\`\n> ◦ *Format :* *${command}* teks atau link\n> ◦ *Contoh :* *${command}* https://asta.tech`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            const qrBuf = await generateQrLocal(payload);
            await sock.sendMessage(m.chat, {
                image: qrBuf,
                caption: `\`⌜ QR Code Lokal (Tanpa API) ⌟\`\n> ◦ *Isi :* ${payload.length > 120 ? `${payload.slice(0, 120)}...` : payload}`
            }, { quoted: m });
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('QR Gen Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal membuat QR Code: ${err?.message || err}`);
        }
        return true;
    }
};
