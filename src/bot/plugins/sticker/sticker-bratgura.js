export default {
    name: 'bratgura',
    category: 'sticker',
    commands: ['bratgura', 'stikerbratgura', 'brtgr'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, example, renderBratGura } = ctx;

        if (!text || text.trim().length === 0) return Reply(example("halo gura"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const buffer = await renderBratGura(text.trim());
            await sock.sendAsSticker(m.chat, buffer, m, { packname: global.packname, author: global.namaOwner });
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            console.error('bratgura error:', e);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal membuat brat gura: ${e.message}`);
        }
        return true;
    }
};
