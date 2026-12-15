import { trimText, formatCard, loadScraper, fetchImageBufferSafe } from './_helper.js';

export default {
    name: 'komikgeek',
    category: 'extras',
    commands: ['komikgeek', 'xkcd', 'kmkgk'],

    async execute(ctx) {
        const { sock, m, text, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '🤓', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const comic = await quirky.getXkcdComic(text || '');
            const dateStr = [comic.year, comic.month, comic.day].filter(Boolean).join('-');
            const caption = formatCard({
                icon: '🤓',
                title: `XKCD #${comic.num}`,
                rows: [
                    { label: 'Judul', value: comic.safe_title || comic.title || '-' },
                    { label: 'Tanggal', value: dateStr || '-' }
                ],
                body: comic.alt ? `_${trimText(comic.alt, 350)}_` : '',
                footer: `https://xkcd.com/${comic.num}/`
            });

            const imgBuf = await fetchImageBufferSafe(comic.img);
            if (imgBuf) {
                await sock.sendMessage(m.chat, { image: imgBuf, caption }, { quoted: m });
            } else if (comic.img) {
                await sock.sendMessage(m.chat, { image: { url: comic.img }, caption }, { quoted: m });
            } else {
                await Reply(caption);
            }
            return true;
        } catch (e) {
            return Reply(`❌ Gagal memuat komik XKCD: ${e.message}`);
        }
    }
};
