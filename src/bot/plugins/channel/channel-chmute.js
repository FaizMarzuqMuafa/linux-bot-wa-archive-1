import { replyWithCopy } from '../../../utils/copy-reply.js';
import {
    parseChannelRef,
    muteChannel,
    unmuteChannel,
    explainChannelError
} from '../../../services/channel-manager.js';

export default {
    name: 'chmute',
    category: 'channel',
    commands: [
        'chmute', 'mutech', 'bisukanch',
        'chunmute', 'unmutech', 'bunyikanch'
    ],
    permissions: { owner: true },
    desc: 'Bisukan atau aktifkan notifikasi saluran WhatsApp (owner only)',
    usage: '<link saluran>',

    async execute(ctx) {
        const { sock, command, args, isCreator, usedPrefix, Reply } = ctx;
        if (!isCreator) return Reply(global.mess.owner);

        const pfx = usedPrefix || '.';
        const cmd = String(command || '').toLowerCase();
        const isUnmute = ['chunmute', 'unmutech', 'bunyikanch'].includes(cmd);
        const ref = parseChannelRef(args[0] || '');

        if (!ref) {
            return Reply(
                `ⓘ Kirim link atau JID saluran.\n` +
                `> Contoh: \`${pfx}${cmd} https://whatsapp.com/channel/0029VaXXXXXXXXXX\``
            );
        }

        try {
            const md = isUnmute
                ? await unmuteChannel(sock, ref)
                : await muteChannel(sock, ref);
            return replyWithCopy(ctx,
                isUnmute
                    ? `✓ Notifikasi saluran *${md.name === '-' ? 'WhatsApp' : md.name}* (\`${md.id}\`) diaktifkan kembali.`
                    : `✓ Saluran *${md.name === '-' ? 'WhatsApp' : md.name}* (\`${md.id}\`) berhasil dibisukan.`,
                [{ value: md.id }]
            );
        } catch (err) {
            return Reply(`✗ ${explainChannelError(err)}`);
        }
    }
};
