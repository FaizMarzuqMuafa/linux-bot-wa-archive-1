import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import axios from 'axios';
import moment from 'moment-timezone';
import * as menuRegistry from './menu-registry.js';
import * as cardReply from './card-reply.js';
import { generateWAMessageFromContent, proto, prepareWAMessageMedia } from '../core/baileys.js';
import {
    toMono,
    toBoldSans,
    toSmallCaps,
    toSpacedBoldSans,
    toSpacedSmallCaps
} from '../utils/formatter.js';

let sharp = null;
try { const m = await import('sharp'); sharp = m.default || m; } catch {}
let createCanvas = null, loadImage = null;
try { ({ createCanvas, loadImage } = await import('@napi-rs/canvas').catch(() => import('canvas'))); } catch {}

const MENU_STYLES = [
    {
        id: 1,
        key: 'interactive',
        name: 'Interactive Deck (Default)',
        source: 'ASTA',
        desc: '1 pesan interaktif: header media/GIF, info bot & user, tombol kategori, quoted lokasi & banner waktu.'
    },
    {
        id: 2,
        key: 'rich',
        name: 'Rich HTML 9:16',
        source: 'ASTA',
        desc: 'Papan web interaktif 9:16 tema ASTA dengan foto brand kiri atas (menuv2.jpg), live search & filter.'
    },
    {
        id: 3,
        key: 'doc',
        name: 'Document Thumbnail',
        source: 'ASTA',
        desc: 'Dokumen PDF (menuv3.png) + header externalAdReply (menuv3.jpg) dan caption terstruktur.'
    },
    {
        id: 4,
        key: 'image',
        name: 'Square GIF 1:1',
        source: 'ASTA',
        desc: 'Video GIF 1:1 (menuv4.mp4, fallback gambar) dengan caption terstruktur tanpa tombol.'
    },
    {
        id: 5,
        key: 'wide-gif',
        name: 'Wide GIF + Readmore',
        source: 'ASTA',
        desc: 'GIF lebar 16:9 (menuv5.mp4) dengan quoted centang biru & isi menu tersembunyi di Baca Selengkapnya.'
    }
];

// Static fallback used only if the dynamic registry is somehow unavailable. In normal operation
// the category list is pulled straight from the loaded plugin registry so the interactive buttons
// always match the plugins that are actually active — and update live on a hot-reload.
const FALLBACK_MENU_CATEGORIES = [
    { group: 'main', title: 'All Menu', emoji: '◈', cmd: 'allmenu', desc: 'Seluruh perintah aktif bot' },
    { group: 'main', title: 'Owner & System', emoji: '♛', cmd: 'menu-owner', desc: 'Kontrol owner, plugin & diagnostik' },
    { group: 'main', title: 'Setup Bot', emoji: '⚙', cmd: 'menu-setup', desc: 'Nama bot, owner, thumb, pay & audio' },
    { group: 'main', title: 'Group Manager', emoji: '⌘', cmd: 'menu-group', desc: 'Manajemen grup, absen, sider & info' },
    { group: 'main', title: 'Group Guard', emoji: '⛨', cmd: 'menu-jagagrup', desc: 'Anti-link, spam, badword & proteksi' },
    { group: 'main', title: 'WA Channel', emoji: '◉', cmd: 'menu-channel', desc: 'Info, follow, mute & react saluran' },
    { group: 'main', title: 'LID & Inspector', emoji: '▤', cmd: 'menu-inspector', desc: 'Cek LID, JID & capture pesan' },
    { group: 'feature', title: 'AI & Translate', emoji: '◆', cmd: 'menu-ai', desc: 'Asisten AI, STT & terjemahan' },
    { group: 'feature', title: 'Downloader', emoji: '▼', cmd: 'menu-download', desc: 'YouTube, TikTok, IG, Spotify & media' },
    { group: 'feature', title: 'Search & Info', emoji: '⌕', cmd: 'menu-search', desc: 'Lirik, Pinterest, TikTok & YTS' },
    { group: 'feature', title: 'Sticker Lab', emoji: '◩', cmd: 'menu-sticker', desc: 'Sticker, Brat, QC, EmojiMix & Ly' },
    { group: 'feature', title: 'Image Maker', emoji: '◐', cmd: 'menu-maker', desc: 'HD, RemoveBG, Sketch, IQC & Canvas' },
    { group: 'feature', title: 'Tools & Utility', emoji: '⚒', cmd: 'menu-tools', desc: 'RVO/VV, Converter, AudioFX, QR & URL' },
    { group: 'feature', title: 'Rich Apps & UI', emoji: '▣', cmd: 'menu-rich', desc: 'Calc, Paint, Code, Note, Pomo & Stats' },
    { group: 'feature', title: 'Rich Games & Quiz', emoji: '★', cmd: 'menu-game', desc: '2048, Chess, Tetris, Tebak & Kuis' },
    { group: 'feature', title: 'Alight Motion', emoji: '▲', cmd: 'menu-am', desc: 'Alight Motion auto bulk & reseller' },
    { group: 'feature', title: 'Stalker', emoji: '◎', cmd: 'menu-stalk', desc: 'WhatsApp & Free Fire stalk' },
    { group: 'feature', title: 'Islami', emoji: '☾', cmd: 'menu-islami', desc: 'Al-Quran, Surah, Ayat & Murottal' },
    { group: 'feature', title: 'Extras', emoji: '✦', cmd: 'menu-extra', desc: 'Cuaca, JOOX, VTuber, Webtoon & Kahoot' },
    { group: 'feature', title: 'Premium', emoji: '◈', cmd: 'menu-prem', desc: 'Fitur khusus pengguna premium' }
];

// Categories come from the live plugin registry (folder per category, alphabetical), so the menu
// buttons stay in sync with the plugins that are actually loaded and refresh on hot-reload.
function getMenuCategories() {
    try {
        const registry = menuRegistry;
        if (registry && typeof registry.getCategories === 'function') {
            const list = registry.getCategories();
            if (Array.isArray(list) && list.length) return list;
        }
    } catch (_) {}
    return FALLBACK_MENU_CATEGORIES;
}

function getMenuStyle(settings) {
    const raw = settings?.menuStyle;
    const num = parseInt(raw, 10);
    if (num >= 1 && num <= MENU_STYLES.length) return num;
    return 1;
}

