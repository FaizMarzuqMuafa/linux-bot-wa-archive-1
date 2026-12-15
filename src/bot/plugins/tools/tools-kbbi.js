export default {
    name: 'kbbi',
    category: 'tools',
    commands: ['kbbi', 'alatkbbi', 'kbbial'],

    async execute(ctx) {
        const { sock, m, command, text, isCreator, Reply, axios } = ctx;

        if (!text || text.trim().length === 0) {
            return Reply(`\`⌜ KBBI Online ⌟\`\n> ◦ *Format :* ${command} <kata>\n> ◦ *Contoh :* ${command} integritas`);
        }

        await sock.sendMessage(m.chat, { react: { text: "📖", key: m.key } }).catch(() => {});
        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/tools/kbbi?apikey=${apiKey}&kata=${encodeURIComponent(text.trim())}`);
            const data = res.data?.result;
            if (!data || !data.arti) throw new Error(`Kata '${text.trim()}' tidak ditemukan di KBBI.`);

            const artiList = Array.isArray(data.arti) ? data.arti.map((a, i) => `> ${i + 1}. ${a}`).join('\n') : `> ${data.arti}`;
            const resultTxt = `\`⌜ Kamus Besar Bahasa Indonesia ⌟\`
> ◦ *Kata :* *${data.kata || text.trim()}*

${artiList}`;

            await Reply(resultTxt);
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ ${e.response?.data?.error || e.message}`);
        }
        return true;
    }
};
