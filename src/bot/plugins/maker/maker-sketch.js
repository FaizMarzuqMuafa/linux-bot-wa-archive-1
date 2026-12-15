import { applySketchEffect } from '../../../services/ai-bridge.js';

export default {
    name: 'sketch',
    category: 'maker',
    commands: ['sketch', 'sketsa', 'skts'],

    async execute(ctx) {
        const { sock, m, command, args, Reply } = ctx;
        const q = m.quoted ? m.quoted : m;
        const mime = (q.msg || q).mimetype || '';

        if (!/image/i.test(mime)) {
            return Reply(`\`⌜ Filter Foto Lokal ⌟\`\n> ◦ *Format :* reply foto dengan *${command}* [sketch|cartoon|grayscale|invert]`);
        }

        const rawStyle = String(args?.[0] || 'sketch').toLowerCase().trim();
        const style = ['sketch', 'cartoon', 'grayscale', 'invert'].includes(rawStyle) ? rawStyle : 'sketch';

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const imgBuffer = await q.download();
            if (!imgBuffer || imgBuffer.length === 0) throw new Error('Gagal mengunduh gambar.');

            const outBuf = await applySketchEffect(imgBuffer, style);
            await sock.sendMessage(m.chat, {
                image: outBuf,
                caption: `\`⌜ Filter Foto Lokal ⌟\`\n> ◦ *Efek :* ${style}\n> ◦ *Engine :* Python Pillow + NumPy`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('Sketch Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal memproses filter gambar: ${err?.message || err}`);
        }
        return true;
    }
};
