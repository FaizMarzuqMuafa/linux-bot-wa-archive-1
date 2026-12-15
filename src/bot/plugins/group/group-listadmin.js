import { formatCard, cleanNum } from './_helper.js';

export default {
    name: 'listadmin',
    category: 'group',
    commands: ['listadmin', 'daftaradmin', 'lstdmn'],
    permissions: { group: true },

    async execute(ctx) {
        const { sock, m, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        const meta = await sock.groupMetadata(m.chat).catch(() => m.metadata);
        const admins = (meta?.participants || []).filter((p) => p.admin);
        if (!admins.length) return Reply('❌ Tidak ada admin ditemukan.');
        const mentions = admins.map((a) => a.jid || a.id);
        const body = admins.map((a, i) => `${i + 1}. ${a.admin === 'superadmin' ? '👑' : '🛡️'} @${cleanNum(a.jid || a.id)}`).join('\n');
        return Reply(formatCard({
            icon: '🛡️',
            title: `DAFTAR ADMIN (${admins.length})`,
            body
        }), mentions);
    }
};
