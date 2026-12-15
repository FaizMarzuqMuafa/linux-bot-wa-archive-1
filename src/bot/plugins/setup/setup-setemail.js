import { formatCard, toMono, requireMainSetupAccess, updateSettingsScalar } from './_helper.js';

export default {
    name: 'setemail',
    category: 'setup',
    commands: ['setemail', 'aturemail', 'steml'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, example } = ctx;

        const newEmail = (text || '').trim();
        if (!newEmail) {
            return Reply(example('admin@asta.tech'));
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) || newEmail.length > 100) {
            return Reply('❌ Format email tidak valid. Contoh: `admin@asta.tech`');
        }

        const oldEmail = global._mainConfig?.email || global.email || global.cpanelEmail?.defaultEmail || '-';
        updateSettingsScalar('email', newEmail);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});

        return Reply(formatCard({
            icon: '📧',
            title: 'EMAIL OWNER BOT DIUBAH',
            rows: [
                { label: 'Sebelumnya', value: toMono(oldEmail) },
                { label: 'Baru', value: toMono(newEmail) },
                { label: 'Penyimpanan', value: 'Permanen di database & settings.js' }
            ]
        }));
    }
};
