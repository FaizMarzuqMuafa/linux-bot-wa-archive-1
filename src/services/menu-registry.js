// Dynamic menu source. Instead of hand-maintaining every command list, the menu is derived
// straight from the loaded plugin registry: each plugin folder becomes a category ("grub"),
// every category exposes its canonical commands sorted alphabetically, and any folder that is
// not part of the curated layout is auto-promoted into its own category. Because the source of
// truth is the live registry, a hot-reload instantly flows through to the rendered menu.

import fs from 'node:fs';
import path from 'node:path';
import { chunkCommands } from '../utils/command-aliases.js';
import * as pluginLoader from '../core/plugins.js';

function getLoader() {
    return pluginLoader;
}

// Curated category layout. `folder` binds a menu command to a plugin folder; `filter` selects a
// curated subset; `premium` gathers tagged premium commands across every folder.
const MENU_DEFS = [
    { cmd: 'allmenu', globalKey: 'allmenu', all: true, title: 'All Menu', emoji: '◈', desc: 'Seluruh perintah aktif bot', group: 'main' },

    { cmd: 'menu-owner', globalKey: 'menuowner', folder: 'owner', title: 'Owner & System', emoji: '♛', desc: 'Kontrol owner, plugin & diagnostik', group: 'main' },
    { cmd: 'menu-setup', globalKey: 'menusetup', folder: 'setup', title: 'Setup Bot', emoji: '⚙', desc: 'Nama bot, owner, thumb, pay & audio', group: 'main' },
    { cmd: 'menu-group', globalKey: 'menugroup', folder: 'group', title: 'Group Manager', emoji: '⌘', desc: 'Manajemen grup, absen, sider & info', group: 'main' },
    { cmd: 'menu-jagagrup', globalKey: 'menujagagrup', folder: 'group', filter: 'jaga', title: 'Group Guard', emoji: '⛨', desc: 'Anti-link, spam, badword & proteksi', group: 'main' },
    { cmd: 'menu-channel', globalKey: 'menuchannel', folder: 'channel', title: 'WA Channel', emoji: '◉', desc: 'Info, follow, mute & react saluran', group: 'main' },
    { cmd: 'menu-inspector', globalKey: 'menuinspector', folder: 'inspector', title: 'LID & Inspector', emoji: '▤', desc: 'Cek LID, JID & capture pesan', group: 'main' },

    { cmd: 'menu-ai', globalKey: 'menuai', folder: 'ai', title: 'AI & Translate', emoji: '◆', desc: 'Asisten AI, STT & terjemahan', group: 'feature' },
    { cmd: 'menu-download', globalKey: 'menudownload', folder: 'downloader', title: 'Downloader', emoji: '▼', desc: 'YouTube, TikTok, IG, Spotify & media', group: 'feature' },
    { cmd: 'menu-search', globalKey: 'menusearch', folder: 'search', title: 'Search & Info', emoji: '⌕', desc: 'Lirik, Pinterest, TikTok & YTS', group: 'feature' },
    { cmd: 'menu-sticker', globalKey: 'menusticker', folder: 'sticker', title: 'Sticker Lab', emoji: '◩', desc: 'Sticker, Brat, QC, EmojiMix & Ly', group: 'feature' },
    { cmd: 'menu-maker', globalKey: 'menumaker', folder: 'maker', title: 'Image Maker', emoji: '◐', desc: 'HD, RemoveBG, Sketch, IQC & Canvas', group: 'feature' },
    { cmd: 'menu-tools', globalKey: 'menutools', folder: 'tools', title: 'Tools & Utility', emoji: '⚒', desc: 'RVO/VV, Converter, AudioFX, QR & URL', group: 'feature' },
    { cmd: 'menu-rich', globalKey: 'menurich', folder: 'richgame', filter: 'richutil', title: 'Rich Apps & UI', emoji: '▣', desc: 'Calc, Paint, Code, Note, Pomo & Stats', group: 'feature' },
    { cmd: 'menu-game', globalKey: 'menugame', folder: 'richgame', filter: 'games', title: 'Rich Games & Quiz', emoji: '★', desc: '2048, Chess, Tetris, Tebak & Kuis', group: 'feature' },
    { cmd: 'menu-am', globalKey: 'menuam', folder: 'am', title: 'Alight Motion', emoji: '▲', desc: 'Alight Motion auto bulk & reseller', group: 'feature' },
    { cmd: 'menu-stalk', globalKey: 'menustalk', folder: 'stalk', title: 'Stalker', emoji: '◎', desc: 'WhatsApp & Free Fire stalk', group: 'feature' },
    { cmd: 'menu-islami', globalKey: 'menuislami', folder: 'islami', title: 'Islami', emoji: '☾', desc: 'Al-Quran, Surah, Ayat & Murottal', group: 'feature' },
    { cmd: 'menu-extra', globalKey: 'menuextra', folder: 'extras', title: 'Extras', emoji: '✦', desc: 'Cuaca, JOOX, VTuber, Webtoon & Kahoot', group: 'feature' },
    { cmd: 'menu-prem', globalKey: 'menuprem', premium: true, title: 'Premium', emoji: '◈', desc: 'Fitur khusus pengguna premium', group: 'feature' }
];

