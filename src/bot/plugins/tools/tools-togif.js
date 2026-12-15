export default {
    name: 'togif',
    category: 'tools',
    commands: ['togif', 'alattogif', 'tgf'],

    async execute(ctx) {
        const {
            sock, m, text, quoted, mime, qmsg, isCreator, Reply, example,
            toVideo, toVideoFromSticker
        } = ctx;

        const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
        const isSticker = /webp/i.test(mime) || /sticker/i.test(targetType);
        const isVideo = /video|gif/i.test(mime) || /video/i.test(targetType);

        if (!isSticker && !isVideo) return Reply(example("stiker bergerak atau video pendek"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            let buffer = null;
            if (typeof qmsg?.download === 'function') {
                buffer = await qmsg.download();
            } else if (m.quoted && typeof m.quoted.download === 'function') {
                buffer = await m.quoted.download();
            } else if (quoted && typeof quoted.download === 'function') {
                buffer = await quoted.download();
            } else if (typeof m.download === 'function') {
                buffer = await m.download();
            } else if (typeof sock.downloadMediaMessage === 'function') {
                buffer = await sock.downloadMediaMessage(m.quoted || quoted || m);
            }

            if (!buffer) throw new Error("Gagal mengunduh media.");

            const vidBuffer = isSticker ? await toVideoFromSticker(buffer) : await toVideo(buffer, 'mp4');
            await sock.sendMessage(m.chat, {
                video: vidBuffer,
                gifPlayback: true,
                mimetype: 'video/mp4',
                caption: `\`⌜ Sticker To GIF ⌟\`\n> ◦ *Status :* Berhasil diubah ke animasi GIF`
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengubah ke GIF: ${e.message}`);
        }
        return true;
    }
};
