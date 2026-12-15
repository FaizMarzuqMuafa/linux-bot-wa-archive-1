import { replyWithCopy } from '../../../utils/copy-reply.js';
import {
    parseChannelRef,
    followChannel,
    unfollowChannel,
    explainChannelError
} from '../../../services/channel-manager.js';

export default {
    name: 'chfollow',
    category: 'channel',
    commands: [
        'chfollow', 'followch', 'ikutch',
        'chunfollow', 'unfollowch', 'batalikutch'
    ],
    permissions: { owner: true },
    desc: 'Ikuti atau berhenti mengikuti saluran WhatsApp (owner only)',
    usage: '<link saluran>',

    async execute(ctx) {
        const { sock, command, args, isCreator, usedPrefix, Reply } = ctx;
        if (!isCreator) return Reply(global.mess.owner);

        const pfx = usedPrefix || '.';
        const cmd = String(command || '').toLowerCase();
        const isUnfollow = ['chunfollow', 'unfollowch', 'batalikutch'].includes(cmd);
        const ref = parseChannelRef(args[0] || '');

        if (!ref) {
            return Reply(
                `ⓘ Kirim link atau JID saluran.\n` +
                `> Contoh: \`${pfx}${cmd} https://whatsapp.com/channel/0029VaXXXXXXXXXX\``
            );
        }

        try {
            const md = isUnfollow
                ? await unfollowChannel(sock, ref)
                : await followChannel(sock, ref);
            return replyWithCopy(ctx,
                isUnfollow
                    ? `✓ Berhasil berhenti mengikuti saluran *${md.name === '-' ? 'WhatsApp' : md.name}* (\`${md.id}\`).`
                    : `✓ Berhasil mengikuti saluran *${md.name === '-' ? 'WhatsApp' : md.name}* (\`${md.id}\`).`,
                [{ value: md.id }]
            );
        } catch (err) {
            return Reply(`✗ ${explainChannelError(err)}`);
        }
    }
};
