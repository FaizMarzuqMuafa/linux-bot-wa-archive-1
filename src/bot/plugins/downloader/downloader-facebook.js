export default {
    name: 'facebook',
    category: 'downloader',
    commands: ['facebook', 'unduhfacebook', 'fcbk'],

    async execute(ctx) {
        const {
            sock, m, text, quoted, isCreator, Reply, example,
            downloadFacebook
        } = ctx;


        let targetUrl = text || m.quoted?.text || m.quoted?.conversation || m.quoted?.caption || '';
        if (!targetUrl || targetUrl.trim().length === 0) {
            return Reply(example("https://www.facebook.com/share/r/1DP7ECk3Cf/"));
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const result = await downloadFacebook(targetUrl);
            const captionText = `\`⌜ Facebook Downloader ⌟\`\n> ◦ *Judul :* ${result.title || 'Facebook Video'}\n> ◦ *Kualitas :* ${result.quality || 'HD'}`;

            if (result.buffer) {
                await sock.sendMessage(m.chat, {
                    video: result.buffer,
                    caption: captionText,
                    mimetype: 'video/mp4'
                }, { quoted: m });
            } else if (result.videoUrl) {
                await sock.sendMessage(m.chat, {
                    video: { url: result.videoUrl },
                    caption: captionText,
                    mimetype: 'video/mp4'
                }, { quoted: m });
            } else {
                throw new Error("Gagal memuat video Facebook.");
            }

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('Facebook dl error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Terjadi kesalahan saat mengunduh Facebook: ${err?.message || err}`);
        }
        return true;
    }
};
