export default {
    name: 'bratgambar',
    category: 'sticker',
    commands: ['bratgambar', 'stikerbratgambar', 'brtgbr'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, example, getBratBuffer } = ctx;

        if (!text || text.trim().length === 0) return Reply(example("halo"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const buffer = await getBratBuffer(text.trim());
            if (!buffer) throw new Error("Gagal generate brat");
            await sock.sendAsSticker(m.chat, buffer, m, { packname: global.packname, author: global.namaOwner });
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            console.error('bratgambar error:', e);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal membuat brat: ${e.message}`);
        }
        return true;
    }
};
