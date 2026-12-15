import { replyWithCopy } from '../../../utils/copy-reply.js';
import {
    parseChannelRef,
    getChannelMetadata,
    explainChannelError
} from '../../../services/channel-manager.js';

export default {
    name: 'chinfo',
    category: 'channel',
    commands: ['chinfo', 'infoch', 'cekch'],
    desc: 'Lihat info & ID saluran WhatsApp dari link atau JID @newsletter',
    usage: '<link saluran>',

    async execute(ctx) {
        const { sock, args, usedPrefix, Reply } = ctx;
        const pfx = usedPrefix || '.';
        const raw = args[0] || '';
        const ref = parseChannelRef(raw);

        if (!ref) {
            return Reply(
                `ⓘ Kirim link atau JID saluran.\n` +
                `> Contoh: \`${pfx}chinfo https://whatsapp.com/channel/0029VaXXXXXXXXXX\``
            );
        }

        try {
            const md = await getChannelMetadata(sock, ref);
            const dateStr = md.created
                ? new Date(md.created * 1000).toLocaleDateString('id-ID', {
                    timeZone: 'Asia/Jakarta',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric'
                })
                : '-';
            const inviteLink = md.invite ? `https://whatsapp.com/channel/${md.invite}` : '-';
            const lines = [
                '`📢 INFO SALURAN WHATSAPP`',
                `> ◦ *Nama:* ${md.name}${md.verified ? ' ✓' : ''}`,
                `> ◦ *Pengikut:* ${md.partial ? (md.subsText || '-') : md.subs.toLocaleString('id-ID')}`,
                `> ◦ *Dibuat:* ${dateStr}`,
                md.partial ? '> ◦ _Tanggal dibuat dan peran bot tidak bisa dibaca dari WhatsApp._' : null,
                md.role ? `> ◦ *Peran Bot:* ${md.role.toLowerCase()}` : null,
                `> ◦ *Link:* ${inviteLink}`,
                `> ◦ *ID (JID):* \`${md.id}\``,
                md.desc ? `\n📝 *Deskripsi:*\n${md.desc.length > 300 ? `${md.desc.slice(0, 299)}…` : md.desc}` : null
            ].filter(Boolean);

            return replyWithCopy(ctx, lines.join('\n'), [{ value: md.id }]);
        } catch (err) {
            return Reply(`✗ ${explainChannelError(err)}`);
        }
    }
};
