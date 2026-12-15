
function ensureSettings() {
    if (!global.db) global.db = {};
    if (!global.db.settings || typeof global.db.settings !== 'object') {
        global.db.settings = {};
    }
    return global.db.settings;
}

function ensureGroup(chatId) {
    if (!global.db) global.db = {};
    if (!global.db.groups || typeof global.db.groups !== 'object') {
        global.db.groups = {};
    }
    if (!global.db.groups[chatId] || typeof global.db.groups[chatId] !== 'object') {
        global.db.groups[chatId] = {};
    }
    return global.db.groups[chatId];
}

const BOT_TOGGLE_ITEMS = [
    {
        num: 1,
        key: 'autoread',
        scope: 'bot',
        label: 'Auto Read',
        aliases: ['autoread', 'read'],
        isEnabled: () => ensureSettings().autoread === true,
        apply: (enabled) => {
            ensureSettings().autoread = Boolean(enabled);
        }
    },
    {
        num: 2,
        key: 'autotyping',
        scope: 'bot',
        label: 'Auto Typing',
        aliases: ['autotyping', 'typing'],
        isEnabled: () => ensureSettings().autotyping === true,
        apply: (enabled) => {
            ensureSettings().autotyping = Boolean(enabled);
        }
    },
    {
        num: 3,
        key: 'readsw',
        scope: 'bot',
        label: 'Auto Read SW',
        aliases: ['readsw', 'autoreadsw'],
        isEnabled: () => ensureSettings().readsw === true,
        apply: (enabled) => {
            ensureSettings().readsw = Boolean(enabled);
        }
    },
    {
        num: 4,
        key: 'antidelete',
        scope: 'bot',
        label: 'Anti Delete Pesan',
        aliases: ['antidelete'],
        isEnabled: () => ensureSettings().antidelete === true,
        apply: (enabled) => {
            ensureSettings().antidelete = Boolean(enabled);
        }
    },
    {
        num: 5,
        key: 'anticall',
        scope: 'bot',
        label: 'Anti Call',
        aliases: ['anticall'],
        isEnabled: () => {
            const val = ensureSettings().anticall;
            return Boolean(val && val !== 'off');
        },
        apply: (enabled) => {
            ensureSettings().anticall = enabled ? true : false;
        }
    },
    {
        num: 6,
        key: 'autobio',
        scope: 'bot',
        label: 'Auto Bio Uptime',
        aliases: ['autobio'],
        isEnabled: () => ensureSettings().autobio === true,
        apply: (enabled) => {
            ensureSettings().autobio = Boolean(enabled);
        }
    },
    {
        num: 7,
        key: 'autoreactsw',
        scope: 'bot',
        label: 'Auto React SW',
        aliases: ['autoreactsw', 'reactsw'],
        isEnabled: () => Boolean(ensureSettings().autoreactsw),
        apply: (enabled) => {
            const settings = ensureSettings();
            if (enabled) {
                settings.autoreactsw = typeof settings.autoreactsw === 'string' && settings.autoreactsw ? settings.autoreactsw : '❤️';
            } else {
                settings.autoreactsw = false;
            }
        }
    },
    {
        num: 8,
        key: 'audiomenu',
        scope: 'bot',
        label: 'Audio Menu',
        aliases: ['audiomenu', 'setaudiomenu'],
        isEnabled: () => ensureSettings().audiomenu !== false,
        apply: (enabled) => {
            ensureSettings().audiomenu = Boolean(enabled);
        }
    },
    {
        num: 9,
        key: 'isPublic',
        scope: 'bot',
        label: 'Mode Public',
        aliases: ['public', 'ispublic', 'modepublic'],
        isEnabled: () => ensureSettings().isPublic !== false,
        apply: (enabled) => {
            ensureSettings().isPublic = Boolean(enabled);
        }
    },
    {
        num: 10,
        key: 'notifUpdate',
        scope: 'bot',
        label: 'Notif Update GitHub',
        aliases: ['notifupdate', 'update'],
        isEnabled: () => ensureSettings().notifUpdate === true,
        apply: (enabled) => {
            ensureSettings().notifUpdate = Boolean(enabled);
        }
    },
    {
        num: 11,
        key: 'autobackup',
        scope: 'bot',
        label: 'Auto Backup DB',
        aliases: ['autobackup', 'backup'],
        isEnabled: () => Boolean(ensureSettings().autoBackup?.enabled),
        apply: (enabled) => {
            const settings = ensureSettings();
            if (!settings.autoBackup || typeof settings.autoBackup !== 'object') {
                settings.autoBackup = {};
            }
            settings.autoBackup.enabled = Boolean(enabled);
            import('../core/scheduler.js').then((mod) => {
                const sched = mod.default ?? mod;
                sched.saveAutoBackupConfig?.({ enabled: Boolean(enabled) });
                sched.syncAutoBackupTimer?.();
            }).catch(() => {});
        }
    },
    {
        num: 12,
        key: 'customreact',
        scope: 'bot',
        label: 'Custom Auto-React',
        aliases: ['customreact'],
        isEnabled: () => Boolean(global.db?.custom_react?.enabled),
        apply: (enabled, { sock } = {}) => {
            if (!global.db) global.db = {};
            if (!global.db.custom_react || typeof global.db.custom_react !== 'object') {
                global.db.custom_react = { enabled: false, stickers: {}, rules: {} };
            }
            global.db.custom_react.enabled = Boolean(enabled);
            import('./custom-react.js').then((mod) => {
                const svc = mod.default ?? mod;
                const cur = svc.getConfig(sock);
                svc.saveConfig(sock, { ...cur, enabled: Boolean(enabled) });
            }).catch(() => {});
        }
    }
];

