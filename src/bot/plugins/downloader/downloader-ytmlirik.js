import youtubeGist from '../../../services/youtube.js';

export default {
    name: 'ytmlirik',
    category: 'downloader',
    commands: ['ytmlirik', 'unduhytmlirik', 'ytmlrk'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, example } = ctx;


        const query = (text || m.quoted?.text || '').trim();
        if (!query) return Reply(example("Linkin Park Numb"));

        await sock.sendMessage(m.chat, { react: { text: '📝', key: m.key } }).catch(() => {});
        try {
            const res = await youtubeGist.getYtMusicLyrics(query);
            if (!res.lyrics) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Lirik tidak tersedia di YouTube Music untuk *${res.title || query}*.`);
            }
            const caption = `\`⌜ YouTube Music Lyrics ⌟\`\n> ◦ *Judul :* ${res.title}\n> ◦ *Artis :* ${res.artist}\n> ◦ *Sumber :* ${res.source}\n\n${res.lyrics}`;
            await Reply(caption);
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('ytmlirik error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengambil lirik YouTube Music: ${err?.message || err}`);
        }
        return true;
    }
};
