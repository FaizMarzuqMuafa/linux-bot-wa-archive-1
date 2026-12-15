import { sendRichHtml } from '../../../services/rich-message.js';
import { buildProfileHtml } from '../../../services/rich-tools.js';

export default {
    name: 'richprofile',
    category: 'richgame',
    commands: ['richprofile', 'profilrich', 'rprof'],

    async execute(ctx) {
        const { sock, m, isCreator, Reply } = ctx;
        const userDb = global.db?.users?.[m.sender] || {};
        const role = isCreator ? 'Owner' : 'User';
        const limit = '∞ Unlimited';
        const number = String(m.sender || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '') || '-';
        const htmlPayload = buildProfileHtml({
            name: m.pushName || 'User',
            number,
            role,
            limit,
            balance: userDb.uang || userDb.money || 0,
            level: userDb.level || 1,
            chatType: m.isGroup ? 'Grup' : 'Private'
        });

        try {
            await sendRichHtml(sock, m, {
                title: `Profil ${m.pushName || 'User'}`,
                htmlPayload,
                bypassDownload: true
            });
        } catch (err) {
            return Reply(`❌ Gagal mengirim Profil Rich: ${err?.message || err}`);
        }
        return true;
    }
};
