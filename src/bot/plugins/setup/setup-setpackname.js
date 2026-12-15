import { formatCard, requireMainSetupAccess, updateSettingsScalar } from './_helper.js';

export default {
    name: 'setpackname',
    category: 'setup',
    commands: ['setpackname', 'aturpackname', 'stpcnm'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, example } = ctx;

        const newPack = (text || '').trim();
        if (!newPack) {
            return Reply(example('Asta Sticker'));
        }
        if (newPack.length > 60) {
            return Reply('❌ Packname maksimal 60 karakter.');
        }

        const oldPack = global._mainConfig?.packname || global.packname || '-';
        updateSettingsScalar('packname', newPack);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});

        return Reply(formatCard({
            icon: '🖼️',
            title: 'PACKNAME STIKER BOT UTAMA DIUBAH',
            rows: [
                { label: 'Sebelumnya', value: oldPack },
                { label: 'Baru', value: newPack },
                { label: 'Info', value: 'Otomatis dipakai saat membuat stiker baru' },
                { label: 'Penyimpanan', value: 'Permanen di database & settings.js' }
            ]
        }));
    }
};
