export default {
    name: 'bratvid',
    category: 'sticker',
    commands: ['bratvid', 'stikerbratvid', 'brtvd'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, example, getBratVidBuffer } = ctx;

        if (!text || text.trim().length === 0) return Reply(example("halo"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const buffer = await getBratVidBuffer(text.trim());
            if (!buffer) throw new Error("Gagal generate brat animasi");
            await sock.sendAsSticker(m.chat, buffer, m, { packname: global.packname, author: global.namaOwner });
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (err) {
            console.error("Bratvid error:", err);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal membuat brat video: ${err.message}`);
        }
        return true;
    }
};