function makeGroupItem(num, key, label, aliases = []) {
    return {
        num,
        key,
        scope: 'group',
        label,
        aliases: [key.toLowerCase(), label.toLowerCase(), ...aliases.map((a) => a.toLowerCase())],
        isEnabled: (_sock, chatId) => {
            const g = global.db?.groups?.[chatId];
            if (!g) return false;
            if (key === 'antiswgc') return g.antiswgc === true || g.antiswgc === 'delete';
            if (key === 'antiswgc_kick') return g.antiswgc_kick === true || g.antiswgc === 'kick';
            if (key === 'antitagsw') return g.antitagsw === true || g.antitagsw === 'delete';
            if (key === 'antitagswkick') return g.antitagswkick === true || g.antitagsw === 'kick';
            return g[key] === true;
        },
        apply: (enabled, { chatId } = {}) => {
            const g = ensureGroup(chatId);
            g[key] = Boolean(enabled);
            if (key === 'levelupNotif') {
                g.levelupNotifExplicit = true;
            }
        }
    };
}

const GROUP_TOGGLE_ITEMS = [
    makeGroupItem(13, 'welcome', 'Welcome Message'),
    makeGroupItem(14, 'left', 'Left Message'),
    makeGroupItem(15, 'antilink', 'Anti Link (Kick)', ['antilink kick']),
    makeGroupItem(16, 'antilink2', 'Anti Link (Hapus)', ['antilink remove']),
    makeGroupItem(17, 'antilinkWa', 'Anti Link WA', ['antilink wa']),
    makeGroupItem(18, 'antilinkAll', 'Anti Link All', ['antilink all']),
    makeGroupItem(19, 'antihidetag', 'Anti Hidetag'),
    makeGroupItem(20, 'antibadword', 'Anti Badword', ['antitoxic']),
    makeGroupItem(21, 'antiswgc', 'Anti SWGC (Hapus)', ['antiswgc delete']),
    makeGroupItem(22, 'antiswgc_kick', 'Anti SWGC (Kick)', ['antiswgckick', 'antiswgc kick']),
    makeGroupItem(23, 'antitagsw', 'Anti Tag SW (Hapus)', ['antitagsw delete']),
    makeGroupItem(24, 'antitagswkick', 'Anti Tag SW (Kick)', ['antitagsw kick']),
    makeGroupItem(25, 'antisticker', 'Anti Sticker', ['anti sticker']),
    makeGroupItem(26, 'antidocument', 'Anti Document', ['anti document']),
    makeGroupItem(27, 'antivirtex', 'Anti Virtex', ['anti virtex']),
    makeGroupItem(28, 'antispam', 'Anti Spam', ['anti spam']),
    makeGroupItem(29, 'antijudol', 'Anti Judol', ['anti judol']),
    makeGroupItem(30, 'antiphising', 'Anti Phising', ['anti phising']),
    makeGroupItem(31, 'levelupNotif', 'Level Up Notif Grup', ['levelup', 'levelupnotif', 'autolevelup', 'notiflevelup', 'levelupgrup']),
    makeGroupItem(32, 'mute', 'Mute Grup', ['mutegrup'])
];

