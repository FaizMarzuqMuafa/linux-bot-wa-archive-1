export default {
    name: 'resetlinkgc',
    category: 'group',
    commands: ['resetlinkgc', 'grupresetlinkgc', 'rstlgc'],
    permissions: { group: true, admin: true, botAdmin: true },

    async execute(ctx) {
        const { sock, m, isCreator, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        if (!m.isBotAdmin) return Reply(global.mess.botAdmin);
        const code = await sock.groupRevokeInvite(m.chat);
        return Reply(`♻️ Link grup berhasil direset!\n🔗 Link baru: https://chat.whatsapp.com/${code}`);
    }
};
