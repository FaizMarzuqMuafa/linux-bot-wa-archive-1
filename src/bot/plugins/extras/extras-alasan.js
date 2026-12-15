import { formatCard, loadScraper } from './_helper.js';

export default {
    name: 'alasan',
    category: 'extras',
    commands: ['alasan', 'commitngawur', 'alasancoding'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        await sock.sendMessage(m.chat, { react: { text: '💻', key: m.key } }).catch(() => {});
        try {
            const quirky = await loadScraper('quirky.mjs');
            const res = await quirky.getRandomCommitExcuse();
            const caption = formatCard({
                icon: '💻',
                title: 'ALASAN COMMIT DEVELOPER',
                body: `_"${res.message}"_`,
                footer: `Sumber: ${res.source}`
            });
            return Reply(caption);
        } catch (e) {
            return Reply(`❌ Gagal mengambil alasan commit: ${e.message}`);
        }
    }
};
