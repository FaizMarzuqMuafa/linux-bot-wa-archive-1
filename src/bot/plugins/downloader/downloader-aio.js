export default {
    name: 'aio',
    category: 'downloader',
    commands: ['aio', 'unduhaio', 'aioun'],

    async execute(ctx) {
        const { sock, m, command, text, quoted, isCreator, Reply, axios } = ctx;

        let targetUrl = text || m.quoted?.text || m.quoted?.conversation || '';
        if (!targetUrl || !targetUrl.startsWith('http')) {
            return Reply(`\`⌜ All In One Downloader ⌟\`\n> ◦ *Format :* ${command} url`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/download/aio?apikey=${apiKey}&url=${encodeURIComponent(targetUrl.trim())}`, { timeout: 90000 });
            const data = res.data?.result;
            if (!data || !data.medias || data.medias.length === 0) {
                throw new Error("Media tidak ditemukan.");
            }

            const captionTxt = `\`⌜ All In One Downloader ⌟\`\n> ◦ *Sumber :* ${(data.source || 'Social Media').toUpperCase()}\n> ◦ *Judul :* ${data.title || 'Media Download'}`;

            const firstMedia = data.medias[0];
            if (firstMedia.type === 'video' || (firstMedia.url && firstMedia.url.includes('.mp4'))) {
                await sock.sendMessage(m.chat, {
                    video: { url: firstMedia.url },
                    caption: captionTxt,
                    mimetype: 'video/mp4'
                }, { quoted: m });
            } else if (firstMedia.type === 'audio' || (firstMedia.url && firstMedia.url.includes('.mp3'))) {
                await sock.sendMessage(m.chat, {
                    audio: { url: firstMedia.url },
                    mimetype: 'audio/mpeg',
                    fileName: `${data.title || 'audio'}.mp3`
                }, { quoted: m });
            } else {
                await sock.sendMessage(m.chat, {
                    image: { url: firstMedia.url },
                    caption: captionTxt
                }, { quoted: m });
            }

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            Reply(`❌ Gagal mengunduh AIO: ${e.response?.data?.error || e.message}`);
        }
        return true;
    }
};
