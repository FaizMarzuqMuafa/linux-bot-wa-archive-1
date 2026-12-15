import { formatCard, getGroupObj } from './_helper.js';

export default {
    name: 'intro',
    category: 'group',
    commands: ['intro', 'grupintro', 'intr'],
    permissions: { group: true },

    async execute(ctx) {
        const { m, body, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        const intro = getGroupObj(m.chat).introText || `Nama:\nUmur:\nAsal Kota:\nHobi:\nGender:`;
        return Reply(formatCard({ icon: '👋', title: 'FORMAT INTRO MEMBER', body: intro }));
    }
};
