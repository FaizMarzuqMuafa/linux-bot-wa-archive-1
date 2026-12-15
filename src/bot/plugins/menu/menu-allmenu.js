import customReact from '../../../services/custom-react.js';

export default {
    name: 'allmenu',
    category: 'menu',
    commands: ['allmenu', 'semuamenu', 'allmn'],

    async execute(ctx) {
        const { sock, m, command, text, Reply, menureply, sendMenuAudio, formatWithPrefix } = ctx;
        const hasCustomReact = customReact.hasCustomReactFor(sock, command || 'allmenu');

        if (!hasCustomReact) {
            await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        }
        try {
            await menureply(global.allmenu, { isAllMenu: true });
            await sendMenuAudio();
            if (!hasCustomReact) {
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            }
        } catch (e) {
            await Reply(formatWithPrefix(global.allmenu));
            await sendMenuAudio();
            if (!hasCustomReact) {
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            }
        }
        return true;
    }
};