function resolveStyleInput(input) {
    if (input === undefined || input === null) return null;
    const raw = String(input).trim().toLowerCase();
    if (!raw) return null;

    const directNum = parseInt(raw, 10);
    if (String(directNum) === raw && directNum >= 1 && directNum <= MENU_STYLES.length) {
        return directNum;
    }

    const aliases = {
        default: 1, interactive: 1, deck: 1, button: 1, btn: 1,
        rich: 2, html: 2, web: 2, '9:16': 2,
        doc: 3, document: 3, pdf: 3, astadoc: 3,
        image: 4, img: 4, clean: 4, classic: 4, astaimg: 4,
        wide: 5, gif: 5, 'wide-gif': 5, 'gif-img': 5, widegif: 5
    };
    if (aliases[raw]) return aliases[raw];

    const byKey = MENU_STYLES.find((s) => s.key === raw);
    return byKey ? byKey.id : null;
}

function getStyleInfo(styleId) {
    return MENU_STYLES.find((s) => s.id === Number(styleId)) || MENU_STYLES[0];
}

function formatUptime(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const parts = [];
    if (d > 0) parts.push(`${d} Hari`);
    if (h > 0 || d > 0) parts.push(`${h} Jam`);
    parts.push(`${m} Menit`);
    return parts.join(', ');
}

function getTimeGreeting() {
    const hour = moment().tz(global.timezone || 'Asia/Jakarta').hour();
    if (hour >= 4 && hour < 11) return 'Selamat Pagi 🌅';
    if (hour >= 11 && hour < 15) return 'Selamat Siang ☀️';
    if (hour >= 15 && hour < 18) return 'Selamat Sore 🌇';
    return 'Selamat Malam 🌙';
}

function prefixCmd(cmd, activePrefix) {
    const raw = String(cmd || '').trim();
    if (!raw) return '';
    if (!activePrefix) return raw;
    if (raw.startsWith(activePrefix)) return raw;
    return `${activePrefix}${raw}`;
}

function formatSectionHeader(rawTitle, { stripMenuPrefix = false } = {}) {
    let clean = String(rawTitle || 'MENU')
        .replace(/[^\w\s&()+-]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (stripMenuPrefix) {
        clean = clean.replace(/^menu\s+/i, '').trim() || clean;
    }
    clean = clean.replace(/\s*&\s*/g, ' ').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
    const upper = clean.toUpperCase();
    if ([...upper].length <= 9) {
        return `\`[ ${toSpacedBoldSans(upper)} ]\``;
    }
    return `\`[ ${toBoldSans(upper)} ]\``;
}

function normalizeMenuItemText(rawItem) {
    const trimmed = String(rawItem || '').replace(/\r?\n+/g, ' ').trim();
    if (!trimmed) return '';
    const parenIdx = trimmed.indexOf('(');
    if (parenIdx > 0) {
        const mainPart = trimmed.slice(0, parenIdx).trim();
        const notePart = trimmed.slice(parenIdx).trim();
        if ([...notePart].length > 14 || [...trimmed].length > 22) {
            return mainPart;
        }
    }
    return trimmed;
}

function formatMenuItemInline(rawItem, activePrefix) {
    const compact = normalizeMenuItemText(rawItem);
    if (!compact) return '';
    const prefixed = prefixCmd(compact, activePrefix);

    const parenIdx = prefixed.indexOf('(');
    if (parenIdx > 0) {
        const mainPart = prefixed.slice(0, parenIdx).trim();
        const notePart = prefixed.slice(parenIdx).trim();
        return `${toMono(mainPart)} _${toSmallCaps(notePart)}_`;
    }
    return toMono(prefixed);
}

function formatMenuItemLine(rawItem, activePrefix) {
    const inline = formatMenuItemInline(rawItem, activePrefix);
    if (!inline) return '';
    return `> ◦ ${inline}`;
}

function parseMenuBlocks(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];
    const lines = rawText.split(/\r?\n/);
    const blocks = [];
    let current = null;

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line === '┃' || /^╰━+╯$/.test(line) || /^┗━+┛?$/.test(line)) continue;

        const blockHeader = line.match(/^`⌜\s*(.+?)\s*⌟`$/);
        if (blockHeader) {
            current = { title: blockHeader[1].trim(), items: [] };
            blocks.push(current);
            continue;
        }

        const bracketHeader = line.match(/^`\[\s*(.+?)\s*\]`$/);
        if (bracketHeader) {
            current = { title: bracketHeader[1].trim(), items: [] };
            blocks.push(current);
            continue;
        }

        const fancyHeader = line.match(/^╭━+〔\s*(.+?)\s*〕━+╮$/);
        if (fancyHeader) {
            const cleanTitle = fancyHeader[1].replace(/\*/g, '').trim();
            current = { title: cleanTitle, items: [] };
            blocks.push(current);
            continue;
        }

        const cmdMatch = line.match(/^(?:>\s*◦|┃\s*◦)\s*(.+)$/);
        if (cmdMatch) {
            if (!current) {
                current = { title: 'Menu', items: [] };
                blocks.push(current);
            }
            current.items.push({ type: 'cmd', text: cmdMatch[1].trim() });
            continue;
        }

        const subHeader = line.match(/^(?:┃|>\s*✦)\s*(.+)$/);
        if (subHeader) {
            if (!current) {
                current = { title: 'Menu', items: [] };
                blocks.push(current);
            }
            current.items.push({ type: 'sub', text: subHeader[1].replace(/\*/g, '').trim() });
        }
    }

    return blocks;
}

function compareLengthThenAlpha(aStr, bStr) {
    const cleanA = normalizeMenuItemText(aStr);
    const cleanB = normalizeMenuItemText(bStr);
    const lenDiff = [...cleanA].length - [...cleanB].length;
    if (lenDiff !== 0) return lenDiff;
    return cleanA.localeCompare(cleanB, 'en', { numeric: true, sensitivity: 'base' });
}

function sortMenuItems(items) {
    const result = [];
    let bucket = [];
    const flush = () => {
        if (!bucket.length) return;
        bucket.sort((a, b) => compareLengthThenAlpha(a.text, b.text));
        result.push(...bucket);
        bucket = [];
    };
    for (const item of items || []) {
        if (item.type === 'sub') {
            flush();
            result.push(item);
        } else {
            bucket.push(item);
        }
    }
    flush();
    return result;
}

// WhatsApp membatasi maksimal ~500 baris blockquote (`> `) dalam 1 pesan.
// Agar allmenu tetap menyatu dalam 1 pesan penuh, 100% vertikal ke bawah (1 command per baris)
// tanpa dipisah halaman & tanpa dipadatkan ke samping, jika total baris melebihi 450
// maka prefix daftar command beralih ke garis vertikal bersih `│ ◦` (bebas limit blockquote WA).
const MAX_WA_QUOTE_LINES = 450;

