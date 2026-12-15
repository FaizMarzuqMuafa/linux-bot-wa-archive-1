import customReact from '../../../services/custom-react.js';
import menuRegistry from '../../../services/menu-registry.js';

export default {
    name: 'menu-categories',
    category: 'menu',
    commands: [
        'menu-owner', 'menuowner', 'mnow',
        'menu-setup', 'menusetup', 'mnstp',
        'menu-group', 'menugroup', 'mngrp',
        'menu-jagagrup', 'menujagagrup', 'mnjaga',
        'menu-channel', 'menuchannel', 'mnch',
        'menu-inspector', 'menuinspector', 'mnins',
        'menu-ai', 'menuai', 'mnai',
        'menu-download', 'menudownload', 'mndl',
        'menu-search', 'menusearch', 'mnsrc',
        'menu-sticker', 'menusticker', 'mnstk',
        'menu-maker', 'menumaker', 'mnmkr',
        'menu-tools', 'menutools', 'mntls',
        'menu-rich', 'menurich', 'mnrch',
        'menu-game', 'menugame', 'mngm',
        'menu-am', 'menuam', 'mnam',
        'menu-stalk', 'menustalk', 'mnslk',
        'menu-islami', 'menuislami', 'mnisl',
        'menu-extra', 'menuextra', 'mnext',
        'menu-prem', 'menuprem', 'mnprm'
    ],

    async execute(ctx) {
        const { sock, m, command, Reply, menureply, formatWithPrefix } = ctx;
        const hasCustomReact = customReact.hasCustomReactFor(sock, command || 'menu');

        if (!hasCustomReact) {
            await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        }
        try {
            const def = menuRegistry.getCategoryByInput(command);
            const block = def ? menuRegistry.getCategoryText(def.cmd) : '';
            if (def && block) {
                await menureply(block, { focus: def.cmd || def.folder });
            } else {
                await menureply('', { isMainMenu: true });
            }
            if (!hasCustomReact) {
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            }
        } catch (err) {
            console.log('menu-categories error:', err.message);
            await Reply(formatWithPrefix(global.mainmenu || global.allmenu));
            if (!hasCustomReact) {
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            }
        }
        return true;
    }
};
