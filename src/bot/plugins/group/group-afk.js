export default {
    name: 'afk',
    category: 'group',
    commands: ['afk', 'grupafk', 'afkgr'],
    permissions: { group: true },

    async execute(ctx) {
        const { sock, m, text, isCreator, Reply, moment, setAfk } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);

        const reason = text && text.trim().length > 0 ? text.trim() : 'Tanpa Alasan';
        setAfk(m.sender, reason);

        const timeStr = moment().tz('Asia/Jakarta').format('HH:mm:ss');
        await sock.sendMessage(m.chat, { react: { text: '💤', key: m.key } }).catch(() => {});

        return Reply(
            `\`⌜ Mode AFK 💤 ⌟\`\n> ◦ *User :* @${m.sender.split('@')[0]}\n> ◦ *Alasan :* ${reason}\n> ◦ *Waktu :* ${timeStr} WIB\n\n> ◦ *Info :* Jangan tag dia sampai kembali! Status AFK otomatis mati saat mengirim pesan lagi.`,
            [m.sender]
        );
    }
};
