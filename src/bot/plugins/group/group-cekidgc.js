import { replyWithCopy } from '../../../utils/copy-reply.js';
import { withTimeout } from '../../../utils/with-timeout.js';

export default {
    name: 'cekidgc',
    category: 'group',
    commands: ['cekidgc', 'idgc', 'cekidgrup'],
    desc: 'Lihat ID grup ini atau ID grup dari link undangan',
    usage: '[link grup]',

    async execute(ctx) {
        const { sock, m, args, usedPrefix, Reply } = ctx;
        const input = args.join(' ').trim() || String(m.quoted?.body || '').trim();
        const code = input.match(/chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/i)?.[1];

        if (!code) {
            // Di dalam grup ID sudah ada di pesan, tidak perlu query ke server.
            if (m.isGroup && !args.length) return replyWithCopy(ctx, `*ID Grup:*\n\`${m.chat}\``, [{ value: m.chat }]);
            return Reply(`ⓘ Ketik di dalam grup, atau kirim link.\n> Contoh: \`${usedPrefix || '.'}cekidgc https://chat.whatsapp.com/xxxxx\``);
        }

        try {
            const info = await withTimeout(sock.groupGetInviteInfo(code), 2800);
            return replyWithCopy(ctx, `*Nama:* ${info.subject || '-'}\n*ID Grup:*\n\`${info.id}\``, [{ value: info.id }]);
        } catch (err) {
            const msg = /timed out/i.test(String(err?.message))
                ? 'WhatsApp tidak merespons, coba lagi.'
                : 'Link tidak valid, sudah direset, atau tidak bisa diakses.';
            return Reply(`✗ ${msg}`);
        }
    }
};
