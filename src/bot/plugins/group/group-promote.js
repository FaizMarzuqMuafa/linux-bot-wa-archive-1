import { cleanNum, resolveTargetJid as _resolveTargetJid } from './_helper.js';

export default {
    name: 'promote',
    category: 'group',
    commands: ['promote', 'naikkan', 'prmt'],
    permissions: { group: true, admin: true, botAdmin: true },

    async execute(ctx) {
        const { sock, m, args, isCreator, Reply } = ctx;
        const resolveTargetJid = () => _resolveTargetJid(m, args);

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        if (!m.isBotAdmin) return Reply(global.mess.botAdmin);
        const target = resolveTargetJid();
        if (!target) return Reply(`⚠️ Tag atau reply member yang ingin dijadikan admin.`);
        await sock.groupParticipantsUpdate(m.chat, [target], 'promote');
        return Reply(`👑 @${cleanNum(target)} telah dipromosikan menjadi Admin Grup!`, [target]);
    }
};
