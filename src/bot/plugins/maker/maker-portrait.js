import { portraitBlur } from '../../../services/ai-bridge.js';

export default {
    name: 'portrait',
    category: 'maker',
    commands: ['portrait', 'blurbg', 'bokeh'],

    async execute(ctx) {
        const { sock, m, command, args, Reply } = ctx;
        const q = m.quoted ? m.quoted : m;
        const mime = (q.msg || q).mimetype || '';

        if (!/image/i.test(mime)) {
            return Reply(`\`⌜ Portrait Bokeh (Lokal) ⌟\`\n> ◦ *Format :* reply/kirim foto dengan *${command}* [radius 4-40]`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const imgBuffer = await q.download();
            if (!imgBuffer || imgBuffer.length === 0) throw new Error('Gagal mengunduh gambar.');

            const radius = Number(args?.[0]) || 18;
            const resultBuf = await portraitBlur(imgBuffer, radius);

            await sock.sendMessage(m.chat, {
                image: resultBuf,
                caption: `\`⌜ AI Portrait Bokeh (Lokal) ⌟\`\n> ◦ *Blur Radius :* ${Math.max(4, Math.min(40, radius))}\n> ◦ *Engine :* Python AI (rembg + Pillow)`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('Portrait Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal membuat efek portrait: ${err?.message || err}`);
        }
        return true;
    }
};
