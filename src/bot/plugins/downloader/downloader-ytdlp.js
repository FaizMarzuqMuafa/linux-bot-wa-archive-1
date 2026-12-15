import ytdlp from '../../../services/ytdlp.js';
import * as formatter from '../../../utils/formatter.js';

const { formatCard, toMono, toSmallCaps } = formatter;

export default {
    name: 'ytdlp',
    category: 'downloader',
    commands: ['ytdlp', 'ytdl', 'ytdlpv', 'ytdlpa', 'ytplaylist', 'ytpl'],
    async execute(ctx) {
        const {
            sock,
            m,
            command,
            text,
            isCreator,
            Reply,
            example,
            prefixMgr,
            usedPrefix,
            checkLimit,
            addLimit
        } = ctx;

        if (checkLimit(m.sender, isCreator)) {
            return Reply(globalThis.mess.limit);
        }

        const p = prefixMgr ? prefixMgr.getDisplayPrefix(globalThis.db?.settings) : usedPrefix || '.';
        const tokens = String(text || '').trim().split(/\s+/).filter(Boolean);
        const quotedText = String(m.quoted?.text || m.quoted?.conversation || m.quoted?.caption || '').trim();

        if (tokens.length === 0 && !quotedText) {
            const status = await ytdlp.getStatus();
            return Reply(formatCard({
                icon: '📥',
                title: 'YT-DLP PURE DOWNLOADER',
                rows: [
                    {
                        label: 'Engine',
                        value: status.installed
                            ? `✅ yt-dlp ${toMono(status.version)} (Murni, Tanpa Fallback)`
                            : '⚙️ Auto-install saat dipakai pertama kali'
                    },
                    {
                        label: 'Cookies YT',
                        value: status.cookies?.exists
                            ? `✅ Aktif (${status.cookies.lines} entri)`
                            : '⚪ Belum diatur (.setytcookies)'
                    },
                    {
                        label: 'Sisa Disk',
                        value: status.freeDiskMB !== null ? toMono(`${status.freeDiskMB} MB`) : '-'
                    }
                ],
                body: [
                    `*${toSmallCaps('mode video (mp4 murni yt-dlp)')}:*`,
                    `◦ ${toMono(`${p}ytdlp https://youtu.be/xxx`)} (auto kualitas)`,
                    `◦ ${toMono(`${p}ytdlp 720p https://youtu.be/xxx`)}`,
                    `◦ ${toMono(`${p}ytdlp 480p 00:00-05:00 https://youtu.be/xxx`)} (potong durasi)`,
                    `◦ ${toMono(`${p}ytdlp doc 720p <url>`)} (kirim dokumen tanpa kompresi)`,
                    '',
                    `*${toSmallCaps('mode audio (mp3 192k murni yt-dlp)')}:*`,
                    `◦ ${toMono(`${p}ytdlp audio <url / judul>`)}`,
                    `◦ ${toMono(`${p}ytdlpa <url / judul>`)}`,
                    '',
                    `*${toSmallCaps('mode playlist youtube -> 1 file zip dokumen (cepat paralel)')}:*`,
                    `◦ ${toMono(`${p}ytplaylist audio 10 <link playlist>`)} (maks 15 lagu MP3 dalam 1 ZIP)`,
                    `◦ ${toMono(`${p}ytplaylist 720p 5 <link playlist>`)} (maks 8 video MP4 dalam 1 ZIP)`,
                    `◦ ${toMono(`${p}ytdlpa <link playlist>`)} (otomatis unduh paralel & kirim 1 dokumen ZIP)`,
                    '',
                    `_${toSmallCaps('mendukung youtube (link/judul/playlist) & 1000+ situs. playlist otomatis dikemas jadi 1 dokumen zip agar cepat dan tidak spam chat.')}_`
                ].join('\n'),
                footer: `owner: ${p}ytdlpsetup • ${p}setytcookies`
            }));
        }

        let mode = command === 'ytdlpa' ? 'audio' : 'video';
        let quality = '480p';
        let explicitQuality = false;
        let forceDoc = false;
        let playlistFlag = command === 'ytplaylist' || command === 'ytpl';
        let requestedCount = 0;
        let timeSection = '';
        const targetTokens = [];
        let parsingFlags = true;

        for (const token of tokens) {
            const lower = token.toLowerCase();
            if (parsingFlags) {
                if (['audio', 'mp3', 'music', 'musik', 'lagu', 'sound'].includes(lower)) {
                    mode = 'audio';
                    continue;
                }
                if (['video', 'vid', 'mp4'].includes(lower)) {
                    mode = 'video';
                    continue;
                }
                if (['playlist', 'pl'].includes(lower)) {
                    playlistFlag = true;
                    continue;
                }
                if (['doc', 'document', 'dokumen', 'file'].includes(lower)) {
                    forceDoc = true;
                    continue;
                }
                if (/^(144|240|360|480|720|1080)p?$/i.test(lower)) {
                    quality = lower.endsWith('p') ? lower : `${lower}p`;
                    explicitQuality = true;
                    continue;
                }
                if (/^([1-9]|1[0-5])$/.test(lower)) {
                    requestedCount = parseInt(lower, 10);
                    continue;
                }
                if (/^\*?\d{1,2}:\d{2}(?::\d{2})?-\d{1,2}:\d{2}(?::\d{2})?$/.test(token)) {
                    timeSection = token.replace(/^\*/, '');
                    continue;
                }
                parsingFlags = false;
            }
            targetTokens.push(token);
        }

        const target = targetTokens.join(' ').trim() || quotedText;
        if (!target) {
            return Reply(example('720p https://www.youtube.com/watch?v=xxx'));
        }

        await sock.sendMessage(m.chat, {
            react: { text: '⏳', key: m.key }
        }).catch(() => {});

        if (ytdlp.isPlaylistUrl(target, { allowWatchWithList: playlistFlag })) {
            const maxAllowed = mode === 'audio' ? 15 : 8;
            const maxItems = Math.min(maxAllowed, Math.max(1, requestedCount || (mode === 'audio' ? 10 : 5)));
            let zipPath = '';

            try {
                if (!ytdlp.isBinaryReady()) {
                    await Reply('⚙️ Mengunduh binary standalone *yt-dlp* terbaru ke server...');
                }
                const playlistInfo = await ytdlp.getPlaylistInfo(target, { maxItems });
                const previewList = playlistInfo.entries
                    .map((entry, idx) => `> ${idx + 1}. ${String(entry.title || 'Track').slice(0, 52)} (${entry.duration || '-'})`)
                    .join('\n');

                await Reply(
                    `\`⌜ YT-DLP Playlist -> ZIP Dokumen ⌟\`\n` +
                    `> ◦ *Playlist :* ${playlistInfo.title}\n` +
                    `> ◦ *Channel :* ${playlistInfo.uploader}\n` +
                    `> ◦ *Mode :* ${mode === 'audio' ? 'Audio MP3 192K 🎧' : `Video MP4 ${quality} 🎬`}\n` +
                    `> ◦ *Mengunduh :* ${playlistInfo.entries.length} dari ${playlistInfo.totalCount} item (maks ${maxAllowed})\n\n` +
                    `${previewList}\n\n` +
                    `_⚡ Mengunduh semua item secara paralel lalu dikemas menjadi 1 dokumen ZIP..._`
                );

                const zipRes = await ytdlp.downloadPlaylistToZip(target, {
                    mode,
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
                const skippedNote = zipRes.skippedSizeCount > 0
                    ? `\n> ◦ *Catatan :* ${zipRes.skippedSizeCount} item dilewati agar ukuran ZIP tetap aman untuk WhatsApp.`
                    : '';
                const caption =
                    `\`⌜ Playlist ZIP Siap! 📦 ⌟\`\n` +
                    `> ◦ *Playlist :* ${playlistInfo.title}\n` +
                    `> ◦ *Format :* ${mode === 'audio' ? 'Audio MP3 192K' : `Video MP4 ${quality}`}\n` +
                    `> ◦ *Isi Arsip :* ${zipRes.successItems.length}/${zipRes.requestedCount} file + daftar isi\n` +
                    `> ◦ *Ukuran ZIP :* ${zipRes.formattedSize}${skippedNote}\n\n` +
                    `*📑 Daftar File di Dalam ZIP:*\n${successLines}${failedLines}\n\n` +
                    `_💡 Ekstrak file ZIP ini di HP/PC untuk membuka semua ${mode === 'audio' ? 'lagu' : 'video'} sekaligus._`;

                await sock.sendMessage(m.chat, {
                    document: { url: zipRes.zipPath },
                    mimetype: 'application/zip',
                    fileName: zipRes.fileName,
                    caption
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
                return Reply(`❌ Gagal memproses playlist YouTube: ${plErr?.message || plErr}`);
            } finally {
                if (zipPath) {
                    ytdlp.cleanupFile(zipPath);
                }
            }
        }

        let mediaPath = '';
        try {
            if (!ytdlp.isBinaryReady()) {
                await Reply('⚙️ Mengunduh binary standalone *yt-dlp* terbaru ke server (tanpa root, cukup sekali saja)...');
            } else {
                await Reply(
                    `⏳ Mengunduh ${mode === 'audio' ? 'audio MP3' : `video ${quality}`} via *yt-dlp murni*` +
                    `${timeSection ? ` (potongan ${toMono(timeSection)})` : ''}...\n` +
                    `_${toSmallCaps('tanpa fallback API lain — video panjang otomatis dipantau agar tidak timeout prematur')}_`
                );
            }

            if (mode === 'audio') {
                const dl = await ytdlp.downloadAudioToFile(target, {
                    timeSection,
                    maxFilesize: '180M'
                });
                mediaPath = dl.filePath;
                const safeTitle = String(dl.title || 'audio').replace(/[/\\?%*:|"<>]/g, '').trim().slice(0, 70) || 'audio';
                const audioCaption =
                    `\`⌜ YT-DLP Audio Downloader ⌟\`\n` +
                    `> ◦ *Judul :* ${dl.title}\n` +
                    `> ◦ *Channel :* ${dl.author}\n` +
                    `> ◦ *Durasi :* ${dl.duration}\n` +
                    `> ◦ *Ukuran :* ${dl.formattedSize}\n` +
                    `> ◦ *Engine :* yt-dlp ${dl.ytdlpVersion || ''} (${dl.extractor})`;

                if (forceDoc || dl.sizeBytes > 62914560) {
                    await sock.sendMessage(m.chat, {
                        document: { url: dl.filePath },
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`,
                        caption: audioCaption
                    }, { quoted: m });
                } else {
                    await sock.sendMessage(m.chat, {
                        audio: { url: dl.filePath },
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`
                    }, { quoted: m });
                    await Reply(audioCaption);
                }
            } else {
                const dl = await ytdlp.downloadVideoToFile(target, {
                    quality,
                    explicitQuality,
                    timeSection,
                    maxFilesize: '350M'
                });
                mediaPath = dl.filePath;
                const safeTitle = String(dl.title || 'video').replace(/[/\\?%*:|"<>]/g, '').trim().slice(0, 70) || 'video';
                const sendAsDoc = forceDoc || dl.sizeBytes > 50331648;
                const downgradeNote = dl.autoDowngradedNote ? `\n> ◦ *Info :* ${dl.autoDowngradedNote}` : '';
                const sectionNote = timeSection ? `\n> ◦ *Potongan :* ${timeSection}` : '';
                const caption =
                    `\`⌜ YT-DLP Video Downloader ⌟\`\n` +
                    `> ◦ *Judul :* ${dl.title}\n` +
                    `> ◦ *Channel :* ${dl.author}\n` +
                    `> ◦ *Durasi :* ${dl.duration}\n` +
                    `> ◦ *Kualitas :* ${dl.quality}\n` +
                    `> ◦ *Ukuran :* ${dl.formattedSize}\n` +
                    `> ◦ *Mode Kirim :* ${sendAsDoc ? 'Dokumen MP4 (anti kompresi / file besar)' : 'Video MP4'}\n` +
                    `> ◦ *Engine :* yt-dlp ${dl.ytdlpVersion || ''} (${dl.extractor})${sectionNote}${downgradeNote}`;

                if (sendAsDoc) {
                    await sock.sendMessage(m.chat, {
                        document: { url: dl.filePath },
                        mimetype: 'video/mp4',
                        fileName: `${safeTitle}.mp4`,
                        caption
                    }, { quoted: m });
                } else {
                    await sock.sendMessage(m.chat, {
                        video: { url: dl.filePath },
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: m });
                }
            }

            addLimit(m.sender, isCreator);
            await sock.sendMessage(m.chat, {
                react: { text: '✅', key: m.key }
            }).catch(() => {});
        } catch (err) {
            console.error('ytdlp pure error:', err?.message || err);
            await sock.sendMessage(m.chat, {
                react: { text: '❌', key: m.key }
            }).catch(() => {});
            const errMsg = String(err?.message || err);
            const geoHint = /not made this video available in your country|geo/i.test(errMsg)
                ? '\n\n_🌍 Info Geo-Block: Video ini dibatasi negara oleh uploader (misal channel anime lisensi khusus IP Indonesia), sedangkan IP server panel berada di luar negara tersebut. Bisa diatasi dengan mengisi `global.ytdlpProxy` (proxy Indonesia) di settings.js._'
                : '';
            const cookieHint = /sign in|bot|cookies|429|confirm you/i.test(errMsg)
                ? `\n\n_💡 Tips Owner: YouTube meminta verifikasi pada IP server. Kirim file Netscape cookies.txt lalu reply dengan ${toMono(`${p}setytcookies`)}._`
                : '';
            return Reply(`❌ *yt-dlp gagal (mode murni tanpa fallback):*\n${errMsg}${geoHint}${cookieHint}`);
        } finally {
            if (mediaPath) {
                ytdlp.cleanupFile(mediaPath);
            }
        }

        return true;
    }
};
