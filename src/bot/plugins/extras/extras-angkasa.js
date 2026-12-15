import { trimText, formatCard, loadScraper, fetchImageBufferSafe } from './_helper.js';

export default {
    name: 'angkasa',
    category: 'extras',
    commands: ['angkasa', 'nasaapod', 'angks'],

    async execute(ctx) {
        const { sock, m, text, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '🌌', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const res = await quirky.getNasaApod(text || '');
            const caption = formatCard({
                icon: '🌌',
                title: 'NASA ASTRONOMY PICTURE OF THE DAY',
                rows: [
                    { label: 'Judul', value: res.title || '-' },
                    { label: 'Tanggal', value: res.date || '-' },
                    { label: 'Kredit', value: res.copyright || 'NASA' }
                ],
                body: trimText(res.explanation || '', 750),
                footer: `Sumber: ${res.source} • Opsional: .angkasa YYYY-MM-DD`
            });

            if (res.mediaType === 'image' && (res.url || res.hdurl)) {
                const imgBuf = (await fetchImageBufferSafe(res.url)) || (await fetchImageBufferSafe(res.hdurl));
                if (imgBuf) {
                    await sock.sendMessage(m.chat, { image: imgBuf, caption }, { quoted: m });
                    return true;
                }
                await sock.sendMessage(m.chat, { image: { url: res.url || res.hdurl }, caption }, { quoted: m });
                return true;
            }

            await Reply(`${caption}${res.url ? `\n\n🔗 Media: ${res.url}` : ''}`);
            return true;
        } catch (e) {
            return Reply(`❌ Gagal mengambil NASA APOD: ${e.message}`);
        }
    }
};
