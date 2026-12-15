export default {
    name: 'qrcustom',
    category: 'tools',
    commands: ['qrcustom', 'alatqrcustom', 'qrcstm'],

    async execute(ctx) {
        const { sock, m, command, text, quoted, isCreator, Reply, axios } = ctx;

        if (!text || text.trim().length === 0) {
            return Reply(`\`⌜ QR Code Generator ⌟\`\n> ◦ *Format :* ${command} <teks> | <hex_color>\n> ◦ *Contoh 1 :* ${command} https://google.com\n> ◦ *Contoh 2 :* ${command} Halo Dunia | #00ff00`);
        }

        let [qrText, qrColor] = text.split('|').map(s => s.trim());
        qrColor = qrColor || '#000000';

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/tools/qr-custom?apikey=${apiKey}&text=${encodeURIComponent(qrText)}&color=${encodeURIComponent(qrColor)}&size=512`, {
                responseType: 'arraybuffer',
                timeout: 30000
            });

            await sock.sendMessage(m.chat, {
                image: Buffer.from(res.data),
                caption: `\`⌜ QR Code Generated ⌟\`\n> ◦ *Konten :* ${qrText}\n> ◦ *Warna :* ${qrColor}`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal membuat QR Code: ${e.message}`);
        }
        return true;
    }
};
