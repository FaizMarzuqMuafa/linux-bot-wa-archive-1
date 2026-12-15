import { formatCard, loadScraper } from './_helper.js';

export default {
    name: 'faktaunik',
    category: 'extras',
    commands: ['faktaunik', 'randomfact', 'fktunk'],

    async execute(ctx) {
        const { sock, m, text, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '🧠', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const res = await quirky.getRandomMorsoFact(text || '');
            const caption = formatCard({
                icon: '🧠',
                title: 'FAKTA UNIK ACAK',
                rows: [
                    { label: 'Kategori', value: res.category || 'General' }
                ],
                body: res.fact,
                footer: `Sumber: ${res.source} • Ketik .faktaunik <sains/sejarah/tekno/budaya/filsafat/keuangan>`
            });
            return Reply(caption);
        } catch (e) {
            return Reply(`❌ Gagal mengambil fakta unik: ${e.message}`);
        }
    }
};