function countQuoteLines(text) {
    const matches = String(text || '').match(/^>\s/gm);
    return matches ? matches.length : 0;
}

function buildBlockLines(sortedItems, activePrefix, useUnicodeBar = false) {
    const bar = useUnicodeBar ? '│' : '>';
    return sortedItems.map((item) => {
        if (item.type === 'sub') return `${bar} *${toSmallCaps(item.text)}*`;
        const inline = formatMenuItemInline(item.text, activePrefix);
        if (!inline) return '';
        return `${bar} ◦ ${inline}`;
    }).filter(Boolean);
}

function buildFormattedBlockEntries(blocks, activePrefix, { sortBlocksAlpha = false, useUnicodeBar = false } = {}) {
    const orderedBlocks = sortBlocksAlpha
        ? [...blocks].sort((a, b) => {
            const nameA = String(a.title || '').replace(/^menu\s+/i, '').trim();
            const nameB = String(b.title || '').replace(/^menu\s+/i, '').trim();
            return nameA.localeCompare(nameB, 'en', { numeric: true, sensitivity: 'base' });
        })
        : blocks;

    const entries = [];
    for (const block of orderedBlocks) {
        const sortedItems = sortMenuItems(block.items);
        const rawLines = buildBlockLines(sortedItems, activePrefix, useUnicodeBar);
        if (!rawLines.length) continue;
        const header = formatSectionHeader(block.title, { stripMenuPrefix: true });
        const text = `${header}\n${rawLines.join('\n')}`;
        entries.push({ text, quoteLines: countQuoteLines(text), lineCount: rawLines.length });
    }
    return entries;
}

function formatBlocksCleanMenu(blocks, activePrefix, { sortBlocksAlpha = false, useUnicodeBar = false } = {}) {
    return buildFormattedBlockEntries(blocks, activePrefix, { sortBlocksAlpha, useUnicodeBar })
        .map((e) => e.text)
        .join('\n\n');
}

function getUserStats(m, isCreator) {
    return {
        pushName: m.pushName || 'User',
        limitText: '∞ Unlimited',
        role: isCreator ? 'Owner' : 'User'
    };
}

function buildInfoHeader({ botname, ownerName, senderTag, totalFitur, styleId, stats, compact = false, categoryOnly = false }) {
    const mode = global.db?.settings?.isPublic === false ? 'self' : 'public';
    const uptime = formatUptime(process.uptime());
    const roleLabel = stats.role === 'Owner' ? 'ᴏᴡɴᴇʀ' : 'ᴜsᴇʀ';
    const timeStr = moment().tz(global.timezone || 'Asia/Jakarta').format('HH:mm');
    const cleanPushName = String(stats.pushName || 'User').replace(/@/g, '').trim() || 'User';

    if (categoryOnly) {
        return `${formatSectionHeader('USER INFO')}\n` +
            `> ɴᴀᴍᴀ : ${cleanPushName}\n` +
            `> ʀᴏʟᴇ : ${roleLabel}\n` +
            `> ʟɪᴍɪᴛ : ${toMono(stats.limitText)}`;
    }

    const greetLine = senderTag ? `ʜᴀʟᴏ, @${senderTag}` : `ʜᴀʟᴏ, ${cleanPushName}`;
    const styledBotName = `*${toSmallCaps(botname)}*`;

    if (compact) {
        return `${greetLine}\n` +
            `sᴇʟᴀᴍᴀᴛ ᴅᴀᴛᴀɴɢ ᴅɪ ${styledBotName}\n\n` +
            `${formatSectionHeader('BOT INFO')}\n` +
            `> ɴᴀᴍᴇ : ${styledBotName}\n` +
            `> ᴄʀᴇᴀᴛᴏʀ : ${toSmallCaps(ownerName || 'Owner')}\n` +
            `> ᴍᴏᴅᴇ : ${toMono(mode)} • ${toMono(totalFitur)} ғɪᴛᴜʀ\n` +
            `> ᴡᴀᴋᴛᴜ : ${toMono(`${timeStr} WIB`)}\n\n` +
            `${formatSectionHeader('USER INFO')}\n` +
            `> ɴᴀᴍᴀ : ${cleanPushName}\n` +
            `> ʀᴏʟᴇ : ${roleLabel}\n` +
            `> ʟɪᴍɪᴛ : ${toMono(stats.limitText)}`;
    }

    return `${greetLine}\n` +
        `sᴇʟᴀᴍᴀᴛ ᴅᴀᴛᴀɴɢ ᴅɪ ${styledBotName}\n` +
        `_${toSmallCaps('5-leaf grimoire • anti-magic system')}_\n\n` +
        `${formatSectionHeader('BOT INFO')}\n` +
        `> ᴄʀᴇᴀᴛᴏʀ : ${toSmallCaps(ownerName || 'Owner')}\n` +
        `> ɴᴀᴍᴇ : ${styledBotName}\n` +
        `> ᴍᴏᴅᴇ : ${toMono(mode)}\n` +
        `> sᴛʏʟᴇ : ${toMono(styleId)} (${toMono(getStyleInfo(styleId).key)})\n` +
        `> ғɪᴛᴜʀ : ${toMono(totalFitur)} ᴄᴏᴍᴍᴀɴᴅ\n` +
        `> ᴀᴄᴛɪᴠᴇ : ${toMono(uptime)}\n\n` +
        `${formatSectionHeader('USER INFO')}\n` +
        `> ɴᴀᴍᴀ : ${cleanPushName}\n` +
        `> ʀᴏʟᴇ : ${roleLabel}\n` +
        `> ʟɪᴍɪᴛ : ${toMono(stats.limitText)}`;
}

function buildMainMenuCategoryList(activePrefix) {
    const categories = getMenuCategories();
    const mainAll = categories.filter((c) => c.group === 'main' && c.cmd === 'allmenu');
    const mainRest = categories
        .filter((c) => c.group === 'main' && c.cmd !== 'allmenu')
        .sort((a, b) => compareLengthThenAlpha(a.cmd, b.cmd));
    const mainCats = [...mainAll, ...mainRest];

    const featCats = categories
        .filter((c) => c.group === 'feature')
        .sort((a, b) => compareLengthThenAlpha(a.cmd, b.cmd));

    const mainLines = mainCats.map((c) => `> ◦ ${toMono(prefixCmd(c.cmd, activePrefix))}`).join('\n');
    const featLines = featCats.map((c) => `> ◦ ${toMono(prefixCmd(c.cmd, activePrefix))}`).join('\n');

    return `${formatSectionHeader('MAIN MENU')}\n${mainLines}\n\n` +
        `${formatSectionHeader('FEATURE')}\n${featLines}`;
}

