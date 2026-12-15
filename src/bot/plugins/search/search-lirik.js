export default {
    name: 'lirik',
    category: 'search',
    commands: ['lirik', 'carilirik', 'lrk'],

    async execute(ctx) {
        const { sock, m, command, text, quoted, isCreator, Reply, axios } = ctx;

        if (!text || text.trim().length === 0) {
            return Reply(`\`⌜ Lirik Lagu ⌟\`\n> ◦ *Format :* ${command} judul_lagu`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/search/lirik?apikey=${apiKey}&title=${encodeURIComponent(text.trim())}`, { timeout: 35000 });
            const data = res.data?.result;
            if (!data || !data.lyrics) throw new Error("Lirik lagu tidak ditemukan.");

            const resultTxt = `\`⌜ Lirik Lagu ⌟\`
> ◦ *Judul :* *${data.title || text.trim()}*
> ◦ *Artis :* ${data.artist || '-'}

${data.lyrics}`;

            if (data.image) {
                try {
                    const imgRes = await axios.get(data.image, { responseType: 'arraybuffer', timeout: 25000 });
                    await sock.sendMessage(m.chat, { image: Buffer.from(imgRes.data), caption: resultTxt }, { quoted: m });
                } catch (eImg) {
                    await Reply(resultTxt);
                }
            } else {
                await Reply(resultTxt);
            }

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            Reply(`❌ Lirik Error: ${e.response?.data?.error || e.message}`);
        }
        return true;
    }
};
