import { getGroupObj } from './_helper.js';

export default {
    name: 'resetintro',
    category: 'group',
    commands: ['resetintro', 'grupresetintro', 'rstntr'],
    permissions: { group: true, admin: true },

    async execute(ctx) {
        const { m, isCreator, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isAdmin && !isCreator) return Reply(global.mess.admin);
        delete getGroupObj(m.chat).introText;
        return Reply('✅ Format intro grup dikembalikan ke default.');
    }
};
