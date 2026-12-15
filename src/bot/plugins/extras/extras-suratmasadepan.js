import { trimText, formatCard, loadScraper } from './_helper.js';

export default {
    name: 'suratmasadepan',
    category: 'extras',
    commands: ['suratmasadepan', 'futureme', 'srtmd'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '✉️', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const res = await quirky.getRandomFutureMeLetter();
            const caption = formatCard({
                icon: '✉️',
                title: 'SURAT DARI MASA LALU',
                rows: [
                    { label: 'Judul', value: trimText(res.title || 'Dear FutureMe', 80) },
                    { label: 'Rentang', value: res.timeframe || '-' }
                ],
                body: trimText(res.body, 900),
                footer: `Sumber: ${res.source}`
            });
            return Reply(caption);
        } catch (e) {
            return Reply(`❌ Gagal mengambil surat FutureMe: ${e.message}`);
        }
    }
};
