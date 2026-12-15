import youtube from '../../../services/youtube.js';
import ytdlp from '../../../services/ytdlp.js';

export default {
    name: 'ytmp4',
    category: 'downloader',
    commands: ['ytmp4', 'ytvideo', 'yt'],
    async execute(ctx) {
        const {
            sock,
            m,
            text,
            isCreator,
            Reply,
            example,
            fs,
            path,
            checkLimit,
            addLimit
        } = ctx;

        if (checkLimit(m.sender, isCreator)) {
            return Reply(globalThis.mess.limit);
        }

        const rawInput = text || m.quoted?.text || m.quoted?.conversation || m.quoted?.caption || '';
        if (!rawInput || rawInput.trim().length === 0) {
            return Reply(example(
                'https://www.youtube.com/watch?v=kXYiU_JCYtU [720p/480p/360p]\n' +
                '> ◦ Playlist Video: ytmp4 720p <link playlist>\n' +
                '> ◦ Playlist Lagu MP3: ytmp4 mp3 <link playlist>'
            ));
        }

        const isAudio = /\b(mp3|audio|lagu|musik|music)\b/i.test(rawInput);
        const isPlaylistFlag = /\b(playlist|pl)\b/i.test(rawInput);
        const qMatch = rawInput.match(/(?:^|\s)(144|240|360|480|720|1080)p?(?=\s|$)/i);
        const quality = qMatch ? `${qMatch[1]}p` : '480p';
        const explicitQuality = Boolean(qMatch);

        let cleaned = rawInput
            .replace(/(?:^|\s)(144|240|360|480|720|1080)p?(?=\s|$)/i, ' ')
            .replace(/(?:^|\s)(mp3|audio|lagu|musik|music|playlist|pl)(?=\s|$)/gi, ' ')
            .trim();

        const countMatch = cleaned.match(/(?:^|\s)([1-9]|1[0-5])(?=\s+https?:\/\/|\s*$)/i);
        const requestedCount = countMatch ? parseInt(countMatch[1], 10) : 0;
        if (countMatch) {
            cleaned = cleaned.replace(countMatch[0], ' ').trim();
        }

        const target = cleaned || rawInput.trim();

        await sock.sendMessage(m.chat, {
            react: { text: '⏳', key: m.key }
        }).catch(() => {});

        if (ytdlp.isPlaylistUrl(target, { allowWatchWithList: isPlaylistFlag })) {
            const maxAllowed = isAudio ? 15 : 8;
            const maxItems = Math.min(maxAllowed, Math.max(1, requestedCount || (isAudio ? 10 : 5)));
            let zipPath = '';

            try {
                const playlistInfo = await ytdlp.getPlaylistInfo(target, { maxItems });
                const previewList = playlistInfo.entries
                    .map((entry, idx) => `> ${idx + 1}. ${String(entry.title || 'Track').slice(0, 50)} (${entry.duration || '-'})`)
                    .join('\n');

                await Reply(
                    `\`⌜ YouTube Playlist -> ZIP Dokumen ⌟\`\n` +
                    `> ◦ *Playlist :* ${playlistInfo.title}\n` +
                    `> ◦ *Mode :* ${isAudio ? 'Audio MP3 🎧' : `Video MP4 ${quality} 🎬`}\n` +
                    `> ◦ *Mengunduh :* ${playlistInfo.entries.length} dari ${playlistInfo.totalCount} item\n\n` +
                    `${previewList}\n\n` +
                    `_⚡ Mengunduh semua item secara paralel lalu dikemas menjadi 1 file dokumen ZIP..._`
                );

                const zipRes = await ytdlp.downloadPlaylistToZip(target, {
                    mode: isAudio ? 'audio' : 'video',
                    quality,
                    explicitQuality,
                    maxItems,
                    concurrency: 3,
                    playlistInfo
                });
                zipPath = zipRes.zipPath;

                const successLines = zipRes.successItems
                    .map((item, idx) => `> ${idx + 1}. ${String(item.title).slice(0, 48)} (${item.duration} • ${item.size})`)
                    .join('\n');
                const failedLines = zipRes.failedItems.length
                    ? `\n\n⚠️ *Gagal (${zipRes.failedItems.length}):*\n` +
                      zipRes.failedItems
                          .map((item) => `> ◦ #${item.index} ${String(item.title).slice(0, 30)} (${item.reason.slice(0, 50)})`)
                          .join('\n')
                    : '';

                await sock.sendMessage(m.chat, {
                    document: { url: zipRes.zipPath },
                    mimetype: 'application/zip',
                    fileName: zipRes.fileName,
                    caption:
                        `\`⌜ Playlist ZIP Siap! 📦 ⌟\`\n` +
                        `> ◦ *Playlist :* ${playlistInfo.title}\n` +
                        `> ◦ *Format :* ${isAudio ? 'Audio MP3' : `Video MP4 ${quality}`}\n` +
                        `> ◦ *Isi Arsip :* ${zipRes.successItems.length}/${zipRes.requestedCount} file\n` +
                        `> ◦ *Ukuran ZIP :* ${zipRes.formattedSize}\n\n` +
                        `*📑 Daftar Isi:*\n${successLines}${failedLines}`
                }, { quoted: m });

                addLimit(m.sender, isCreator);
                await sock.sendMessage(m.chat, {
                    react: { text: '✅', key: m.key }
                }).catch(() => {});
                return true;
            } catch (plErr) {
                await sock.sendMessage(m.chat, {
                    react: { text: '❌', key: m.key }
                }).catch(() => {});
                return Reply(`❌ Gagal mengunduh playlist YouTube: ${plErr?.message || plErr}`);
            } finally {
                if (zipPath) {
                    ytdlp.cleanupFile(zipPath);
                }
            }
        }

        Reply(globalThis.mess.wait);
        const outPath = path.join(process.cwd(), 'tmp', 'ytdlp', `ytmp4_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.mp4`);
        try {
            fs.mkdirSync(path.dirname(outPath), { recursive: true });
        } catch (_) {}

        try {
            const dl = await youtube.downloadYtMp4ToFile(target, quality, outPath, {
                explicitQuality,
                maxFilesize: '260M'
            });
            const stat = fs.statSync(outPath);
            const sendAsDoc = stat.size > 50331648;
            const safeTitle = String(dl.title || 'YouTube Video').replace(/[/\\?%*:|"<>]/g, '').trim().slice(0, 70) || 'video';
            const caption =
                `\`⌜ YouTube MP4 Downloader ⌟\`\n` +
                `> ◦ *Judul :* ${dl.title || 'YouTube Video'}\n` +
                `> ◦ *Durasi :* ${dl.duration || '-'}\n` +
                `> ◦ *Kualitas :* ${dl.quality || quality}\n` +
                `> ◦ *Ukuran :* ${ytdlp.formatBytes(stat.size)}\n` +
                `> ◦ *Engine :* ${dl.source || 'yt-dlp'}`;

            if (sendAsDoc) {
                await sock.sendMessage(m.chat, {
                    document: { url: outPath },
                    fileName: `${safeTitle}.mp4`,
                    caption,
                    mimetype: 'video/mp4'
                }, { quoted: m });
            } else {
                await sock.sendMessage(m.chat, {
                    video: { url: outPath },
                    caption,
                    mimetype: 'video/mp4'
                }, { quoted: m });
            }

            addLimit(m.sender, isCreator);
            await sock.sendMessage(m.chat, {
                react: { text: '✅', key: m.key }
            }).catch(() => {});
        } catch (err) {
            console.error('ytmp4 error:', err?.message || err);
            await sock.sendMessage(m.chat, {
                react: { text: '❌', key: m.key }
            }).catch(() => {});
            const errMsg = String(err?.message || err);
            const geoHint = /not made this video available in your country|geo/i.test(errMsg)
                ? '\n\n🌍 *Penyebab:* Video ini dibatasi wilayah (Geo-Block) oleh pemilik channel (misalnya anime resmi khusus IP Indonesia), sedangkan IP server panel berada di luar Indonesia.'
                : '';
            return Reply(`❌ Gagal mengunduh YouTube MP4: ${errMsg}${geoHint}`);
        } finally {
            ytdlp.cleanupFile(outPath);
        }

        return true;
    }
};
