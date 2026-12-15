export default {
    name: 'instagram',
    category: 'downloader',
    commands: ['ig', 'unduhig', 'igun'],

    async execute(ctx) {
        const { sock, m, text, quoted, isCreator, Reply, example, axios } = ctx;


        const urlMatch = (text || '').match(/(https?:\/\/[^\s]+)/i);
        const targetUrl = urlMatch ? urlMatch[0] : (text || '').trim();
        if (!targetUrl || !targetUrl.includes('instagram.com')) {
            return Reply(example("https://www.instagram.com/reel/xxxx/"));
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            let result = null;
            const baseUrl = global.apiBaseUrl;
            const apiKey = global.apiKey;

            try {
                const apiUrl = `${baseUrl}/download/instagram?apikey=${apiKey}&url=${encodeURIComponent(targetUrl)}`;
                const response = await axios.get(apiUrl, { timeout: 30000 });
                const json = response.data;
                if (json?.status && json?.result?.data && json.result.data.length > 0) {
                    result = json.result;
                }
            } catch (e) {

            }

            if (!result || !result.data || result.data.length === 0) {
                try {
                    const fallbackRes = await axios.get(`https://api.siputzx.my.id/api/d/ig?url=${encodeURIComponent(targetUrl)}`, { timeout: 25000 });
                    if (fallbackRes.data?.status && fallbackRes.data?.data) {
                        const fbData = fallbackRes.data.data;
                        const items = Array.isArray(fbData) ? fbData : [fbData];
                        if (items.length > 0) {
                            result = {
                                profile: { username: '-' },
                                caption: { text: '-' },
                                statistics: { like: '-', comment: '-', share: '0' },
                                data: items.map(x => ({
                                    type: (typeof x === 'object' && (x.type === 'video' || x.url?.includes('.mp4') || x.thumbnail)) ? 'video' : 'image',
                                    url: typeof x === 'string' ? x : (x.url || x.download_url || '')
                                })).filter(x => Boolean(x.url))
                            };
                        }
                    }
                } catch (_) {}
            }

            if (!result || !result.data || result.data.length === 0) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply("❌ Gagal mengunduh konten Instagram. Pastikan akun tidak privat dan link valid.");
            }

            const captionText = `\`⌜ Instagram Downloader ⌟\`
> ◦ *Username :* ${result.profile?.username || '-'}
> ◦ *Caption :* ${result.caption?.text || '-'}
> ◦ *Likes :* ${result.statistics?.like || '-'}
> ◦ *Comments :* ${result.statistics?.comment || '-'}
> ◦ *Share :* ${result.statistics?.share || '0'}`;

            const mediaList = (result.data || []).filter(item => item.type !== 'audio');

            if (mediaList.length > 1) {
                const cards = mediaList.slice(0, 10).map((item, idx) => ({
                    ...(item.type === 'video' ? { video: { url: item.url } } : { image: { url: item.url } }),
                    title: `Media ${idx + 1}/${Math.min(mediaList.length, 10)}`,
                    body: idx === 0 ? captionText : (result.profile?.username ? `@${result.profile.username}` : 'Instagram Media'),
                    footer: global.botname || 'ASTA',
                    url: item.url
                }));
                await sock.sendMessage(m.chat, {
                    carousel: {
                        text: captionText,
                        footer: global.botname || 'ASTA',
                        cards
                    }
                }, { quoted: m });
            } else if (mediaList.length === 1) {
                const item = mediaList[0];
                if (item.type === 'video') {
                    await sock.sendMessage(m.chat, {
                        video: { url: item.url },
                        caption: captionText
                    }, { quoted: m });
                } else {
                    await sock.sendMessage(m.chat, {
                        image: { url: item.url },
                        caption: captionText
                    }, { quoted: m });
                }
            }

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('instagram dl error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            const errorMsg = err?.response?.data?.error || err?.response?.data?.message || err?.message || 'Terjadi kesalahan sistem';
            return Reply(`❌ Terjadi kesalahan saat mengunduh Instagram: ${errorMsg}`);
        }
        return true;
    }
};