const ALL_TOGGLE_ITEMS = [...BOT_TOGGLE_ITEMS, ...GROUP_TOGGLE_ITEMS];
const BY_NUM = new Map(ALL_TOGGLE_ITEMS.map((item) => [item.num, item]));
const BY_ALIAS = new Map();
for (const item of ALL_TOGGLE_ITEMS) {
    BY_ALIAS.set(item.key.toLowerCase(), item);
    for (const alias of item.aliases || []) {
        const clean = String(alias).trim().toLowerCase();
        if (clean && !BY_ALIAS.has(clean)) BY_ALIAS.set(clean, item);
    }
}

function parseToggleTargets(rawText = '') {
    const clean = String(rawText || '').trim();
    if (!clean) return { items: [], unknown: [] };

    const rawTokens = clean.split(/[\s,]+/).map((t) => t.trim()).filter(Boolean);
    const seenNums = new Set();
    const items = [];
    const unknown = [];

    const pushItem = (item) => {
        if (!item || seenNums.has(item.num)) return;
        seenNums.add(item.num);
        items.push(item);
    };

    for (const token of rawTokens) {
        const lower = token.toLowerCase();
        if (lower === 'allbot') {
            BOT_TOGGLE_ITEMS.forEach(pushItem);
            continue;
        }
        if (lower === 'allgrup' || lower === 'allgroup') {
            GROUP_TOGGLE_ITEMS.forEach(pushItem);
            continue;
        }
        if (lower === 'all') {
            ALL_TOGGLE_ITEMS.forEach(pushItem);
            continue;
        }

        const rangeMatch = lower.match(/^(\d+)-(\d+)$/);
        if (rangeMatch) {
            const start = Number(rangeMatch[1]);
            const end = Number(rangeMatch[2]);
            const lo = Math.min(start, end);
            const hi = Math.max(start, end);
            if (hi - lo > 50) {
                unknown.push(token);
                continue;
            }
            let matchedAny = false;
            for (let n = lo; n <= hi; n++) {
                const found = BY_NUM.get(n);
                if (found) {
                    pushItem(found);
                    matchedAny = true;
                }
            }
            if (!matchedAny) unknown.push(token);
            continue;
        }

        if (/^\d+$/.test(lower)) {
            const found = BY_NUM.get(Number(lower));
            if (found) pushItem(found);
            else unknown.push(token);
            continue;
        }

        const foundAlias = BY_ALIAS.get(lower);
        if (foundAlias) {
            pushItem(foundAlias);
        } else {
            unknown.push(token);
        }
    }

    return { items, unknown };
}

function applyToggleBatch({ rawText, enabled, isCreator = false, isGroup = false, isAdmin = false, sock = null, chatId = '' }) {
    const { items, unknown } = parseToggleTargets(rawText);
    const updated = [];
    const denied = [];

    for (const item of items) {
        if (item.scope === 'bot' && !isCreator) {
            denied.push({ item, reason: 'Khusus Owner' });
            continue;
        }
        if (item.scope === 'group') {
            if (!isGroup) {
                denied.push({ item, reason: 'Khusus Grup' });
                continue;
            }
            if (!isAdmin && !isCreator) {
                denied.push({ item, reason: 'Khusus Admin Grup' });
                continue;
            }
        }
        item.apply(Boolean(enabled), { sock, chatId });
        updated.push(item);
    }

    return { updated, denied, unknown };
}

export {
    BOT_TOGGLE_ITEMS,
    GROUP_TOGGLE_ITEMS,
    ALL_TOGGLE_ITEMS,
    parseToggleTargets,
    applyToggleBatch
};

export default {
    BOT_TOGGLE_ITEMS,
    GROUP_TOGGLE_ITEMS,
    ALL_TOGGLE_ITEMS,
    parseToggleTargets,
    applyToggleBatch
};