function buildCleanMenuPages({
    botname, ownerName, senderTag, totalFitur, styleId, stats, activePrefix, categoryTeks, isAllMenu,
    useReadmore = false, compact = false
}) {
    const isCategoryOnly = Boolean(categoryTeks && !isAllMenu);
    const header = buildInfoHeader({
        botname, ownerName, senderTag, totalFitur, styleId, stats, compact, categoryOnly: isCategoryOnly
    });

    if (categoryTeks) {
        const blocks = parseMenuBlocks(categoryTeks);
        const footerNote = isCategoryOnly
            ? `\n\n> 🅐 ᴀᴅᴍɪɴ • 🅞 ᴏᴡɴᴇʀ • 🅟 ᴘʀᴇᴍɪᴜᴍ`
            : `\n\n_${toSmallCaps('gunakan bot dengan bijak')}_\n> 🅐 ᴀᴅᴍɪɴ • 🅞 ᴏᴡɴᴇʀ • 🅟 ᴘʀᴇᴍɪᴜᴍ`;

        if (!blocks.length) {
            const readmore = useReadmore ? `\n${String.fromCharCode(8206).repeat(4001)}\n` : '\n\n';
            const sectionLead = isAllMenu
                ? `\n\n${formatSectionHeader('ALL MENU')}${useReadmore ? `\n_${toSmallCaps('tap baca selengkapnya')}_${readmore}` : '\n\n'}`
                : '\n\n';
            return [`${header}${sectionLead}${categoryTeks}${footerNote}`];
        }

        const headerQuoteCount = countQuoteLines(header);
        const footerQuoteCount = countQuoteLines(footerNote);
        const sortAlpha = isAllMenu || blocks.length > 1;

        const quoteCandidate = buildFormattedBlockEntries(blocks, activePrefix, {
            sortBlocksAlpha: sortAlpha,
            useUnicodeBar: false
        });
        const totalQuotes = headerQuoteCount + quoteCandidate.reduce((acc, e) => acc + e.quoteLines, 0) + footerQuoteCount;
        const chosenEntries = totalQuotes > MAX_WA_QUOTE_LINES
            ? buildFormattedBlockEntries(blocks, activePrefix, {
                sortBlocksAlpha: sortAlpha,
                useUnicodeBar: true
            })
            : quoteCandidate;

        const formatted = (chosenEntries || []).map((e) => e.text).join('\n\n');
        const readmore = useReadmore ? `\n${String.fromCharCode(8206).repeat(4001)}\n` : '\n\n';
        const sectionLead = isAllMenu
            ? `\n\n${formatSectionHeader('ALL MENU')}${useReadmore ? `\n_${toSmallCaps('tap baca selengkapnya')}_${readmore}` : '\n\n'}`
            : '\n\n';
        return [`${header}${sectionLead}${formatted}${footerNote}`];
    }

    const catList = buildMainMenuCategoryList(activePrefix);
    return [`${header}\n\n${catList}\n\n_${toSmallCaps('ketik')} ${toMono(prefixCmd('allmenu', activePrefix))} ${toSmallCaps('untuk semua fitur')}_`];
}

function buildCleanMenuText(opts) {
    return buildCleanMenuPages(opts)[0];
}

function buildMenuSections(activePrefix) {
    const categories = getMenuCategories();
    const mainAll = categories.filter((c) => c.group === 'main' && c.cmd === 'allmenu');
    const mainRest = categories
        .filter((c) => c.group === 'main' && c.cmd !== 'allmenu')
        .sort((a, b) => compareLengthThenAlpha(a.cmd, b.cmd));
    const mainRows = [...mainAll, ...mainRest].map((c) => ({
        title: `${c.emoji} ${toSmallCaps(c.title)}`,
        description: toSmallCaps(c.desc),
        id: prefixCmd(c.cmd, activePrefix)
    }));
    const featRows = categories
        .filter((c) => c.group === 'feature')
        .sort((a, b) => compareLengthThenAlpha(a.cmd, b.cmd))
        .map((c) => ({
            title: `${c.emoji} ${toSmallCaps(c.title)}`,
            description: toSmallCaps(c.desc),
            id: prefixCmd(c.cmd, activePrefix)
        }));
    return [
        { title: toSmallCaps('main menu'), highlight_label: toSmallCaps('utama'), rows: mainRows },
        { title: toSmallCaps('feature menu'), highlight_label: '', rows: featRows }
    ];
}

async function resolveMenuImageBuffer(sock, botCtx, imageUrl) {
    global._menuImgCache = global._menuImgCache || new Map();
    const localMediaDir = botCtx.getAudioMenuDir ? botCtx.getAudioMenuDir(sock) : path.join(process.cwd(), 'assets', 'media');
    const fallbackAssets = path.join(process.cwd(), 'assets', 'media');
    const readLocalFromDir = (dir) => {
        for (const imgName of ['menu.jpg', 'menu.png', 'menu.jpeg']) {
            const localImgPath = path.join(dir, imgName);
            if (fs.existsSync(localImgPath)) {
                try {
                    const stat = fs.statSync(localImgPath);
                    const cached = global._menuImgCache.get(localImgPath);
                    if (cached && cached.mtimeMs === stat.mtimeMs && Buffer.isBuffer(cached.buffer)) {
                        return cached.buffer;
                    }
                    const buf = fs.readFileSync(localImgPath);
                    if (buf && buf.length > 0) {
                        global._menuImgCache.set(localImgPath, { mtimeMs: stat.mtimeMs, buffer: buf });
                        return buf;
                    }
                } catch (_) {}
            }
        }
        return null;
    };

    const fetchUrlBuffer = async (url) => {
        if (!url || typeof url !== 'string' || !url.startsWith('http')) return null;
        const cachedUrl = global._menuImgCache.get(url);
        if (cachedUrl && (Date.now() - cachedUrl.ts < 30 * 60 * 1000) && Buffer.isBuffer(cachedUrl.buffer)) {
            return cachedUrl.buffer;
        }
        try {
            const res = await axios.get(url, {
                responseType: 'arraybuffer',
                timeout: 12000,
                validateStatus: () => true
            });
            if (res.status === 200 && res.data && res.data.length) {
                const buf = Buffer.from(res.data);
                global._menuImgCache.set(url, { ts: Date.now(), buffer: buf });
                return buf;
            }
        } catch (_) {}
        return null;
    };

    const ownLocal = readLocalFromDir(localMediaDir);
    if (ownLocal) return ownLocal;


    if (localMediaDir !== fallbackAssets) {
        const fallbackLocal = readLocalFromDir(fallbackAssets);
        if (fallbackLocal) return fallbackLocal;
    }

    return fetchUrlBuffer(imageUrl);
}

