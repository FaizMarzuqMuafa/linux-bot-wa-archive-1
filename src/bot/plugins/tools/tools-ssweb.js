export default {
    name: 'ssweb',
    category: 'tools',
    commands: ['ssweb', 'alatssweb', 'sswb'],

    async execute(ctx) {
        const { sock, m, command, text, quoted, isCreator, Reply, axios } = ctx;


        let targetUrl = text || m.quoted?.text || m.quoted?.conversation || '';
        if (!targetUrl || targetUrl.trim().length === 0) {
            return Reply(`\`⌜ Screenshot Web ⌟\`\n> ◦ *Format :* ${command} url`);
        }

        targetUrl = targetUrl.trim();
        if (!/^https?:\/\//i.test(targetUrl)) {
            targetUrl = `https://${targetUrl}`;
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/tools/ssweb?apikey=${apiKey}&url=${encodeURIComponent(targetUrl)}`, {
                timeout: 35000
            });

            const imgUrl = res.data?.result;
            if (!imgUrl) {
                throw new Error(res.data?.error || "Gagal mengambil screenshot website.");
            }

            const captionTxt = `\`⌜ Screenshot Website ⌟\`\n> ◦ *URL :* ${targetUrl}`;
            try {
                const imgRes = await axios.get(imgUrl, { responseType: 'arraybuffer', timeout: 30000 });
                await sock.sendMessage(m.chat, {
                    image: Buffer.from(imgRes.data),
                    caption: captionTxt
                }, { quoted: m });
            } catch (eDl) {
                await sock.sendMessage(m.chat, {
                    image: { url: imgUrl },
                    caption: captionTxt
                }, { quoted: m });
            }

            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('SSWeb error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal mengambil screenshot website: ${err.response?.data?.error || err.message}`);
        }
        return true;
    }
};
