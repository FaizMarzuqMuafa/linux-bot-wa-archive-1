export default {
    name: 'tod',
    category: 'tools',
    commands: ['tod', 'alattod', 'todal', 'truth', 'jujur', 'trth', 'dare', 'tantangan', 'dareal'],

    async execute(ctx) {
        const { sock, m, command, text, isCreator, Reply, axios } = ctx;

        const reqType = command === 'truth' ? 'truth' : command === 'dare' ? 'dare' : (text && text.trim().toLowerCase() === 'dare' ? 'dare' : 'truth');

        await sock.sendMessage(m.chat, { react: { text: "🎲", key: m.key } }).catch(() => {});
        const baseUrl = global.apiBaseUrl;
        const apiKey = global.apiKey;

        try {
            const res = await axios.get(`${baseUrl}/tools/truth-or-dare?apikey=${apiKey}&type=${reqType}`);
            const data = res.data?.result;
            if (!data || !data.challenge) throw new Error("Gagal mengambil tantangan ToD.");

            const resultTxt = `\`⌜ Truth or Dare ⌟\`
> ◦ *Tipe :* *${reqType.toUpperCase()}*
> ◦ *Tantangan :*
>
> ${data.challenge}`;

            await Reply(resultTxt);
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal: ${e.message}`);
        }
        return true;
    }
};
