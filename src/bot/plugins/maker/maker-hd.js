import { upscaleImageLocalWithMeta } from '../../../services/ai-bridge.js';
import { assertImageBuffer } from '../../../services/maker-helpers.js';

async function photoIhancer(imageBuffer, method = 1) {
    const blob = new Blob([imageBuffer], { type: 'image/jpeg' });
    const form = new FormData();
    form.set('method', String(method));
    form.set('is_pro_version', 'true');
    form.set('is_enhancing_more', 'false');
    form.set('max_image_size', 'high');
    form.set('file', blob, 'file.jpg');

    const res = await fetch('https://ihancer.com/api/enhance', {
        method: 'POST',
        headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36',
            'Referer': 'https://ihancer.com/app/'
        },
        body: form
    });

    if (!res.ok) throw new Error(`iHancer HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    const buf = Buffer.from(await res.arrayBuffer());
    return assertImageBuffer(buf, ct);
}

export default {
    name: 'hd',
    category: 'maker',
    commands: ['hd', 'buathd', 'hdbu'],

    async execute(ctx) {
        const { sock, m, args, Reply, upscaleImage } = ctx;

        const q = m.quoted ? m.quoted : m;
        const mime = (q.msg || q).mimetype || '';

        if (!/image/i.test(mime)) {
            return Reply('📸 Balas / kirim foto dengan caption *hd* [2x|4x] untuk meningkatkan ketajaman dan resolusi gambar.');
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const userImageBuffer = await q.download();
            if (!userImageBuffer) throw new Error('Gagal mengunduh gambar Anda.');

            const wantLocal = args.some((a) => /^lokal|local|2x|4x|2|4$/i.test(String(a || '')));
            const multiplier = (args.includes('4') || args.includes('4x')) ? 4 : 2;

            let upscaledBuffer = null;
            let engineLabel = 'iHancer AI';
            let actualScale = 'HD';

            if (!wantLocal) {
                try {
                    upscaledBuffer = await photoIhancer(userImageBuffer);
                } catch (_) {}
            }

            if (!upscaledBuffer) {
                try {
                    const localRes = await upscaleImageLocalWithMeta(userImageBuffer, multiplier);
                    upscaledBuffer = localRes.buffer;
                    engineLabel = `Python AI Lokal (${localRes.engine})`;
                    actualScale = `${localRes.scale}x`;
                } catch (localErr) {
                    if (typeof upscaleImage === 'function') {
                        upscaledBuffer = await upscaleImage(userImageBuffer, multiplier);
                        engineLabel = 'Cloud Fallback';
                        actualScale = `${multiplier}x`;
                    } else if (wantLocal) {
                        upscaledBuffer = await photoIhancer(userImageBuffer);
                    } else {
                        throw localErr;
                    }
                }
            }

            await sock.sendMessage(m.chat, {
                image: upscaledBuffer,
                caption: `\`⌜ Image Upscaler (HD) ⌟\`\n> ◦ *Status :* Sukses Ditingkatkan\n> ◦ *Skala :* ${actualScale}\n> ◦ *Engine :* ${engineLabel}`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('HD Upscale Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal meningkatkan kualitas gambar: ${err?.message || err}`);
        }
        return true;
    }
};
