import { cleanNum, resolveTargetJid as _resolveTargetJid } from './_helper.js';

export default {
    name: 'demote',
    category: 'group',
    commands: ['demote', 'turunkan', 'dmt'],
    permissions: { group: true, admin: true, botAdmin: true },

    async execute(ctx) {
        const { sock, m, args, isCreator, Reply } = ctx;
        const resolveTargetJid = () => _resolveTargetJid(m, args);

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        if (!m.isBotAdmin) return Reply(global.mess.botAdmin);
        const target = resolveTargetJid();
        if (!target) return Reply(`⚠️ Tag atau reply admin yang ingin diturunkan.`);
        await sock.groupParticipantsUpdate(m.chat, [target], 'demote');
        return Reply(`📉 @${cleanNum(target)} telah diturunkan menjadi Member Biasa.`, [target]);
    }
};
