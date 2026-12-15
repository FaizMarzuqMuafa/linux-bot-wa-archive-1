import { removeBackground as removeBackgroundLocal } from '../../../services/ai-bridge.js';
import { assertImageBuffer, uploadTempImage } from '../../../services/maker-helpers.js';

async function removeBgViaApiKey(buffer, apiKey) {
    const fd = new FormData();
    fd.append('image_file', new Blob([buffer], { type: 'image/jpeg' }), 'image.jpg');
    fd.append('size', 'auto');
    const res = await fetch('https://api.remove.bg/v1.0/removebg', {
        method: 'POST',
        headers: { 'X-Api-Key': apiKey },
        body: fd
    });
    if (!res.ok) throw new Error(`remove.bg HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    return assertImageBuffer(Buffer.from(await res.arrayBuffer()), ct);
}

async function removeBgCloudElysia(buffer, mime, uploadUniversalTourl) {
    const url = await uploadTempImage(buffer, 'input.jpg', mime || 'image/jpeg', uploadUniversalTourl);
    const endpoints = [
        `https://api.nexray.eu.cc/tools/removebg?url=${encodeURIComponent(url)}`,
        `https://apiii-xrina.vercel.app/ai-image/removebg?url=${encodeURIComponent(url)}`
    ];
    for (const ep of endpoints) {
        try {
            const r = await fetch(ep);
            if (!r.ok) continue;
            const ct = r.headers.get('content-type') || '';
            if (ct.includes('image/')) {
                return assertImageBuffer(Buffer.from(await r.arrayBuffer()), ct);
            }
            const j = await r.json().catch(() => null);
            const imgUrl = j?.result?.url || j?.result || j?.data?.url || j?.url;
            if (typeof imgUrl === 'string' && /^https?:\/\//i.test(imgUrl)) {
                const ir = await fetch(imgUrl);
                if (ir.ok) {
                    return assertImageBuffer(Buffer.from(await ir.arrayBuffer()), ir.headers.get('content-type') || '');
                }
            }
        } catch (_) {}
    }
    throw new Error('Server penghapus latar belakang sedang sibuk.');
}

export default {
    name: 'removebg',
    category: 'maker',
    commands: ['removebg', 'hapusbg', 'rmvbg'],

    async execute(ctx) {
        const { sock, m, Reply, removeBackground, uploadUniversalTourl } = ctx;

        const q = m.quoted ? m.quoted : m;
        const mime = (q.msg || q).mimetype || '';

        if (!/image/i.test(mime)) {
            return Reply('📸 Balas / kirim foto dengan caption *removebg* untuk menghapus latar belakang (background) gambar.');
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const userImageBuffer = await q.download();
            if (!userImageBuffer) throw new Error('Gagal mengunduh gambar Anda.');

            let noBgBuffer = null;
            let engineLabel = 'Cloud API';

            const apiKey = global.removeBgApiKey || process.env.REMOVEBG_API_KEY;
            if (apiKey) {
                try {
                    noBgBuffer = await removeBgViaApiKey(userImageBuffer, apiKey);
                    engineLabel = 'remove.bg API';
                } catch (_) {}
            }

            if (!noBgBuffer) {
                try {
                    noBgBuffer = await removeBgCloudElysia(userImageBuffer, mime, uploadUniversalTourl);
                    engineLabel = 'Cloud API (Elysia)';
                } catch (_) {}
            }

            if (!noBgBuffer) {
                try {
                    noBgBuffer = await removeBackgroundLocal(userImageBuffer);
                    engineLabel = 'Python AI Lokal (rembg)';
                } catch (localErr) {
                    if (typeof removeBackground === 'function') {
                        noBgBuffer = await removeBackground(userImageBuffer);
                        engineLabel = 'Cloud Fallback';
                    } else {
                        throw localErr;
                    }
                }
            }

            await sock.sendMessage(m.chat, {
                document: noBgBuffer,
                mimetype: 'image/png',
                fileName: `removebg_${Date.now()}.png`,
                caption: `\`⌜ AI Background Remover ⌟\`\n> ◦ *Status :* Background Berhasil Dihapus\n> ◦ *Engine :* ${engineLabel}\n> ◦ *Format :* Transparent PNG`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('RemoveBG Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal menghapus background gambar: ${err?.message || err}`);
        }
        return true;
    }
};
