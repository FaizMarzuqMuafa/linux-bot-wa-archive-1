export default {
    name: 'brathd',
    category: 'sticker',
    commands: ['brathd', 'stikerbrathd', 'brthd'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, example, renderBratHD } = ctx;

        if (!text || text.trim().length === 0) return Reply(example("halo"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const buffer = renderBratHD(text.trim());
            await sock.sendAsSticker(m.chat, buffer, m, { packname: global.packname, author: global.namaOwner });
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            console.error('brathd error:', e);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal membuat brat hd: ${e.message}`);
        }
        return true;
    }
};
