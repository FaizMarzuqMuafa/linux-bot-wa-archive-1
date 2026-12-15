import { formatCard, requireMainSetupAccess, updateSettingsScalar } from './_helper.js';

export default {
    name: 'setheader',
    category: 'setup',
    commands: ['setheader', 'aturheader', 'sthdr'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, usedPrefix } = ctx;

        const raw = (text || '').trim();
        if (!raw) {
            const cur = global._mainConfig?.messHeader || `${String(global._mainConfig?.botname || 'ASTA').toUpperCase()} (auto)`;
            return Reply(formatCard({
                icon: '🏷️',
                title: 'ATUR HEADER PESAN SISTEM',
                body:
                    `Header saat ini: *${cur}*\n\n` +
                    `◦ Ubah header kustom: \`${usedPrefix}setheader ASTA BOT\`\n` +
                    `◦ Kembalikan otomatis mengikuti nama bot: \`${usedPrefix}setheader auto\``
            }));
        }

        const isReset = raw.toLowerCase() === 'auto' || raw.toLowerCase() === 'reset';
        if (!isReset && raw.length > 40) {
            return Reply('❌ Header pesan maksimal 40 karakter.');
        }

        const nextVal = isReset ? '' : raw;
        const oldVal = global._mainConfig?.messHeader || `${String(global._mainConfig?.botname || 'ASTA').toUpperCase()} (auto)`;
        updateSettingsScalar('messHeader', nextVal);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});

        const effective = nextVal || `${String(global._mainConfig?.botname || 'ASTA').toUpperCase()} (auto)`;
        return Reply(formatCard({
            icon: '🏷️',
            title: 'HEADER PESAN SISTEM DIUBAH',
            rows: [
                { label: 'Sebelumnya', value: oldVal },
                { label: 'Efektif', value: effective },
                { label: 'Penyimpanan', value: 'Permanen di database & settings.js' }
            ]
        }));
    }
};
