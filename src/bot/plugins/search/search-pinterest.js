export default {
    name: 'pinterest',
    category: 'search',
    commands: ['pinterest', 'caripinterest', 'pntrst'],

    async execute(ctx) {
        const { sock, m, text, quoted, isCreator, Reply, example, axios } = ctx;


        if (!text || text.trim().length === 0) {
            return Reply(example("anime aesthetic"));
        }

        await sock.sendMessage(m.chat, { react: { text: '🔎', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const baseUrl = global.apiBaseUrl;
            const apiKey = global.apiKey;
            const apiUrl = `${baseUrl}/search/pinterest?apikey=${apiKey}&q=${encodeURIComponent(text.trim())}`;
            const response = await axios.get(apiUrl, { timeout: 25000 });
            const json = response.data;

            if (!json.status || !Array.isArray(json.result) || json.result.length === 0) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Tidak ditemukan gambar Pinterest untuk kata kunci "${text.trim()}".`);
            }

            const validImages = json.result.filter(u => typeof u === 'string' && u.startsWith('http'));
            if (validImages.length === 0) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Gagal memuat gambar dari Pinterest.`);
            }

            const selectedImages = validImages.slice(0, 5);
            const captionText = `\`⌜ Pinterest Search ⌟\`\n> ◦ *Query :* ${text.trim()}\n> ◦ *Total Hasil :* ${selectedImages.length} Gambar`;

            if (selectedImages.length > 1) {
                const cards = selectedImages.map((imgUrl, idx) => ({
                    image: { url: imgUrl },
                    title: `Pinterest ${idx + 1}/${selectedImages.length}`,
                    body: idx === 0 ? captionText : `Hasil pencarian: ${text.trim()}`,
                    footer: global.botname || 'ASTA',
                    url: imgUrl
                }));

                await sock.sendMessage(m.chat, {
                    carousel: {
                        text: captionText,
                        footer: global.botname || 'ASTA',
                        cards
                    }
                }, { quoted: m });
            } else {
                await sock.sendMessage(m.chat, {
                    image: { url: selectedImages[0] },
                    caption: captionText
                }, { quoted: m });
            }

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('pinterest error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Terjadi kesalahan saat mencari di Pinterest: ${err?.message}`);
        }
        return true;
    }
};
