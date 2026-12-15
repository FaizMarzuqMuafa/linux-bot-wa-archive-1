export default {
    name: 'toprompt',
    category: 'tools',
    commands: ['toprompt', 'teratasrompt', 'tprmpt'],

    async execute(ctx) {
        const {
            sock, m, command, text, quoted, mime, qmsg, isCreator, Reply, uploadToCDN,
            axios
        } = ctx;


        const isImage = /image/i.test(mime) || m.type === 'imageMessage' || (m.quoted && m.quoted.type === 'imageMessage');
        if (!isImage) {
            return Reply(`\`⌜ Image to Prompt ⌟\`\n> ◦ *Format :* reply foto dengan ${command}`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const allowedModels = ['general', 'midjourney', 'flux', 'stablediffusion'];
        let chosenModel = 'general';
        if (text && text.trim().length > 0) {
            const argModel = text.trim().toLowerCase();
            if (allowedModels.includes(argModel)) {
                chosenModel = argModel;
            }
        }

        try {
            let mediaBuffer = null;
            if (typeof qmsg.download === 'function') {
                mediaBuffer = await qmsg.download();
            } else if (typeof quoted.download === 'function') {
                mediaBuffer = await quoted.download();
            } else if (typeof m.download === 'function') {
                mediaBuffer = await m.download();
            } else {
                mediaBuffer = await sock.downloadMediaMessage(quoted || m);
            }

            if (!mediaBuffer || mediaBuffer.length === 0) {
                throw new Error("Gagal mengunduh gambar.");
            }

            const cdnUrl = await uploadToCDN(mediaBuffer, mime || 'image/jpeg');
            if (!cdnUrl) throw new Error("Gagal mengupload gambar ke CDN");

            const baseUrl = global.apiBaseUrl;
            const apiKey = global.apiKey;

            const res = await axios.get(`${baseUrl}/ai/toprompt?apikey=${apiKey}&url=${encodeURIComponent(cdnUrl)}&model=${chosenModel}`, {
                timeout: 45000
            });

            const data = res.data?.result;
            if (!data || !data.prompt) {
                throw new Error(res.data?.error || "Gagal membuat prompt dari gambar.");
            }

            const outputTxt = `\`⌜ AI Image To Prompt ⌟\`
> ◦ *Model AI :* ${data.model.toUpperCase()}
> ◦ *Bahasa :* ${data.language.toUpperCase()}

*Prompt :*
${data.prompt}`;

            await Reply(outputTxt);
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('Toprompt Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal mengonversi gambar menjadi prompt: ${err.response?.data?.error || err.message}`);
        }
        return true;
    }
};