function detectImageInfo(buf) {
    if (Buffer.isBuffer(buf) && buf.length >= 4) {
        if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
            return { mimetype: 'image/png', ext: 'png' };
        }
        if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
            return { mimetype: 'image/jpeg', ext: 'jpg' };
        }
    }
    return { mimetype: 'image/jpeg', ext: 'jpg' };
}

async function makeThumbBuffer(imageBuffer, width = 200, height = null, quality = 70) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) return null;
    if (sharp) {
        try {
            const resizeOpt = height ? { width, height, fit: 'cover' } : { width };
            const out = await sharp(imageBuffer).resize(resizeOpt).jpeg({ quality }).toBuffer();
            if (out && out.length > 0) return out;
        } catch (_) {}
    }
    if (createCanvas && loadImage) {
        try {
            const img = await loadImage(imageBuffer);
            const targetW = width;
            const targetH = height || Math.max(1, Math.round((img.height / Math.max(1, img.width)) * width));
            const canvas = createCanvas(targetW, targetH);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const out = canvas.toBuffer('image/jpeg', { quality: Math.min(0.95, Math.max(0.4, quality / 100)) });
            if (out && out.length > 0) return out;
        } catch (_) {}
    }
    return imageBuffer.length <= 45000 ? imageBuffer : null;
}

function makeVerifiedQuoted(botname, m, useUserContact = false) {
    const stanzaId = `LCY${Date.now().toString(36).toUpperCase()}`;
    if (useUserContact && m?.sender) {
        const num = m.sender.split('@')[0];
        return {
            key: { id: stanzaId, fromMe: false, participant: m.sender, remoteJid: 'status@broadcast' },
            message: {
                contactMessage: {
                    displayName: `${m.pushName || 'User'}`,
                    vcard: `BEGIN:VCARD\nVERSION:3.0\nN:XL;User,;;;\nFN:${m.pushName || 'User'}\nitem1.TEL;waid=${num}:${num}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`
                }
            }
        };
    }
    return {
        key: { id: stanzaId, fromMe: false, participant: '0@s.whatsapp.net', remoteJid: 'status@broadcast' },
        message: {
            contactMessage: {
                displayName: `${botname}`,
                vcard: `BEGIN:VCARD\nVERSION:3.0\nN:XL;${botname},;;;\nFN:${botname}\nitem1.TEL;waid=13135550002:+1 (313) 555-0002\nitem1.X-ABLabel:Ponsel\nEND:VCARD`
            }
        }
    };
}

async function safeSendMessage(sock, jid, payload, options = {}) {
    try {
        const sent = await sock.sendMessage(jid, payload, options);
        return Boolean(sent && sent.key && sent.key.id);
    } catch (err) {
        console.log('[MenuRenderer] safeSendMessage error:', err?.message || err);
        return false;
    }
}

function resolveNamedLocalMediaBuffer(sock, botCtx, filenames = []) {
    global._menuImgCache = global._menuImgCache || new Map();
    const localMediaDir = botCtx?.getAudioMenuDir ? botCtx.getAudioMenuDir(sock) : path.join(process.cwd(), 'assets', 'media');
    const fallbackAssets = path.join(process.cwd(), 'assets', 'media');
    const dirs = localMediaDir === fallbackAssets ? [localMediaDir] : [localMediaDir, fallbackAssets];

    for (const dir of dirs) {
        for (const fname of filenames) {
            const p = path.join(dir, fname);
            try {
                if (fs.existsSync(p)) {
                    const stat = fs.statSync(p);
                    const cached = global._menuImgCache.get(p);
                    if (cached && cached.mtimeMs === stat.mtimeMs && Buffer.isBuffer(cached.buffer)) {
                        return cached.buffer;
                    }
                    const buf = fs.readFileSync(p);
                    if (buf && buf.length > 0) {
                        global._menuImgCache.set(p, { mtimeMs: stat.mtimeMs, buffer: buf });
                        return buf;
                    }
                }
            } catch (_) {}
        }
    }
    return null;
}

function resolveLocalMenuVideoBuffer(sock, botCtx, extraNames = []) {
    const localMediaDir = botCtx?.getAudioMenuDir ? botCtx.getAudioMenuDir(sock) : path.join(process.cwd(), 'assets', 'media');
    const fallbackAssets = path.join(process.cwd(), 'assets', 'media');
    const extraPaths = [];
    for (const fname of extraNames) {
        extraPaths.push(path.join(localMediaDir, fname));
        if (localMediaDir !== fallbackAssets) {
            extraPaths.push(path.join(fallbackAssets, fname));
        }
    }
    const candidates = [
        ...extraPaths,
        global.image?.menuVideo,
        global.image?.menuGif,
        path.join(localMediaDir, 'menu.mp4'),
        path.join(localMediaDir, 'menu.gif'),
        ...(localMediaDir !== fallbackAssets
            ? [path.join(fallbackAssets, 'menu.mp4'), path.join(fallbackAssets, 'menu.gif')]
            : [])
    ].filter(Boolean);
    for (const item of candidates) {
        try {
            if (typeof item === 'string' && !/^https?:\/\//i.test(item) && fs.existsSync(item)) {
                const buf = fs.readFileSync(item);
                if (buf && buf.length > 0) return buf;
            }
        } catch (_) {}
    }
    return null;
}

function buildLocationThumbQuoted({ botname, senderTag, senderJid, thumbBuffer }) {
    const tz = global.timezone || 'Asia/Jakarta';
    const timeStr = moment().tz(tz).format('HH:mm [WIB]');
    const dateStr = moment().tz(tz).format('DD MMM YYYY');
    return {
        key: {
            fromMe: false,
            participant: senderJid || '0@s.whatsapp.net',
            ...(senderJid ? { remoteJid: senderJid } : {})
        },
        message: {
            locationMessage: {
                degreesLatitude: -6.2088,
                degreesLongitude: 106.8456,
                name: `@${senderTag || 'user'}`,
                address: `🕒 ${timeStr} • 📅 ${dateStr} • ${botname}`,
                ...(thumbBuffer ? { jpegThumbnail: thumbBuffer } : {})
            }
        }
    };
}

