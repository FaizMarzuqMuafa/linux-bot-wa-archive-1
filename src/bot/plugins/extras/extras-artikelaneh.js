import { trimText, formatCard, loadScraper, fetchImageBufferSafe } from './_helper.js';

export default {
    name: 'artikelaneh',
    category: 'extras',
    commands: ['artikelaneh', 'wikianeh', 'artanh'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '🌀', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const res = await quirky.getRandomUnusualArticle();
            const caption = formatCard({
                icon: '🌀',
                title: 'ARTIKEL ANEH WIKIPEDIA',
                rows: [
                    { label: 'Judul', value: res.title },
                    { label: 'Tautan', value: res.url }
                ],
                body: trimText(res.summary, 700),
                footer: `Sumber: ${res.source}`
            });

            const imgBuf = res.thumbnail ? await fetchImageBufferSafe(res.thumbnail) : null;
            if (imgBuf) {
                await sock.sendMessage(m.chat, { image: imgBuf, caption }, { quoted: m });
            } else {
                await Reply(caption);
            }
            return true;
        } catch (e) {
            return Reply(`❌ Gagal mengambil artikel aneh: ${e.message}`);
        }
    }
};
