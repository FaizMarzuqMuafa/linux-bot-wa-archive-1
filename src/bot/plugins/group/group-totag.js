export default {
    name: 'totag',
    category: 'group',
    commands: ['totag', 'gruptotag', 'ttg'],
    permissions: { group: true, admin: true },

    async execute(ctx) {
        const { sock, m, isCreator, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        if (!m.quoted) return Reply('⚠️ Reply pesan yang ingin di-forward tag ke semua member.');
        const meta = await sock.groupMetadata(m.chat).catch(() => m.metadata);
        const mentions = (meta?.participants || []).map((p) => p.jid || p.id);
        return sock.sendMessage(m.chat, { forward: m.quoted.fakeObj, mentions });
    }
};
