import { trimText, formatCard, loadScraper, fetchImageBufferSafe } from './_helper.js';

export default {
    name: 'bukuaneh',
    category: 'extras',
    commands: ['bukuaneh', 'weirdbook', 'bukanh'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '📚', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const res = await quirky.getRandomWeirdBook();
            const caption = formatCard({
                icon: '📚',
                title: 'BUKU NYELENEH NYATA',
                rows: [
                    { label: 'Judul', value: res.title }
                ],
                body: trimText(res.description, 450),
                footer: `Sumber: ${res.source}`
            });

            const imgBuf = res.coverUrl ? await fetchImageBufferSafe(res.coverUrl) : null;
            if (imgBuf) {
                await sock.sendMessage(m.chat, { image: imgBuf, caption }, { quoted: m });
            } else {
                await Reply(caption);
            }
            return true;
        } catch (e) {
            return Reply(`❌ Gagal mengambil data buku aneh: ${e.message}`);
        }
    }
};
