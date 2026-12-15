import { parseTwoEmojis, resolveEmojiMixImage } from '../../../services/emojimix.js';

export default {
    name: 'emojimix',
    category: 'sticker',
    commands: ['emojimix', 'stikeremojimix', 'emjmx'],

    async execute(ctx) {
        const { sock, m, text, Reply, axios } = ctx;

        const rawInput = text || m.quoted?.text || m.quoted?.conversation || '';
        if (!rawInput || rawInput.trim().length === 0) {
            return Reply(
                `\`⌜ Contoh Penggunaan ⌟\`\n> ◦ *Format :* emojimix <emoji1>+<emoji2>\n> ◦ *Contoh :* emojimix 😎+😂\n> ◦ *Contoh 2 :* emojimix 🥺👉`
            );
        }

        const { emoji1, emoji2 } = parseTwoEmojis(rawInput);
        if (!emoji1 || !emoji2) {
            return Reply(`❌ Masukkan minimal 2 emoji yang ingin digabungkan!\nContoh: *emojimix 😎+😂*`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const { buffer } = await resolveEmojiMixImage(emoji1, emoji2, axios);
            await sock.sendAsSticker(m.chat, buffer, m, { packname: global.packname, author: global.namaOwner });
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('emojimix error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal menggabungkan emoji: Kombinasi *${emoji1}* + *${emoji2}* tidak didukung oleh Google Emoji Kitchen.`);
        }
        return true;
    }
};
