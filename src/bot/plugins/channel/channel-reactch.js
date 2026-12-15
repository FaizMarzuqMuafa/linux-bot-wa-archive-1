import { replyWithCopy } from '../../../utils/copy-reply.js';
import {
    parseChannelRef,
    reactChannelMessage,
    explainChannelError
} from '../../../services/channel-manager.js';

export default {
    name: 'reactch',
    category: 'channel',
    commands: ['reactch', 'rch', 'reaksich'],
    permissions: { owner: true },
    desc: 'Kirim reaksi emoji ke postingan saluran WhatsApp (owner only)',
    usage: '<link pesan saluran> <emoji>',

    async execute(ctx) {
        const { sock, args, isCreator, usedPrefix, Reply } = ctx;
        if (!isCreator) return Reply(global.mess.owner);

        const pfx = usedPrefix || '.';
        const ref = parseChannelRef(args[0] || '');
        const emoji = args[1] || '👍';

        if (!ref || !ref.serverId) {
            return Reply(
                `ⓘ Kirim link pesan saluran beserta emoji.\n` +
                `> Contoh: \`${pfx}reactch https://whatsapp.com/channel/0029VaXXXXXXXXXX/123 🔥\``
            );
        }

        try {
            const res = await reactChannelMessage(sock, ref, emoji);
            return replyWithCopy(ctx, `✓ Reaksi ${res.emoji} terkirim ke pesan #${res.serverId} (\`${res.jid}\`).`, [{ value: res.jid }]);
        } catch (err) {
            return Reply(`✗ ${explainChannelError(err)}`);
        }
    }
};