function buildMainDeckCaption({ botname, ownerName, senderTag, totalFitur, activePrefix, pushName, isCreator, isGroup }) {
    const ver = global.versi || '1.8.7';
    const displayUser = pushName && pushName !== 'User' ? pushName : senderTag;
    const statusLabel = isCreator ? 'Owner' : 'User';
    const chatLabel = isGroup ? 'Group' : 'Private';
    return [
        `✦ *HAI* @${senderTag} 👋`,
        '',
        `WELCOME TO *${String(botname).toUpperCase()}*.`,
        'YOUR WHATSAPP ASSISTANT.',
        '',
        '┌─「 *BOT INFORMATION* 」',
        `├─ NAME : ${botname}`,
        `├─ VERSION : ${ver}`,
        `├─ OWNER : ${ownerName}`,
        `├─ PREFIX : ${activePrefix || 'No Prefix'}`,
        `└─ FITUR : ${totalFitur} command`,
        '',
        '┌─「 *USER INFORMATION* 」',
        `├─ NAME : ${displayUser}`,
        `├─ STATUS : ${statusLabel}`,
        `└─ CHAT : ${chatLabel}`,
        '',
        '✦ TAP TOMBOL DI BAWAH UNTUK MEMBUKA KATEGORI MENU.'
    ].join('\n');
}

function buildCategoryDeckCaption(details, activePrefix) {
    if (!details || !details.def) return '';
    const { def, commands } = details;
    const pfx = activePrefix || '';
    const lines = [`┌─「 ${def.emoji || '◈'} *${String(def.title).toUpperCase()}* 」`];
    for (const item of commands) {
        const badgePart = item.badges ? ` ${item.badges}` : '';
        lines.push(`├─ ${pfx}${item.name.toUpperCase()}${badgePart}`);
    }
    lines.push(`└─ Total: ${commands.length} command`);
    return lines.join('\n');
}

async function sendInteractiveCard({ sock, m, text, footer, buttons, imageBuffer, imageUrl, videoBuffer, gifPlayback = true, mentions, quoted, messageParamsJson, locationHeader }) {
    let headerObj;
    if (locationHeader) {
        headerObj = proto.Message.InteractiveMessage.Header.create({
            title: '',
            hasMediaAttachment: true,
            locationMessage: locationHeader
        });
    } else if (videoBuffer) {
        const media = await prepareWAMessageMedia({ video: videoBuffer, gifPlayback }, { upload: sock.waUploadToServer });
        headerObj = proto.Message.InteractiveMessage.Header.create({
            hasMediaAttachment: true,
            videoMessage: media.videoMessage
        });
    } else {
        const media = imageBuffer
            ? await prepareWAMessageMedia({ image: imageBuffer }, { upload: sock.waUploadToServer })
            : await prepareWAMessageMedia({ image: { url: imageUrl } }, { upload: sock.waUploadToServer });
        headerObj = proto.Message.InteractiveMessage.Header.create({
            hasMediaAttachment: true,
            imageMessage: media.imageMessage
        });
    }

    const nativeFlowPayload = { buttons };
    if (messageParamsJson) nativeFlowPayload.messageParamsJson = messageParamsJson;

    const cleanMentions = Array.isArray(mentions)
        ? [...new Set(mentions.map((j) => String(j || '').trim().replace(/:\d+@/, '@')).filter(Boolean))]
        : [];
    const msg = await generateWAMessageFromContent(m.chat, {
        interactiveMessage: proto.Message.InteractiveMessage.create({
            ...(cleanMentions.length ? { contextInfo: { mentionedJid: cleanMentions } } : {}),
            body: proto.Message.InteractiveMessage.Body.create({ text }),
            footer: proto.Message.InteractiveMessage.Footer.create({ text: footer }),
            header: headerObj,
            nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create(nativeFlowPayload)
        })
    }, { quoted: quoted || m, userJid: sock.user?.id });

    await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
    try {
        if (msg?.key?.id && Array.isArray(buttons)) {
            cardReply.register(msg.key.id, buttons);
        }
    } catch (_) {}
    return true;
}

async function sendFallbackMenu({ sock, m, imageBuffer, imageUrl, caption, mentions }) {
    const cleanMentions = Array.isArray(mentions)
        ? [...new Set(mentions.map((j) => String(j || '').trim().replace(/:\d+@/, '@')).filter(Boolean))]
        : [];
    const ctxWrap = cleanMentions.length ? { contextInfo: { mentionedJid: cleanMentions } } : {};
    if (imageBuffer) {
        const okBuf = await safeSendMessage(sock, m.chat, {
            image: imageBuffer,
            caption,
            ...ctxWrap
        }, { quoted: m });
        if (okBuf) return true;
    }
    if (imageUrl) {
        const okUrl = await safeSendMessage(sock, m.chat, {
            image: { url: imageUrl },
            caption,
            ...ctxWrap
        }, { quoted: m });
        if (okUrl) return true;
    }
    return safeSendMessage(sock, m.chat, {
        text: caption,
        ...ctxWrap
    }, { quoted: m });
}

async function sendExtraMenuPages(sock, m, extraPages) {
    if (!Array.isArray(extraPages) || extraPages.length === 0) return;
    for (const pageText of extraPages) {
        if (!pageText) continue;
        await new Promise((r) => setTimeout(r, 350));
        await safeSendMessage(sock, m.chat, { text: pageText }, { quoted: m });
    }
}

