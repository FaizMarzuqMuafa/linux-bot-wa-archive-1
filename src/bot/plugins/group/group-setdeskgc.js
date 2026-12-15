export default {
    name: 'setdeskgc',
    category: 'group',
    commands: ['setdeskgc', 'aturdeskgc', 'stdsgc'],
    permissions: { group: true, admin: true, botAdmin: true },

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        if (!m.isBotAdmin) return Reply(global.mess.botAdmin);
        if (!text.trim()) return Reply(`⚠️ Masukkan deskripsi grup baru.`);
        await sock.groupUpdateDescription(m.chat, text.trim());
        return Reply('✅ Deskripsi grup berhasil diperbarui.');
    }
};
