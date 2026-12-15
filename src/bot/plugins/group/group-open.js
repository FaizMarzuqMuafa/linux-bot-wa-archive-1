export default {
    name: 'open',
    category: 'group',
    commands: ['open', 'buka', 'opengr'],
    permissions: { group: true, admin: true, botAdmin: true },

    async execute(ctx) {
        const { sock, m, isCreator, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        if (!m.isBotAdmin) return Reply(global.mess.botAdmin || "❌ Bot harus menjadi admin grup untuk menggunakan perintah ini.");

        try {
            await sock.groupSettingUpdate(m.chat, 'not_announcement');
            Reply(`\`⌜ Group Settings ⌟\`\n> ◦ Status : *Buka (Open)*\n> ◦ Info : *Semua peserta sekarang dapat mengirim pesan ke grup ini*`);
        } catch (e) {
            Reply(`❌ Gagal membuka grup: ${e.message}`);
        }
        return true;
    }
};
