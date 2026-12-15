export default {
    name: 'emojigif',
    category: 'sticker',
    commands: ['emojigif', 'stikeremojigif', 'emjgf'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, axios } = ctx;


        const rawInput = text || m.quoted?.text || m.quoted?.conversation || '';
        if (!rawInput || rawInput.trim().length === 0) {
            return Reply(
                `\`⌜ Contoh Penggunaan ⌟\`\n> ◦ *Format :* emojigif <emoji>\n> ◦ *Contoh :* emojigif 😂\n> ◦ *Contoh 2 :* emojigif ❤️`
            );
        }

        const emojiRegex = /(\p{Extended_Pictographic}|\p{Emoji_Presentation})/gu;
        const matches = rawInput.match(emojiRegex);
        const targetEmoji = (matches && matches.length > 0) ? matches[0] : rawInput.trim();

        if (!targetEmoji) {
            return Reply(`❌ Masukkan emoji yang ingin diubah menjadi stiker animasi!\nContoh: *emojigif 😂*`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/tools/emojigif?apikey=${apiKey}&emoji=${encodeURIComponent(targetEmoji)}`, {
                responseType: 'arraybuffer',
                timeout: 30000
            });

            const webpBuffer = Buffer.from(res.data);
            if (!webpBuffer || webpBuffer.length === 0) {
                throw new Error("Gagal mengambil stiker animasi emoji");
            }

            await sock.sendAsSticker(m.chat, webpBuffer, m, { packname: global.packname, author: global.namaOwner });
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('emojigif error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal membuat animasi emoji: Emoji *${targetEmoji}* tidak tersedia dalam format animasi Google Noto.`);
        }
        return true;
    }
};
