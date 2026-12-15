import { formatCard } from './_helper.js';

export default {
    name: 'linkgc',
    category: 'group',
    commands: ['linkgc', 'gruplinkgc', 'lnkgc'],
    permissions: { group: true, botAdmin: true },

    async execute(ctx) {
        const { sock, m, Reply } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        if (!m.isBotAdmin) return Reply(global.mess.botAdmin);
        const code = await sock.groupInviteCode(m.chat);
        return Reply(formatCard({
            icon: '🔗',
            title: 'LINK INVITE GRUP',
            rows: [
                { label: 'Grup', value: m.metadata?.subject || m.chat },
                { label: 'Link', value: `https://chat.whatsapp.com/${code}` }
            ]
        }));
    }
};
