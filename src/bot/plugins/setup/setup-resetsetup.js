import {
    MAIN_DEFAULT_CONFIG,
    formatCard,
    requireMainSetupAccess,
    updateSettingsScalar,
    updateSettingsImage,
    updateSettingsPayment,
    updateIdentityChannel,
    clearIdentityOverrides,
    clearMediaCaches
} from './_helper.js';

export default {
    name: 'resetsetup',
    category: 'setup',
    commands: ['resetsetup', 'aturresetsetup', 'rststp'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, args, Reply, database, usedPrefix } = ctx;

        const confirm = (args[0] || '').toLowerCase();
        if (confirm !== 'confirm' && confirm !== 'ya' && confirm !== 'yes') {
            return Reply(formatCard({
                icon: '⚠️',
                title: 'KONFIRMASI RESET CONFIG BOT UTAMA',
                body:
                    `Tindakan ini akan mengembalikan Nama Bot, Nama Owner, Email, Packname, Author, ASCII Name, Header Pesan, Channel, Global Image, Global Payment, dan status Audio Menu bot utama ke pengaturan default.\n\n` +
                    `Ketik \`${usedPrefix}resetsetup confirm\` untuk melanjutkan.`
            }));
        }

        updateSettingsScalar('botname', MAIN_DEFAULT_CONFIG.botname);
        updateSettingsScalar('namaOwner', MAIN_DEFAULT_CONFIG.namaOwner);
        updateSettingsScalar('email', MAIN_DEFAULT_CONFIG.email);
        updateSettingsScalar('packname', MAIN_DEFAULT_CONFIG.packname);
        updateSettingsScalar('author', MAIN_DEFAULT_CONFIG.author);
        updateSettingsScalar('asciiName', MAIN_DEFAULT_CONFIG.asciiName);
        updateSettingsScalar('asciiFont', MAIN_DEFAULT_CONFIG.asciiFont);
        updateSettingsScalar('messHeader', MAIN_DEFAULT_CONFIG.messHeader);
        updateSettingsScalar('audiomenu', MAIN_DEFAULT_CONFIG.audiomenu, { isBoolean: true });
        updateSettingsImage({ ...MAIN_DEFAULT_CONFIG.image });
        updateSettingsPayment({ ...MAIN_DEFAULT_CONFIG.payment });
        updateIdentityChannel({ ...MAIN_DEFAULT_CONFIG.channel });
        clearIdentityOverrides();

        if (!global.db.settings) global.db.settings = {};
        global.db.settings.audiomenu = true;
        global.db.settings.replyStyle = 1;
        clearMediaCaches();
        try { await database.write(global.db); } catch (_) {}

        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        return Reply(formatCard({
            icon: '🔄',
            title: 'CONFIG BOT UTAMA DIRESET',
            rows: [
                { label: 'Nama Bot', value: MAIN_DEFAULT_CONFIG.botname },
                { label: 'Nama Owner', value: MAIN_DEFAULT_CONFIG.namaOwner },
                { label: 'Email Owner', value: MAIN_DEFAULT_CONFIG.email },
                { label: 'Packname', value: MAIN_DEFAULT_CONFIG.packname },
                { label: 'Author Stiker', value: MAIN_DEFAULT_CONFIG.author },
                { label: 'ASCII Name', value: MAIN_DEFAULT_CONFIG.asciiName },
                { label: 'Channel', value: MAIN_DEFAULT_CONFIG.channel.name },
                { label: 'Audio Menu', value: '🟢 Aktif (ON)' }
            ],
            footer: 'Nomor owner utama tidak diubah demi keamanan akses owner.'
        }));
    }
};
