import { assertImageBuffer, extractRawArgs } from '../../../services/maker-helpers.js';

export default {
    name: 'iqc',
    category: 'maker',
    commands: ['iqc', 'buatiqc', 'iqcbu'],

    async execute(ctx) {
        const { sock, m, Reply, example, uploadToCDN, moment, axios } = ctx;

        const quoteText = extractRawArgs(ctx) || m.quoted?.text || m.quoted?.conversation || m.quoted?.caption || '';
        if (!quoteText || quoteText.trim().length === 0) {
            return Reply(example('Halo ini pesan iPhone Quoted'));
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const tz = global.db?.settings?.timezone || global.timezone || 'Asia/Jakarta';
        const timeStr = moment().tz(tz).format('HH.mm');

        try {
            let resultBuffer = null;

            // 1. Coba iqc-canvas (dari Elysia) terlebih dahulu jika terpasang
            try {
                const mod = await import('iqc-canvas');
                const generateIQC = mod.generateIQC || mod.default?.generateIQC;
                if (typeof generateIQC === 'function') {
                    const out = await generateIQC(quoteText.trim(), timeStr, {
                        reactionEmojis: ['👍', '❤️', '😂', '😮', '😢', '🙏'],
                        showPlusBtn: true
                    });
                    if (out?.success && out.image) {
                        resultBuffer = Buffer.isBuffer(out.image) ? out.image : Buffer.from(out.image);
                    }
                }
            } catch (_) {}

            // 2. Fallback ke API eksternal jika iqc-canvas belum terpasang / gagal
            if (!resultBuffer) {
                let attachImageUrl = '';
                const q = m.quoted ? m.quoted : m;
                const mime = (q.msg || q).mimetype || '';

                if (/image/.test(mime)) {
                    try {
                        const imgBuf = await q.download();
                        const uploaded = await uploadToCDN(imgBuf, mime);
                        if (uploaded) attachImageUrl = uploaded;
                    } catch (_) {}
                }

                const candidateUrls = [
                    `https://my.izuka-api.xyz/api/canvas/iqc?text=${encodeURIComponent(quoteText.trim())}`
                ];
                if (global.apiBaseUrl && global.apiKey) {
                    let lamoraUrl = `${global.apiBaseUrl}/imagecreator/iqc?apikey=${global.apiKey}&time=${encodeURIComponent(timeStr.replace('.', ':'))}&text=${encodeURIComponent(quoteText.trim())}`;
                    if (attachImageUrl) lamoraUrl += `&imageUrl=${encodeURIComponent(attachImageUrl)}`;
                    candidateUrls.push(lamoraUrl);
                }

                let lastErr = null;
                for (const apiUrl of candidateUrls) {
                    try {
                        const res = await axios.get(apiUrl, {
                            responseType: 'arraybuffer',
                            timeout: 45000,
                            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
                        });
                        resultBuffer = assertImageBuffer(Buffer.from(res.data), res.headers?.['content-type'] || '');
                        break;
                    } catch (apiErr) {
                        lastErr = apiErr;
                    }
                }
                if (!resultBuffer && lastErr) throw lastErr;
            }

            await sock.sendMessage(m.chat, {
                image: resultBuffer,
                caption: `\`⌜ iPhone Quoted Maker ⌟\`\n> ◦ *Status :* Sukses Dibuat\n> ◦ *Waktu :* ${timeStr.replace('.', ':')} WIB`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('IQC Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal membuat iPhone Quoted: ${err?.message || err}`);
        }
        return true;
    }
};
