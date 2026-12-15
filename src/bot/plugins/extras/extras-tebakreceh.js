import { formatCard, loadScraper } from './_helper.js';

export default {
    name: 'tebakreceh',
    category: 'extras',
    commands: ['tebakreceh', 'jokesbapak', 'tbkrc'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '🤣', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const res = await quirky.getRandomTebakReceh();
            const caption = formatCard({
                icon: '🤣',
                title: 'TEBAK-TEBAKAN RECEH',
                body: `*Pertanyaan:*\n${res.question}\n\n*Jawaban:*\n||${res.answer}||`,
                footer: `Sumber: ${res.source}`
            });
            return Reply(caption);
        } catch (e) {
            return Reply(`❌ Gagal mengambil tebak-tebakan receh: ${e.message}`);
        }
    }
};
