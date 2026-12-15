import { getGroupObj } from './_helper.js';

export default {
    name: 'setintro',
    category: 'group',
    commands: ['setintro', 'aturintro', 'stntr'],
    permissions: { group: true, admin: true },

    async execute(ctx) {
        const { m, text, isCreator, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        const intro = text.trim() || m.quoted?.body?.trim();
        if (!intro) return Reply(`⚠️ Masukkan format intro baru.`);
        getGroupObj(m.chat).introText = intro;
        return Reply('✅ Format intro grup berhasil disimpan!');
    }
};
