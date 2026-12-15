export default {
    name: 'quran',
    category: 'islami',
    commands: ['quran', 'alquran', 'qrn'],

    async execute(ctx) {
        const {
            sock, m, text, quoted, isCreator, Reply, axios,
            ISLAMIC_ENGINE
        } = ctx;

        let [surahNum, ayahNum] = (text || '1').trim().split(/[\s:]+/).map(s => parseInt(s, 10));
        if (isNaN(surahNum) || surahNum < 1 || surahNum > 114) surahNum = 1;

        await sock.sendMessage(m.chat, { react: { text: "📖", key: m.key } }).catch(() => {});
        const res = await ISLAMIC_ENGINE.getQuran(surahNum, ayahNum);
        if (!res.success) return Reply(res.message);

        await Reply(res.message);
        if (res.audioUrl) {
            try {
                const aRes = await axios.get(res.audioUrl, { responseType: 'arraybuffer', timeout: 30000 });
                await sock.sendMessage(m.chat, {
                    audio: Buffer.from(aRes.data),
                    mimetype: 'audio/mp4',
                    ptt: true
                }, { quoted: m });
            } catch (_) {}
        }
        return true;
    }
};
