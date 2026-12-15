import ytdlp from '../../../services/ytdlp.js';

export default {
    name: 'setytcookies',
    category: 'downloader',
    commands: ['setytcookies', 'ytcookies', 'cookiesyt'],
    async execute(ctx) {
        const { m, text, mime, qmsg, isCreator, Reply } = ctx;
        if (!isCreator) {
            return Reply(globalThis.mess.owner);
        }

        const subcmd = String(text || '').trim().toLowerCase();
        if (subcmd === 'status' || subcmd === 'cek') {
            const status = ytdlp.getCookiesStatus();
            return Reply(
                status.exists
                    ? `✅ *YouTube Cookies Aktif*\n> ◦ *Jumlah Entri :* ${status.lines}\n> ◦ *Ukuran :* ${ytdlp.formatBytes(status.size)}`
                    : '⚪ *YouTube Cookies belum dipasang.*\nReply file *cookies.txt* (format Netscape) dengan command ini untuk mengaktifkan.'
            );
        }

        if (subcmd === 'clear' || subcmd === 'hapus' || subcmd === 'del' || subcmd === 'reset') {
            ytdlp.clearCookies();
            return Reply('🗑️ File *data/cookies.txt* berhasil dihapus.');
        }

        try {
            let rawCookies = '';
            const hasDoc =
                /text|octet-stream|plain/i.test(mime) ||
                m.quoted?.type === 'documentMessage' ||
                m.type === 'documentMessage';

            if (hasDoc) {
                let buf = null;
                if (typeof qmsg?.download === 'function') {
                    buf = await qmsg.download();
                } else if (typeof m.quoted?.download === 'function') {
                    buf = await m.quoted.download();
                } else if (typeof m.download === 'function') {
                    buf = await m.download();
                }
                if (Buffer.isBuffer(buf) && buf.length > 0) {
                    rawCookies = buf.toString('utf8');
                }
            } else if (text && text.trim().length >= 20) {
                rawCookies = text.trim();
            } else if (m.quoted?.text && m.quoted.text.trim().length >= 20) {
                rawCookies = m.quoted.text.trim();
            }

            if (!rawCookies) {
                return Reply(
                    '🍪 *Cara Pasang Cookies YouTube untuk yt-dlp:*\n' +
                    '1. Export cookies YouTube dalam format *Netscape cookies.txt*.\n' +
                    '2. Kirim file *cookies.txt* ke chat lalu reply dengan `.setytcookies`.\n' +
                    '3. Cek status: `.setytcookies status` | Hapus: `.setytcookies clear`.'
                );
            }

            const saved = ytdlp.saveCookies(rawCookies);
            return Reply(
                `✅ *Cookies YouTube berhasil disimpan!*\n` +
                `> ◦ *Entri Cookie :* ${saved.lines}\n` +
                `> ◦ *Ukuran :* ${ytdlp.formatBytes(saved.size)}\n\n` +
                `Sekarang *yt-dlp* otomatis memakai cookies ini.`
            );
        } catch (err) {
            return Reply(`❌ Gagal menyimpan cookies: ${err?.message || err}`);
        }
    }
};
