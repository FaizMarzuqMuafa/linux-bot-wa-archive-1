'use strict';

const lastAnnouncementAt = new Map();
const CHAT_COOLDOWN_MS = 30 * 1000;
const MAX_LENGTH = 1500;

export default {
    name: 'group-announcement',
    category: 'group',
    commands: ['announce', 'grupannounce', 'annnc'],

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply } = ctx;
        if (!m?.isGroup) return Reply('Perintah ini hanya dapat digunakan di dalam grup.');
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin || 'Hanya admin grup yang dapat mengirim pengumuman.');

        const content = String(text || '').trim();
        if (!content) {
            return Reply('ASTA / GROUP ANNOUNCEMENT\nKirim pengumuman untuk grup.\n\nFormat: .announce <isi pengumuman>\nBatas: 1.500 karakter.');
        }
        if (content.length > MAX_LENGTH) return Reply(`Pengumuman terlalu panjang. Maksimal ${MAX_LENGTH} karakter.`);

        const now = Date.now();
        const last = lastAnnouncementAt.get(m.chat) || 0;
        const remaining = CHAT_COOLDOWN_MS - (now - last);
        if (remaining > 0) return Reply(`Tunggu ${Math.ceil(remaining / 1000)} detik sebelum mengirim pengumuman berikutnya.`);

        // Reserve cooldown before awaiting network send so simultaneous commands cannot race.
        lastAnnouncementAt.set(m.chat, now);
        if (lastAnnouncementAt.size > 500) {
            for (const [chatId, timestamp] of lastAnnouncementAt) {
                if (now - timestamp > CHAT_COOLDOWN_MS * 4) lastAnnouncementAt.delete(chatId);
            }
        }

        const message = [
            '📢 *PENGUMUMAN GRUP*',
            '',
            content,
            '',
            '_Disampaikan melalui ASTA._'
        ].join('\n');

        try {
            await sock.sendMessage(m.chat, { text: message }, { quoted: m });
            return true;
        } catch (error) {
            if (lastAnnouncementAt.get(m.chat) === now) lastAnnouncementAt.delete(m.chat);
            console.error('[group-announcement]', error);
            return Reply('Pengumuman gagal dikirim. Silakan coba kembali.');
        }
    }
};
