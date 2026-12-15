import customReact from '../../../services/custom-react.js';
import menuRegistry from '../../../services/menu-registry.js';

// Indonesian / colloquial synonyms → the canonical category key understood by menu-registry.
// Anything not listed here is resolved directly by the registry (folder name, `menu-xxx` command,
// global key or title), so new plugins are reachable through `.menu <sub>` without any code change.
const SUB_ALIASES = {
    grup: 'group', gc: 'group', manager: 'group', 'group-manager': 'group',
    jaga: 'jagagrup', anti: 'jagagrup', guard: 'jagagrup', pengamanan: 'jagagrup', keamanan: 'jagagrup',
    creator: 'owner', admin: 'owner', system: 'owner',
    dl: 'download', unduh: 'download', downloader: 'download',
    cari: 'search', pencarian: 'search',
    gemini: 'ai', chatgpt: 'ai', translate: 'ai',
    premium: 'prem', vip: 'prem',
    amprem: 'am', motion: 'am', 'menu-am': 'am', menuam: 'am',
    make: 'maker', edit: 'maker',
    stiker: 'sticker', brat: 'sticker',
    tool: 'tools', alat: 'tools', utility: 'tools',
    stalker: 'stalk',
    islam: 'islami', agama: 'islami',
    games: 'game', permainan: 'game', quiz: 'game', kuis: 'game',
    extras: 'extra', baru: 'extra', new: 'extra',
    richgame: 'rich', richapps: 'rich', ui: 'rich',
    lid: 'inspector', jid: 'inspector',
    rename: 'setup', config: 'setup', setupbot: 'setup',
    saluran: 'channel', ch: 'channel',
    semua: 'all', allmenu: 'all', full: 'all'
};

export default {
    name: 'menu',
    category: 'menu',
    commands: ['menu', 'daftarmenu', 'menume'],

    async execute(ctx) {
        const { sock, m, args, command, Reply, menureply, sendMenuAudio, formatWithPrefix } = ctx;
        const hasCustomReact = customReact.hasCustomReactFor(sock, command || 'menu');

        if (!hasCustomReact) {
            await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        }
        try {
            const sub = (args[0] || '').trim().toLowerCase();
            const key = SUB_ALIASES[sub] || sub;
            const def = sub ? menuRegistry.getCategoryByInput(key) : null;
            const block = def ? menuRegistry.getCategoryText(key) : '';

            if (block) {
                await menureply(block, def.all ? { isAllMenu: true } : { focus: def.cmd || def.folder });
                if (def.all) await sendMenuAudio();
            } else {
                await menureply('', { isMainMenu: true });
                await sendMenuAudio();
            }

            if (!hasCustomReact) {
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            }
        } catch (err) {
            console.log('menu error:', err.message);
            await Reply(formatWithPrefix(global.mainmenu || global.allmenu));
            await sendMenuAudio();
            if (!hasCustomReact) {
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            }
        }
        return true;
    }
};
