import ytdlp from '../../../services/ytdlp.js';
import * as formatter from '../../../utils/formatter.js';

const { formatCard, toMono } = formatter;

export default {
    name: 'ytdlpsetup',
    category: 'downloader',
    commands: ['ytdlpsetup', 'updateytdlp', 'installytdlp'],
    async execute(ctx) {
        const { sock, m, isCreator, Reply, path } = ctx;
        if (!isCreator) {
            return Reply(globalThis.mess.owner);
        }

        await sock.sendMessage(m.chat, {
            react: { text: '⚙️', key: m.key }
        }).catch(() => {});

        await Reply('⚙️ Mengunduh & memverifikasi binary standalone *yt-dlp* terbaru dari GitHub Releases...');

        try {
            const binInfo = await ytdlp.ensureBinary(true);
            const status = await ytdlp.getStatus();

            await sock.sendMessage(m.chat, {
                react: { text: '✅', key: m.key }
            }).catch(() => {});

            return Reply(formatCard({
                icon: '✅',
                title: 'YT-DLP BINARY SIAP',
                rows: [
                    { label: 'Versi', value: toMono(binInfo.version || status.version) },
                    { label: 'Binary', value: toMono(binInfo.asset || path.basename(status.binPath)) },
                    { label: 'FFmpeg', value: status.ffmpegPath ? '✅ Terintegrasi' : '⚠️ System PATH' },
                    {
                        label: 'Cookies YT',
                        value: status.cookies?.exists ? `✅ Aktif (${status.cookies.lines} baris)` : '⚪ Belum dipasang'
                    },
                    {
                        label: 'Sisa Disk',
                        value: status.freeDiskMB !== null ? toMono(`${status.freeDiskMB} MB`) : '-'
                    }
                ],
                footer: 'siap dipakai untuk .ytdlp, .ytmp4'
            }));
        } catch (err) {
            await sock.sendMessage(m.chat, {
                react: { text: '❌', key: m.key }
            }).catch(() => {});
            return Reply(`❌ Gagal memasang yt-dlp: ${err?.message || err}`);
        }
    }
};
