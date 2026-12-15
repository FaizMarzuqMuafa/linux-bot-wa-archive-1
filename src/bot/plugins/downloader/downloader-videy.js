export default {
    name: 'videy',
    category: 'downloader',
    commands: ['videy', 'unduhvidey', 'vdy'],

    async execute(ctx) {
        const {
            sock, m, command, text, quoted, isCreator, Reply, axios
        } = ctx;

        let targetUrl = text || m.quoted?.text || m.quoted?.conversation || '';
        if (!targetUrl || !targetUrl.includes('videy.co')) {
            return Reply(`\`⌜ Videy ⌟\`\n> ◦ *Format :* ${command} url`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/download/videy?apikey=${apiKey}&url=${encodeURIComponent(targetUrl.trim())}`, { timeout: 35000 });
            const data = res.data?.result;
            if (!data || !data.videoUrl) throw new Error("Video Videy tidak ditemukan.");

            await sock.sendMessage(m.chat, {
                video: { url: data.videoUrl },
                caption: `\`⌜ Videy Downloader ⌟\`\n> ◦ *URL :* ${targetUrl.trim()}`,
                mimetype: 'video/mp4'
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            Reply(`❌ Gagal mengunduh Videy: ${e.response?.data?.error || e.message}`);
        }
        return true;
    }
};
