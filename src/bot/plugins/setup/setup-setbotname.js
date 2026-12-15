import { formatCard, requireMainSetupAccess, updateSettingsScalar } from './_helper.js';

export default {
    name: 'setbotname',
    category: 'setup',
    commands: ['setbotname', 'aturbotname', 'stbtnm'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, example } = ctx;

        const newName = (text || '').trim();
        if (!newName) {
            return Reply(example('Asta'));
        }
        if (newName.length > 60) {
            return Reply('❌ Nama bot maksimal 60 karakter.');
        }

        const oldName = global._mainConfig?.botname || global.botname || '-';
        updateSettingsScalar('botname', newName);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});

        return Reply(formatCard({
            icon: '🤖',
            title: 'NAMA BOT UTAMA DIUBAH',
            rows: [
                { label: 'Sebelumnya', value: oldName },
                { label: 'Baru', value: newName },
                { label: 'Penyimpanan', value: 'Permanen di database & settings.js' }
            ]
        }));
    }
};
