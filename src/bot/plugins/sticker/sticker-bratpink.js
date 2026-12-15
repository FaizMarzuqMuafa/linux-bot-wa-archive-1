export default {
    name: 'bratpink',
    category: 'sticker',
    commands: ['bratpink', 'stikerbratpink', 'brtpnk'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, example, renderBratCanvas } = ctx;

        if (!text || text.trim().length === 0) return Reply(example("halo"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const buffer = renderBratCanvas(text.trim(), '#ffb6c1', '#000000');
            await sock.sendAsSticker(m.chat, buffer, m, { packname: global.packname, author: global.namaOwner });
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            console.error('bratpink error:', e);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal membuat brat pink: ${e.message}`);
        }
        return true;
    }
};
