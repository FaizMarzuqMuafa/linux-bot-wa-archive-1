export default {
    name: 'surah',
    category: 'islami',
    commands: ['surah', 'bacasurah', 'srh'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, ISLAMIC_ENGINE } = ctx;

        let surahNum = parseInt(text) || 1;
        if (surahNum < 1 || surahNum > 114) surahNum = 1;

        await sock.sendMessage(m.chat, { react: { text: "📖", key: m.key } }).catch(() => {});
        const res = await ISLAMIC_ENGINE.getQuran(surahNum);
        return Reply(res.message);
    }
};
