export default {
    name: 'ai',
    category: 'ai',
    commands: ['ai', 'tanyaai', 'aita'],

    async execute(ctx) {
        const { sock, m, text, Reply, example, axios } = ctx;

        if (!text || text.trim().length === 0) {
            return Reply(example("siapa presiden pertama indonesia?"));
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            const baseUrl = global.apiBaseUrl;
            const apiKey = global.apiKey;
            const botName = String(global.botname || 'ASTA').trim();
            const personaPrompt = [
                `[Persona: Kamu adalah ${botName}, asisten bot WhatsApp yang terinspirasi dari Asta (Black Clover) — penuh semangat, pantang menyerah, tegas, ramah, dan langsung ke inti. Jawablah pertanyaan pengguna secara akurat dalam bahasa yang sama tanpa bertele-tele.]`,
                `Pertanyaan: ${text.trim()}`
            ].join('\n');
            const apiUrl = `${baseUrl}/ai/gemini?apikey=${apiKey}&prompt=${encodeURIComponent(personaPrompt)}`;
            const response = await axios.get(apiUrl, { timeout: 45000 });
            const json = response.data;

            if (!json.status || !json.result) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply("❌ Maaf, AI sedang tidak dapat merespon pertanyaan saat ini.");
            }

            await Reply(json.result);
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('AI Gemini error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Terjadi kesalahan saat memproses AI: ${err?.message}`);
        }
        return true;
    }
};