async function sendStyledMenu({
    sock,
    m,
    botCtx,
    prefixMgr,
    validCommandsList,
    isCreator,
    categoryTeks = '',
    options = {}
}) {
    const styleId = getMenuStyle(global.db?.settings);
    const identity = botCtx.getBotIdentity(sock);
    const botname = identity.botname || global.botname || 'ASTA';
    const ownerName = identity.ownername || identity.namaOwner || global.namaOwner || 'Alfredo Philia';
    const rawSenderJid = String(m.sender || '').trim().replace(/:\d+@/, '@');
    const senderTag = rawSenderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const senderJid = senderTag
        ? (rawSenderJid.includes('@') ? rawSenderJid : `${senderTag}@s.whatsapp.net`)
        : '';
    const totalFitur = validCommandsList?.length || 0;
    const activePrefix = prefixMgr ? prefixMgr.getDisplayPrefix(global.db?.settings) : '.';
    const imageUrl = identity.image?.menu || global.image?.menu || '';
    const stats = getUserStats(m, isCreator);
    const isAllMenu = Boolean(options.isAllMenu);

    // STYLE 2 — RICH HTML 9:16 (dipilih manual oleh owner via .setmenu 2)
    if (styleId === 2) {
        try {
            const richBlocks = menuRegistry.getMenuBlocks();
            if (Array.isArray(richBlocks) && richBlocks.length) {
                const focusKey = String(options.focus || '').toLowerCase();
                const richTitle = `${botname} • Menu & Fitur`;
                const v2RawBuf = resolveNamedLocalMediaBuffer(sock, botCtx, ['menuv2.jpg', 'menuv2.png', 'menuv2.jpeg']);
                let brandImageDataUri = '';
                if (v2RawBuf) {
                    const v2Thumb = await makeThumbBuffer(v2RawBuf, 128, 128, 68);
                    if (v2Thumb && v2Thumb.length > 0) {
                        brandImageDataUri = `data:image/jpeg;base64,${v2Thumb.toString('base64')}`;
                    }
                }
                const richHtml = menuRegistry.buildMenuHtml({
                    prefix: activePrefix,
                    botName: botname,
                    title: richTitle,
                    total: totalFitur,
                    styleId,
                    focus: focusKey,
                    blocks: richBlocks,
                    brandImageDataUri
                });
                if (richHtml && await menuRegistry.sendMenuHtml(sock, m, richHtml, { title: richTitle })) {
                    return;
                }
            }
        } catch (richErr) {
            console.error('[MenuRenderer] rich html error:', richErr?.message || richErr);
        }
    }

    const imageBuffer = await resolveMenuImageBuffer(sock, botCtx, imageUrl);

    const menuPages = buildCleanMenuPages({
        botname,
        ownerName,
        senderTag,
        totalFitur,
        styleId,
        stats,
        activePrefix,
        categoryTeks,
        isAllMenu,
        useReadmore: false,
        compact: false
    });
    const cleanCaption = menuPages[0];
    const extraPages = menuPages.slice(1);

    const mentions = (senderJid && senderTag && cleanCaption.includes(`@${senderTag}`))
        ? [senderJid]
        : [];
    const botFooterSmallCaps = toSmallCaps(botname);

    try {
        if (styleId === 1 || styleId === 2) {
            const ver = global.versi || '2.1.1';
            const footerLabel = `${String(botname).toUpperCase()} • v${ver}`;
            const focusInput = String(options.focus || '').trim();
            const catDetails = (!isAllMenu && focusInput)
                ? menuRegistry.getCategoryDetails(focusInput)
                : null;
            const localVideoBuf = resolveLocalMenuVideoBuffer(sock, botCtx, ['menuv1.mp4', 'menuv1.gif']);

            if (catDetails) {
                const catCaption = buildCategoryDeckCaption(catDetails, activePrefix);
                const thumbBuf = imageBuffer ? await makeThumbBuffer(imageBuffer, 180, 180, 72) : null;
                const locQuoted = buildLocationThumbQuoted({
                    botname,
                    senderTag,
                    senderJid,
                    thumbBuffer: thumbBuf
                });
                const offerParams = JSON.stringify({
                    limited_time_offer: {
                        text: getTimeGreeting(),
                        url: 'https://whatsapp.com',
                        copy_code: `${catDetails.def.title} • ${catDetails.commands.length} CMD`,
                        expiration_time: Date.now() + 86400000
                    }
                });
                await sendInteractiveCard({
                    sock,
                    m,
                    text: catCaption,
                    footer: footerLabel,
                    videoBuffer: localVideoBuf,
                    gifPlayback: true,
                    imageBuffer,
                    imageUrl,
                    quoted: locQuoted,
                    messageParamsJson: offerParams,
                    buttons: [
                        {
                            name: 'single_select',
                            buttonParamsJson: JSON.stringify({
                                title: '📋 Menu Lainnya',
                                sections: buildMenuSections(activePrefix)
                            })
                        },
                        {
                            name: 'quick_reply',
                            buttonParamsJson: JSON.stringify({
                                display_text: '🏠 Menu Utama',
                                id: prefixCmd('menu', activePrefix)
                            })
                        }
                    ]
                });
                return;
            }

            if (isAllMenu) {
                await sendInteractiveCard({
                    sock,
                    m,
                    text: cleanCaption,
                    footer: footerLabel,
                    imageBuffer,
                    imageUrl,
                    mentions,
                    buttons: [
                        {
                            name: 'single_select',
                            buttonParamsJson: JSON.stringify({
                                title: '📋 Pilih Kategori',
                                sections: buildMenuSections(activePrefix)
                            })
                        },
                        {
                            name: 'quick_reply',
                            buttonParamsJson: JSON.stringify({
                                display_text: '🏠 Menu Utama',
                                id: prefixCmd('menu', activePrefix)
                            })
                        }
                    ]
                });
                await sendExtraMenuPages(sock, m, extraPages);
                return;
            }

            const mainDeckText = buildMainDeckCaption({
                botname,
                ownerName,
                senderTag,
                totalFitur,
                activePrefix,
                pushName: m.pushName,
                isCreator,
                isGroup: Boolean(m.isGroup)
            });
            await sendInteractiveCard({
                sock,
                m,
                text: mainDeckText,
                footer: footerLabel,
                videoBuffer: localVideoBuf,
                gifPlayback: true,
                imageBuffer,
                imageUrl,
                mentions: senderJid && senderTag ? [senderJid] : [],
                quoted: m,
                buttons: [
                    {
                        name: 'single_select',
                        buttonParamsJson: JSON.stringify({
                            title: '📋 Menu Utama',
                            sections: buildMenuSections(activePrefix)
                        })
                    },
                    {
                        name: 'quick_reply',
                        buttonParamsJson: JSON.stringify({
                            display_text: '🎮 Rich Games',
                            id: prefixCmd('menu-game', activePrefix)
                        })
                    },
                    {
                        name: 'quick_reply',
                        buttonParamsJson: JSON.stringify({
                            display_text: '📚 All Menu',
                            id: prefixCmd('allmenu', activePrefix)
                        })
                    }
                ]
            });
            return;
        }

        if (styleId === 3) {
            const v3HeaderBuf = resolveNamedLocalMediaBuffer(sock, botCtx, ['menuv3.jpg', 'menuv3.jpeg']) || imageBuffer;
            const v3PdfBuf = resolveNamedLocalMediaBuffer(sock, botCtx, ['menuv3.png', 'menuv3.jpg', 'menuv3.jpeg']) || imageBuffer;
            const hasHeaderImg = Buffer.isBuffer(v3HeaderBuf) && v3HeaderBuf.length > 0;
            const hasPdfImg = Buffer.isBuffer(v3PdfBuf) && v3PdfBuf.length > 0;
            const pdfDocBuf = Buffer.from(`%PDF-1.4\n% ${botname} Multi-Device Menu\n%%EOF\n`, 'utf8');
            const bannerThumb = hasHeaderImg ? await makeThumbBuffer(v3HeaderBuf, 512, 288, 72) : null;
            const miniDocThumb = hasPdfImg ? await makeThumbBuffer(v3PdfBuf, 200, null, 65) : null;
            const safeDocName = `${toSmallCaps(botname)}.pdf`;

            const docPayload = {
                document: pdfDocBuf,
                mimetype: 'application/pdf',
                fileName: safeDocName,
                pageCount: 1,
                caption: cleanCaption,
                ...(miniDocThumb ? { jpegThumbnail: miniDocThumb } : {}),
                contextInfo: {
                    ...(mentions.length > 0 ? { mentionedJid: mentions } : {}),
                    externalAdReply: {
                        title: botFooterSmallCaps,
                        body: toSmallCaps(`${ownerName} • ${totalFitur} fitur`),
                        mediaType: 1,
                        renderLargerThumbnail: true,
                        showAdAttribution: false,
                        sourceUrl: 'https://whatsapp.com',
                        ...(bannerThumb ? { thumbnail: bannerThumb } : { thumbnailUrl: imageUrl })
                    }
                }
            };

            let sent = await safeSendMessage(sock, m.chat, docPayload, { quoted: m });
            if (!sent) {
                sent = await safeSendMessage(sock, m.chat, {
                    document: pdfDocBuf,
                    mimetype: 'application/pdf',
                    fileName: safeDocName,
                    pageCount: 1,
                    caption: cleanCaption,
                    ...(miniDocThumb ? { jpegThumbnail: miniDocThumb } : {}),
                    ...(mentions.length > 0 ? { contextInfo: { mentionedJid: mentions } } : {})
                }, { quoted: m });
            }
            if (!sent) {
                await sendFallbackMenu({ sock, m, imageBuffer: v3HeaderBuf, imageUrl, caption: cleanCaption, mentions });
            }
            await sendExtraMenuPages(sock, m, extraPages);
            return;
        }

        if (styleId === 4) {
            const v4VideoBuf = resolveLocalMenuVideoBuffer(sock, botCtx, ['menuv4.mp4', 'menuv4.gif']);
            const v4ImageBuf = resolveNamedLocalMediaBuffer(sock, botCtx, ['menuv4.jpg', 'menuv4.png', 'menuv4.jpeg']) || imageBuffer;
            const payload = v4VideoBuf
                ? {
                    video: v4VideoBuf,
                    gifPlayback: true,
                    caption: cleanCaption,
                    ...(mentions.length > 0 ? { contextInfo: { mentionedJid: mentions } } : {})
                }
                : {
                    image: v4ImageBuf || { url: imageUrl },
                    caption: cleanCaption,
                    ...(mentions.length > 0 ? { contextInfo: { mentionedJid: mentions } } : {})
                };

            const sent = await safeSendMessage(sock, m.chat, payload, { quoted: m });
            if (!sent) {
                await sendFallbackMenu({ sock, m, imageBuffer: v4ImageBuf, imageUrl, caption: cleanCaption, mentions });
            }
            await sendExtraMenuPages(sock, m, extraPages);
            return;
        }

        if (styleId === 5) {
            const v5VideoBuf = resolveLocalMenuVideoBuffer(sock, botCtx, ['menuv5.mp4', 'menuv5.gif']);
            const v5ImageBuf = resolveNamedLocalMediaBuffer(sock, botCtx, ['menuv5.jpg', 'menuv5.png', 'menuv5.jpeg']) || imageBuffer;
            const verifiedQuoted = makeVerifiedQuoted(botname, m, false);
            const readmore = String.fromCharCode(8206).repeat(4001);
            const teaserHeader = `✦ *${toSmallCaps(botname)}* — _5-Leaf Grimoire_\n> _Tap "Baca selengkapnya" untuk membuka menu_`;
            const v5Caption = `${teaserHeader}\n${readmore}\n${cleanCaption}`;

            const payload = v5VideoBuf
                ? {
                    video: v5VideoBuf,
                    gifPlayback: true,
                    caption: v5Caption,
                    ...(mentions.length > 0 ? { contextInfo: { mentionedJid: mentions } } : {})
                }
                : {
                    image: v5ImageBuf || { url: imageUrl },
                    caption: v5Caption,
                    ...(mentions.length > 0 ? { contextInfo: { mentionedJid: mentions } } : {})
                };

            let sent = await safeSendMessage(sock, m.chat, payload, { quoted: verifiedQuoted });
            if (!sent) {
                sent = await safeSendMessage(sock, m.chat, payload, { quoted: m });
            }
            if (!sent) {
                await sendFallbackMenu({ sock, m, imageBuffer: v5ImageBuf, imageUrl, caption: cleanCaption, mentions });
            }
            await sendExtraMenuPages(sock, m, extraPages);
            return;
        }

    } catch (err) {
        console.log(`[MenuRenderer] Style ${styleId} error:`, err?.message || err);
        await sendFallbackMenu({
            sock,
            m,
            imageBuffer,
            imageUrl,
            caption: cleanCaption || categoryTeks || botname,
            mentions
        });
        await sendExtraMenuPages(sock, m, extraPages);
    }
}

export {
    MENU_STYLES,
    getMenuCategories,
    getMenuStyle,
    resolveStyleInput,
    getStyleInfo,
    sendStyledMenu,
    buildCleanMenuPages,
    parseMenuBlocks,
    makeVerifiedQuoted,
    toMono,
    toSmallCaps,
    toBoldSans,
    toBoldSans as toMonoBold
};

export const MENU_CATEGORIES = FALLBACK_MENU_CATEGORIES;

export default {
    MENU_STYLES,
    getMenuCategories,
    getMenuStyle,
    resolveStyleInput,
    getStyleInfo,
    sendStyledMenu,
    buildCleanMenuPages,
    parseMenuBlocks,
    makeVerifiedQuoted,
    toMono,
    toSmallCaps,
    toBoldSans,
    toMonoBold: toBoldSans
};
