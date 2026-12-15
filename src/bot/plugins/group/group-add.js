import { cleanNum, resolveTargetJid as _resolveTargetJid } from './_helper.js';

export default {
    name: 'add',
    category: 'group',
    commands: ['add', 'tambah', 'addgr'],
    permissions: { group: true, admin: true, botAdmin: true },

    async execute(ctx) {
        const { sock, m, args, isCreator, Reply, usedPrefix } = ctx;
        const resolveTargetJid = () => _resolveTargetJid(m, args);

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        if (!m.isBotAdmin) return Reply(global.mess.botAdmin);
        const target = resolveTargetJid();
        if (!target) return Reply(`⚠️ Masukkan nomor yang ingin ditambahkan. Contoh: \`${usedPrefix}add 62812xxx\``);
        try {
            await sock.groupParticipantsUpdate(m.chat, [target], 'add');
            return Reply(`✅ Berhasil menambahkan @${cleanNum(target)} ke grup.`, [target]);
        } catch (e) {
            return Reply(`❌ Gagal menambahkan member (mungkin privasi grup aktif): ${e.message}`);
        }
        return true;
    }
};
