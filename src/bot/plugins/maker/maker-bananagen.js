import { assertImageBuffer } from '../../../services/maker-helpers.js';

export default {
    name: 'bananagen',
    category: 'maker',
    commands: ['bananagen', 'buatbananagen', 'bnngn'],

    async execute(ctx) {
        const { sock, m, command, text, Reply, axios } = ctx;

        if (!text || text.trim().length === 0) {
            return Reply(`\`⌜ Banana AI ⌟\`\n> ◦ *Format :* ${command} prompt`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/imagecreator/bananagen?apikey=${apiKey}&prompt=${encodeURIComponent(text.trim())}`, {
                responseType: 'arraybuffer',
                timeout: 60000
            });

            const imageBuffer = assertImageBuffer(Buffer.from(res.data), res.headers?.['content-type'] || '');

            await sock.sendMessage(m.chat, {
                image: imageBuffer,
                caption: `\`⌜ Banana AI Generator ⌟\`\n> ◦ *Prompt :* ${text.trim()}`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (e) {
            console.error('[BANANAGEN ERROR]', e?.message || e);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            Reply(`❌ Gagal menghasilkan gambar: ${e?.message || e}`);
        }
        return true;
    }
};