const EXCLUDED_FOLDERS = new Set(['menu']);
const PREMIUM_COMMANDS = new Set(['tempo', 'videy', 'asupan', 'bananaai', 'tofigure', 'toprompt']);
const JAGA_SET = new Set(['jagagrup', 'panelgrup', 'cekonoff', 'on', 'off', 'welcome', 'left', 'mutegrup', 'slowmode', 'setopen', 'setclose', 'settheme', 'rulesgrup', 'setrulesgrup', 'addbadword', 'delbadword', 'listbadword']);
const RICHUTIL_SET = new Set(['richcalc', 'richcard', 'richcode', 'richconv', 'richnote', 'richpaint', 'richping', 'richpomo', 'richprofile', 'richstats', 'richtable']);

function compareAlpha(a, b) {
    return String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
}

function uniqueSorted(list) {
    return [...new Set((list || []).filter(Boolean))].sort(compareAlpha);
}

function sanitizeKey(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function titleCase(value) {
    return String(value || '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .trim();
}

function matchesJaga(cmd) {
    return JAGA_SET.has(cmd) || cmd.startsWith('anti');
}

function matchesRichUtil(cmd) {
    return RICHUTIL_SET.has(cmd);
}

function matchesGames(cmd) {
    return !RICHUTIL_SET.has(cmd);
}

function pluginActions(plugin) {
    if (Array.isArray(plugin?.aliasActions) && plugin.aliasActions.length) return plugin.aliasActions;
    return chunkCommands(plugin?.commands || []);
}

function collectFolderCommands() {
    const loader = getLoader();
    const plugins = typeof loader.getLoadedPlugins === 'function' ? loader.getLoadedPlugins() : [];
    const raw = new Map();
    for (const plugin of plugins) {
        const folder = String(plugin?.folder || plugin?.category || 'extras').toLowerCase();
        if (EXCLUDED_FOLDERS.has(folder)) continue;
        if (!raw.has(folder)) raw.set(folder, []);
        for (const action of pluginActions(plugin)) {
            if (action && action.canonical) raw.get(folder).push(action.canonical);
        }
    }
    const out = new Map();
    for (const [folder, commands] of raw) {
        const sorted = uniqueSorted(commands);
        if (sorted.length) out.set(folder, sorted);
    }
    return out;
}

function resolveCommands(def, folderCommands, allCommands) {
    if (def.all) return allCommands;
    if (def.premium) return allCommands.filter((c) => PREMIUM_COMMANDS.has(c));
    const base = folderCommands.get(def.folder) || [];
    if (def.filter === 'jaga') return base.filter(matchesJaga);
    if (def.filter === 'richutil') return base.filter(matchesRichUtil);
    if (def.filter === 'games') return base.filter(matchesGames);
    return base;
}

function buildDefs(folderCommands) {
    const covered = new Set(MENU_DEFS.filter((d) => d.folder).map((d) => d.folder));
    const defs = MENU_DEFS.map((d) => ({ ...d }));
    for (const folder of [...folderCommands.keys()].sort(compareAlpha)) {
        if (covered.has(folder)) continue;
        defs.push({
            cmd: `menu ${folder}`,
            globalKey: `menu${sanitizeKey(folder)}`,
            folder,
            title: `Menu ${titleCase(folder)}`,
            emoji: '📁',
            desc: `Fitur kategori ${folder}`,
            group: 'feature',
            auto: true
        });
    }
    return defs;
}

function buildModel() {
    const folderCommands = collectFolderCommands();
    const allCommands = uniqueSorted([...folderCommands.values()].flat());
    const defs = buildDefs(folderCommands);
    const model = defs.map((def) => ({
        ...def,
        commands: uniqueSorted(resolveCommands(def, folderCommands, allCommands))
    }));
    return { model, folderCommands, allCommands };
}

function buildBlock(title, commands) {
    const sorted = uniqueSorted(commands);
    if (!sorted.length) return '';
    return `\`⌜ ${title} ⌟\`\n${sorted.map((cmd) => `> ◦ ${cmd}${PREMIUM_COMMANDS.has(cmd) ? ' 🅟' : ''}`).join('\n')}`;
}

function installGlobalMenus() {
    let model;
    try {
        ({ model } = buildModel());
    } catch (_) {
        return null;
    }

    const blocks = [];
    for (const def of model) {
        const text = buildBlock(def.title, def.commands);
        if (!text) continue;
        global[def.globalKey] = text;
        if (def.folder) global[`menu${sanitizeKey(def.folder)}`] = text;
        if (!def.all) blocks.push(text);
    }

    global.allmenu = blocks.join('\n\n');
    global.mainmenu = buildBlock('Daftar Menu', model.filter((d) => !d.all).map((d) => d.cmd));

    const ownerDef = model.find((d) => d.folder === 'owner');
    const groupDef = model.find((d) => d.folder === 'group');
    if (ownerDef) global.menugc = global[ownerDef.globalKey] || '';

    global.__menuModel = model;
    return model;
}

// Called by the plugin loader after a successful hot-reload so the rendered menu tracks the
// freshly committed registry without a restart.
function refresh() {
    return installGlobalMenus();
}

function getCategories() {
    const { model } = buildModel();
    return model.map((def) => ({
        group: def.group,
        title: def.title,
        emoji: def.emoji,
        cmd: def.cmd,
        desc: def.desc
    }));
}

function getCategoryByInput(input) {
    const raw = String(input || '').trim().toLowerCase();
    if (!raw) return null;
    const { model } = buildModel();
    const key = sanitizeKey(raw);

    return model.find((d) => !d.all && d.cmd.toLowerCase() === raw)
        || model.find((d) => d.folder && d.folder.toLowerCase() === raw)
        || model.find((d) => !d.all && d.globalKey.toLowerCase() === raw)
        || model.find((d) => !d.all && d.title.toLowerCase().replace(/^menu\s+/, '') === raw)
        || model.find((d) => !d.all && (d.globalKey === `menu${key}` || sanitizeKey(d.folder) === key))
        || (key === 'all' || key === 'allmenu' || key === 'semua' ? model.find((d) => d.all) : null)
        || null;
}

function getCommandBadges(cmd) {
    const clean = String(cmd || '').trim().toLowerCase();
    const badges = [];
    try {
        const loader = getLoader();
        const plugin = typeof loader.getPluginByCommand === 'function'
            ? loader.getPluginByCommand(clean)
            : (typeof loader.getLoadedPlugins === 'function'
                ? loader.getLoadedPlugins().find((p) => Array.isArray(p.commands) && p.commands.includes(clean))
                : null);
        const perms = plugin?.permissions || plugin?.manifest?.permissions || {};
        const folder = String(plugin?.folder || plugin?.category || '').toLowerCase();
        if (perms.owner || perms.mainOwner || folder === 'owner' || folder === 'setup') badges.push('ⓞ');
        if (perms.admin) badges.push('ⓐ');
        if (perms.group) badges.push('ⓖ');
    } catch (_) {}
    if (PREMIUM_COMMANDS.has(clean)) badges.push('ⓟ');
    return badges.join(' ');
}

function getCategoryDetails(input) {
    const def = getCategoryByInput(input);
    if (!def) return null;
    const sorted = uniqueSorted(def.commands);
    return {
        def,
        commands: sorted.map((name) => ({
            name,
            badges: getCommandBadges(name)
        }))
    };
}

function getCategoryText(input) {
    const def = getCategoryByInput(input);
    return def ? buildBlock(def.title, def.commands) : '';
}

function getAllMenuText() {
    if (global.allmenu) return global.allmenu;
    return installGlobalMenus();
}

function searchFeatures(query) {
    const q = String(query || '').trim().toLowerCase();
    const { model, allCommands } = buildModel();
    const folderOf = new Map();
    for (const def of model) {
        // Skip the "all menu" aggregate so each command resolves to its real category.
        if (def.all) continue;
        for (const cmd of def.commands) {
            if (!folderOf.has(cmd)) folderOf.set(cmd, def);
        }
    }
    return allCommands
        .filter((cmd) => !q || cmd.includes(q))
        .map((cmd) => {
            const def = folderOf.get(cmd);
            return { command: cmd, category: def ? def.title : 'All Menu', folder: def ? def.folder || '' : '' };
        });
}

// ---------------------------------------------------------------------------
// RICH HTML MENU (comic board)
// ---------------------------------------------------------------------------
// The menu is rendered as a single RICH HTML message — the exact same transport
// richgame uses (richResponseMessage via services/rich-message). One display, one
// search box, every category inside. The template lives in src/games/richgames.
const THEME_BY_STYLE = {
    1: '#eab308',
    2: '#dc2626',
    3: '#ff5d5d',
    4: '#a855f7',
    5: '#39d353',
    6: '#ff9f1c',
    7: '#4f46e5',
    8: '#dc2626'
};

const MENU_HTML_PATH = path.join(process.cwd(), 'src', 'games', 'richgames', 'menu.html');
let menuTemplateCache = { mtime: 0, data: '' };

function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function loadMenuTemplate() {
    const stat = fs.statSync(MENU_HTML_PATH);
    if (menuTemplateCache.mtime === stat.mtimeMs && menuTemplateCache.data) return menuTemplateCache.data;
    const data = fs.readFileSync(MENU_HTML_PATH, 'utf8');
    menuTemplateCache = { mtime: stat.mtimeMs, data };
    return data;
}

// Every category (curated + auto-promoted) as a render block. The aggregate "all menu" def is
// skipped because the comic board already lists every category side by side.
function getMenuBlocks() {
    const { model } = buildModel();
    const blocks = [];
    for (const def of model) {
        if (def.all) continue;
        if (!def.commands.length) continue;
        blocks.push({
            title: def.title,
            emoji: def.emoji,
            group: def.group,
            desc: def.desc,
            cmd: def.folder || def.cmd,
            items: def.commands.map((cmd) => ({ c: cmd, p: PREMIUM_COMMANDS.has(cmd) }))
        });
    }
    return blocks;
}

// Fill the comic template. `focus` pre-selects a category (used by `.menu <sub>`), but the board
// always carries the full catalogue so the live search box can reach everything.
function renderMenuHtmlFromPayload(template, accent, payload, brandImageDataUri = '') {
    const json = JSON.stringify(payload)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');

    const safeBrandUri = (typeof brandImageDataUri === 'string' && brandImageDataUri.startsWith('data:image/'))
        ? brandImageDataUri
        : '';
    const brandSlot = safeBrandUri
        ? `<img class="brand-photo" src="${safeBrandUri}" alt="${escapeHtml(payload.botName)}">`
        : `<span class="brand-pulse" aria-hidden="true"></span><div class="brand-meta"><div class="brand-name">${escapeHtml(payload.botName)}</div><div class="brand-sub">SYS // MENU DECK 9:16</div></div>`;

    let html = template;
    html = html.split('<!--__BRAND_SLOT__-->').join(brandSlot);
    html = html.split('%BOTNAME%').join(escapeHtml(payload.botName));
    html = html.split('%TITLE%').join(escapeHtml(payload.title));
    html = html.split('%TOTAL%').join(String(payload.total));
    html = html.split('%PREFIX%').join(escapeHtml(payload.prefix));
    html = html.split('%ACCENT%').join(accent);
    html = html.replace(/\/\*__MENU_DATA__\*\//g, json);
    return html;
}

function buildMenuHtml({ prefix = '.', botName = 'Bot', title = 'Menu', total = 0, styleId = 1, focus = '', blocks = [], brandImageDataUri = '' } = {}) {
    const template = loadMenuTemplate();
    const accent = THEME_BY_STYLE[Number(styleId)] || THEME_BY_STYLE[1];
    const maxBytes = Math.max(64, Number(global.uiMenuMaxKB) || 150) * 1024;
    const rawBlocks = Array.isArray(blocks) ? blocks : [];
    const focusLower = String(focus || '').toLowerCase();

    const tiers = [
        (b) => b,
        (b) => ({ ...b, desc: String(b.desc || '').slice(0, 40) }),
        (b) => {
            const isFocus = focusLower && (String(b.cmd || '').toLowerCase() === focusLower || String(b.title || '').toLowerCase().includes(focusLower));
            const items = Array.isArray(b.items) ? (isFocus ? b.items : b.items.slice(0, 24)) : [];
            return { ...b, desc: '', items };
        }
    ];

    let html = '';
    for (const shape of tiers) {
        const payload = {
            botName: String(botName),
            prefix: String(prefix),
            title: String(title),
            total: Number(total) || 0,
            styleId: Number(styleId) || 1,
            focus: String(focus || ''),
            blocks: rawBlocks.map(shape)
        };
        html = renderMenuHtmlFromPayload(template, accent, payload, brandImageDataUri);
        if (Buffer.byteLength(html, 'utf8') <= maxBytes) break;
    }
    if (brandImageDataUri && Buffer.byteLength(html, 'utf8') > maxBytes) {
        const fallbackPayload = {
            botName: String(botName),
            prefix: String(prefix),
            title: String(title),
            total: Number(total) || 0,
            styleId: Number(styleId) || 1,
            focus: String(focus || ''),
            blocks: rawBlocks.map(tiers[tiers.length - 1])
        };
        html = renderMenuHtmlFromPayload(template, accent, fallbackPayload, '');
    }
    return html;
}

// Deliver the RICH HTML menu through the shared rich-message engine. Returns true when the rich
// message went out, false when the caller should fall back to the legacy renderer.
async function sendMenuHtml(sock, m, html, { title = 'Menu' } = {}) {
    if (!html) return false;
    try {
        const rich = await import('./rich-message.js');
        if (!rich || typeof rich.sendRichHtml !== 'function') return false;
        await rich.sendRichHtml(sock, m, {
            title,
            htmlPayload: html,
            trustedSources: ['nox.dev'],
            bypassDownload: true
        });
        return true;
    } catch (error) {
        console.error('[MenuRegistry] sendMenuHtml gagal:', error?.message || error);
        return false;
    }
}

export {
    MENU_DEFS,
    installGlobalMenus,
    refresh,
    getCategories,
    getCategoryByInput,
    getCategoryText,
    getCategoryDetails,
    getCommandBadges,
    getAllMenuText,
    searchFeatures,
    getMenuBlocks,
    buildMenuHtml,
    sendMenuHtml,
    THEME_BY_STYLE
};

export default {
    MENU_DEFS,
    installGlobalMenus,
    refresh,
    getCategories,
    getCategoryByInput,
    getCategoryText,
    getCategoryDetails,
    getCommandBadges,
    getAllMenuText,
    searchFeatures,
    getMenuBlocks,
    buildMenuHtml,
    sendMenuHtml,
    THEME_BY_STYLE
};
