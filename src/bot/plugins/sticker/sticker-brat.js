export default {
    name: 'brat',
    category: 'sticker',
    commands: ['brat', 'stikerbrat', 'bratst'],

    async execute(ctx) {
        const { sock, m, text, Reply, example, getBratBuffer } = ctx;

        const safeText = String(text || '').trim();
        if (!safeText) return Reply(example('halo dunia'));
        if (safeText.length > 100) return Reply('❌ Teks maksimal 100 karakter');

        try {
            const buffer = await getBratBuffer(safeText);
            if (!buffer) throw new Error('Gagal generate brat');
            await sock.sendAsSticker(m.chat, buffer, m, { packname: global.packname, author: global.namaOwner });
        } catch (err) {
            console.error('brat error:', err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            await Reply(`❌ Gagal membuat brat: ${err.message}`);
        }
        return true;
    }
};
