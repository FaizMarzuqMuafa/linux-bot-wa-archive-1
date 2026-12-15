export default {
    name: 'mediafire',
    category: 'downloader',
    commands: ['mediafire', 'unduhmediafire', 'mdfr'],

    async execute(ctx) {
        const { sock, m, command, text, quoted, isCreator, Reply, axios } = ctx;

        let targetUrl = text || m.quoted?.text || m.quoted?.conversation || '';
        if (!targetUrl || !targetUrl.includes('mediafire.com')) {
            return Reply(`\`⌜ Mediafire ⌟\`\n> ◦ *Format :* ${command} url`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/download/mediafire?apikey=${apiKey}&url=${encodeURIComponent(targetUrl.trim())}`, { timeout: 35000 });
            const data = res.data?.result;
            if (!data || !data.url) throw new Error("Gagal mengambil link unduhan Mediafire.");

            const captionTxt = `\`⌜ MediaFire Downloader ⌟\`
> ◦ *Nama File :* ${data.filename || 'File'}
> ◦ *Ukuran :* ${data.filesize || '-'}
> ◦ *Tipe :* ${data.filetype || '-'}`;

            await sock.sendMessage(m.chat, {
                document: { url: data.url },
                fileName: data.filename || 'mediafire_file',
                mimetype: 'application/octet-stream',
                caption: captionTxt
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            Reply(`❌ Gagal mengunduh Mediafire: ${e.response?.data?.error || e.message}`);
        }
        return true;
    }
};
