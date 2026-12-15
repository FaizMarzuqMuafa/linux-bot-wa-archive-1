import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import readline from 'node:readline';
import pino from 'pino';
import chalk from 'chalk';
import moment from 'moment-timezone';
import { Boom } from '@hapi/boom';
import { LRUCache } from 'lru-cache';
import { createInMemoryStore } from './memory-store.js';
import * as botCtx from './context.js';
import * as coreCache from './cache.js';
import * as coreLogger from './logger.js';
import * as coreMetrics from './metrics.js';
import { printBanner, padBoxRow, fitVisible } from './banner.js';
import { wrapQueuedSendMessage } from './transport.js';
import { setActiveSocket } from './runtime-state.js';
import DataBase from './database.js';
import { MessagesUpsert, Solving, recordLidMapping, recordLidPair } from './message.js';
import { startSchedulers } from './scheduler.js';
import { loadAllPlugins, stopPluginHotReload } from './plugins.js';
import * as mongo from './mongo.js';
import * as presence from '../services/presence.js';
import { beautifyLegacyCaption } from '../utils/formatter.js';
import { attachChatThemeHelpers } from '../services/chat-theme.js';
import * as antiDelCall from '../services/antidelete-anticall.js';
import * as messageCapture from '../services/message-capture.js';
import * as viewOnceService from '../services/viewonce.js';

const baileys = globalThis.__ASTA_BAILEYS__ || await import('./baileys.js');
if (!baileys || typeof baileys.default !== 'function') {
    throw new Error('Baileys v7 ESM namespace was not initialized.');
}
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    generateMessageID,
    delay,
    Browsers,
    makeCacheableSignalKeyStore
} = baileys;

let ffmpegInstaller = null;
try { const m = await import('ffmpeg-static'); const p = m.default ?? m; if (typeof p === 'string' && p) ffmpegInstaller = { path: p }; } catch {}
if (!ffmpegInstaller) { try { const m = await import('@ffmpeg-installer/ffmpeg'); ffmpegInstaller = m.default ?? m; } catch {} }

chalk.level = 3;

const database = new DataBase();
const MAX_RECONNECT_ATTEMPTS = 10;

let mainDbInitialized = false;
let shutdownHooksInstalled = false;
let currentBotNumber = null;
let reconnecting = false;
let botStarting = false;
let reconnectAttempts = 0;
let unregisteredCloseCount = 0;
let badSessionCount = 0;
let reconnectTimer = null;

const baileysLogger = pino({ level: 'silent' });
function createLruCacheAdapter({ max = 800, ttl = 1800_000 } = {}) {
    const lru = new LRUCache({ max, ttl });
    return {
        get: (k) => lru.get(k),
        set: (k, v, customTtlSec) => {
            if (typeof customTtlSec === 'number' && customTtlSec > 0) {
                lru.set(k, v, { ttl: customTtlSec * 1000 });
            } else {
                lru.set(k, v);
            }
            return true;
        },
        del: (k) => (Array.isArray(k) ? k.reduce((acc, item) => acc + (lru.delete(item) ? 1 : 0), 0) : (lru.delete(k) ? 1 : 0)),
        has: (k) => lru.has(k),
        flushAll: () => lru.clear()
    };
}
const sentMessageCache = createLruCacheAdapter({ max: 800, ttl: 3600 * 1000 });
const msgRetryCounterCache = createLruCacheAdapter({ max: 2000, ttl: 1800 * 1000 });
const userDevicesCache = createLruCacheAdapter({ max: 1500, ttl: 600 * 1000 });
const groupCache = createLruCacheAdapter({ max: 1000, ttl: 300 * 1000 });
const staleGroupCache = new Map();
const inflightGroupMeta = new Map();

const connectionHealth = {
    status: 'idle',
    lastOpenAt: 0,
    lastCloseAt: 0,
    lastDisconnectCode: null,
    lastDisconnectReason: '',
    reconnectAttempts: 0
};

function clearReconnectTimer() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
}

function getConnectionHealth() {
    return {
        ...connectionHealth,
        reconnectAttempts,
        reconnecting,
        botStarting,
        currentBotNumber
    };
}

function installGracefulShutdown() {
    if (shutdownHooksInstalled) return;
    shutdownHooksInstalled = true;

    let shuttingDown = false;
    const handleExitSignal = async (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        try {
            console.log(chalk.yellow(`\n[Shutdown] Menerima ${signal}, menyimpan database terakhir...`));
            if (global._mainStorePruneTimer) {
                clearInterval(global._mainStorePruneTimer);
                global._mainStorePruneTimer = null;
            }
            if (global._wsKeepAliveTimer) {
                clearInterval(global._wsKeepAliveTimer);
                global._wsKeepAliveTimer = null;
            }
            clearReconnectTimer();
            await Promise.race([
                database.write(global.db, true),
                new Promise((resolve) => setTimeout(resolve, 5000))
            ]);
            await mongo.close().catch(() => {});
            try { stopPluginHotReload(); } catch (_) {}
            try { coreCache.flushLidCacheSync(); } catch (_) {}
            try {
                global.socket?.ev?.removeAllListeners();
                global.socket?.ws?.close();
            } catch (_) {}
            console.log(chalk.green('[Shutdown] Database berhasil disimpan.'));
        } catch (e) {
            console.error(chalk.red('[Shutdown] Gagal menyimpan database:'), e.message);
        } finally {
            process.exit(0);
        }
    };

    process.on('SIGINT', () => handleExitSignal('SIGINT'));
    process.on('SIGTERM', () => handleExitSignal('SIGTERM'));
}

global.autoFollowNewsletterId = '';

function ensureRuntimeDirs() {
    for (const dir of ['./data', './tmp', './session']) {
        try {
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        } catch (_) {}
    }
}

function ensureFfmpegPath() {
    try {
        execSync('ffmpeg -version', { stdio: 'ignore' });
    } catch (_) {
        try {
            if (ffmpegInstaller && ffmpegInstaller.path) {
                try { fs.chmodSync(ffmpegInstaller.path, 0o755); } catch {}
                const ffDir = path.dirname(ffmpegInstaller.path);
                if (!String(process.env.PATH || '').includes(ffDir)) {
                    process.env.PATH = `${process.env.PATH || ''}:${ffDir}`;
                }
            }
        } catch {}
    }
}

try {
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
} catch (_) {}

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false
});

function question(promptText) {
    return new Promise((resolve) => {
        try { process.stdout.write(promptText); } catch (_) {}
        rl.once('line', (line) => {
            resolve(String(line || '').replace(/[\r\n]+/g, '').trim());
        });
    });
}

function normalizeBotNumber(input) {
    if (!input) return '';
    let num = String(input).split(':')[0].split('@')[0].replace(/[^0-9]/g, '');
    if (num.startsWith('08')) {
        num = '62' + num.slice(1);
    } else if (num.startsWith('8') && num.length >= 9 && num.length <= 13) {
        num = '62' + num;
    }
    return num;
}

async function waitForTransportOpen(sockInstance, timeoutMs = 25000) {
    if (!sockInstance) throw new Error('Socket belum siap.');
    if (sockInstance.ws?.isOpen || sockInstance.ws?.socket?.readyState === 1) {
        return true;
    }
    if (sockInstance.ws?.isClosed || sockInstance.ws?.isClosing) {
        throw new Error('WebSocket transport ditutup sebelum mencapai status OPEN.');
    }
    let timer = null;
    const openPromise = typeof sockInstance.waitForSocketOpen === 'function'
        ? sockInstance.waitForSocketOpen()
        : new Promise((resolve, reject) => {
            if (sockInstance.ws?.isOpen || sockInstance.ws?.socket?.readyState === 1) return resolve();
            const cleanup = () => {
                sockInstance.ws?.off?.('open', onOpen);
                sockInstance.ws?.off?.('close', onClose);
                sockInstance.ws?.off?.('error', onClose);
            };
            const onOpen = () => { cleanup(); resolve(); };
            const onClose = (err) => { cleanup(); reject(err || new Error('WebSocket tertutup sebelum OPEN')); };
            sockInstance.ws?.on?.('open', onOpen);
            sockInstance.ws?.on?.('close', onClose);
            sockInstance.ws?.on?.('error', onClose);
        });
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout (${timeoutMs}ms) menunggu WebSocket transport OPEN.`)), timeoutMs);
        if (typeof timer.unref === 'function') timer.unref();
    });
    try {
        await Promise.race([openPromise, timeoutPromise]);
        return true;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

function getQRLink(qr) {
    return 'https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=' + encodeURIComponent(qr);
}

function parseNewsletterJids(raw) {
    const source = String(raw || global.autoFollowNewsletterId || '');
    return source
        .split(/[\s,;]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => {
            if (/^\d{10,30}$/.test(item)) return item + '@newsletter';
            if (item.endsWith('@newsletter')) return item;
            const digits = item.replace(/[^0-9]/g, '');
            return digits.length >= 10 ? digits + '@newsletter' : '';
        })
        .filter(Boolean);
}

async function followConfiguredNewsletters(sock, newsletterInput) {
    const jids = parseNewsletterJids(newsletterInput);
    if (!jids.length) return;

    const targetSock = sock || global.socket;
    if (targetSock && typeof targetSock.newsletterFollow === 'function') {
        for (const jid of jids) {
            try { await targetSock.newsletterFollow(jid); } catch (_) {}
        }
    }

}

async function initMainDatabase() {
    if (mainDbInitialized) return;
    try {
        const loadedDb = await database.read();
        if (!loadedDb.settings) loadedDb.settings = {};
        if (typeof loadedDb.settings.audiomenu === 'undefined' || loadedDb.settings.audiomenu === null) {
            loadedDb.settings.audiomenu = true;
        }
        await database.write(loadedDb, false);
        const mode = String(database.getMode ? database.getMode() : 'local').toUpperCase();
        const slotId = typeof botCtx.getMongoSlotId === 'function' ? botCtx.getMongoSlotId() : '';
        console.log(
            chalk.green(
                mode === 'MONGODB'
                    ? `[Database] Siap [MONGODB Cloud (${slotId || 'per-nomor'}) + Cache Lokal data/database.json]`
                    : (global.mongoUri
                        ? '[Database] Siap [Lokal Sementara — MongoDB aktif otomatis per-nomor setelah pairing]'
                        : '[Database] Siap [LOKAL data/database.json]')
            )
        );
        installGracefulShutdown();
        mainDbInitialized = true;
    } catch (e) {
        console.error(chalk.red('[Database] Gagal memuat database:'), e.message);
        process.exit(1);
    }
}

async function handleGroupParticipantsUpdate(sock, anu) {
    try {
        const { id, participants, action } = anu;
        const groupSettings = global.db.groups?.[id];
        if (!groupSettings) return;

        await delay(1500);
        const metadata = await sock.groupMetadata(id).catch(() => null);
        if (!metadata || !metadata.subject) return;
        if (metadata.participants) recordLidMapping(metadata.participants, metadata, sock);

        const groupName = metadata.subject;
        const totalMember = metadata.participants?.length || 0;

        const resolveParticipantJid = (participant) => {
            if (!participant) return '';
            const raw = typeof participant === 'string'
                ? participant
                : (participant.phoneNumber && !String(participant.phoneNumber).endsWith('@lid')
                    ? String(participant.phoneNumber)
                    : String(participant.id || participant.lid || participant.jid || ''));
            if (!raw) return '';
            if (raw.endsWith('@lid')) {
                const found = metadata?.participants?.find((p) => p.lid === raw || p.id === raw);
                return (found && (found.phoneNumber || found.jid)) ? (found.phoneNumber || found.jid) : raw;
            }
            return raw;
        };

        const sendGreetingWithFallback = async (imgUrl, text, jid) => {
            if (imgUrl) {
                try {
                    await sock.sendMessage(id, {
                        image: { url: imgUrl },
                        caption: text,
                        contextInfo: { mentionedJid: [jid] }
                    });
                    return;
                } catch (_) {}
            }
            await sock.sendMessage(id, {
                text,
                contextInfo: { mentionedJid: [jid] }
            });
        };

        if (groupSettings.welcome && action === 'add') {
            const welcomeDb = botCtx.getSection('welcome', sock) || {};
            for (const num of participants) {
                try {
                    const jid = resolveParticipantJid(num);
                    if (!jid) continue;
                    const template =
                        welcomeDb[id]?.welcomeText || 'Halo @user, selamat datang di @group, Kamu Member ke *@totalmember*';
                    const dateNow = moment().tz('Asia/Jakarta').format('dddd, DD MMMM YYYY HH:mm:ss [WIB]');
                    const text = template
                        .replace(/@user/g, '@' + jid.split('@')[0])
                        .replace(/@group/g, groupName)
                        .replace(/@totalmember/g, totalMember)
                        .replace(/@datenow/g, dateNow);
                    const imgUrl = welcomeDb[id]?.welcomeImage || global.image?.menu;
                    await sendGreetingWithFallback(imgUrl, text, jid);
                } catch (e) {
                    console.log('[Welcome] Gagal mengirim pesan:', e.message);
                }
            }
        } else if (groupSettings.left && action === 'remove') {
            const leftDb = botCtx.getSection('left', sock) || {};
            for (const num of participants) {
                try {
                    const jid = resolveParticipantJid(num);
                    if (!jid) continue;
                    const template = leftDb[id]?.leftText || '@user telah keluar dari @group';
                    const dateNow = moment().tz('Asia/Jakarta').format('dddd, DD MMMM YYYY HH:mm:ss [WIB]');
                    const text = template
                        .replace(/@user/g, '@' + jid.split('@')[0])
                        .replace(/@group/g, groupName)
                        .replace(/@totalmember/g, totalMember)
                        .replace(/@datenow/g, dateNow);
                    const imgUrl = leftDb[id]?.leftImage || global.image?.menu;
                    await sendGreetingWithFallback(imgUrl, text, jid);
                } catch (e) {
                    console.log('[Left] Gagal mengirim pesan:', e.message);
                }
            }
        }
    } catch (err) {
        console.log(chalk.yellow('[Group Event] Error:'), err.message);
    }
}

async function startBot() {
    if (botStarting) return global.socket;
    clearReconnectTimer();
    botStarting = true;
    try {
        return await _startBotInner();
    } finally {
        botStarting = false;
    }
}

async function _startBotInner() {
    ensureRuntimeDirs();
    coreCache.hydrateLidCache();
    await loadAllPlugins(true);
    ensureFfmpegPath();
    await initMainDatabase();

    if (global.socket) {
        try {
            global.socket.ev.removeAllListeners();
            global.socket.ws?.close();
        } catch (_) {}
        setActiveSocket(null);
    }

    let loginMethod = '1';
    let verifiedNumber = '';

    // Session WA 100% LOKAL di ./session (SQLite native pada Node >=22.13 untuk sesi baru, atau multi-file JSON untuk sesi lama)
    const nodeParts = process.versions.node.split('.').map(Number);
    const hasNativeSqlite = nodeParts[0] > 22 || (nodeParts[0] === 22 && nodeParts[1] >= 13);
    const hasLegacyCreds = fs.existsSync('session/creds.json');
    const hasSqliteDb = fs.existsSync('session/auth.db');
    const preferSqlite = typeof baileys.useSqliteAuthState === 'function' && (
        process.env.AUTH_STORAGE === 'sqlite' ||
        hasSqliteDb ||
        (hasNativeSqlite && !hasLegacyCreds && process.env.AUTH_STORAGE !== 'json')
    );

    let authResult = null;
    let activeAuthMode = 'multi-file';
    if (preferSqlite) {
        try {
            authResult = await baileys.useSqliteAuthState('session/auth.db');
            activeAuthMode = 'sqlite';
        } catch (sqliteErr) {
            coreLogger.logWarn('Auth', `SQLite auth fallback ke multi-file JSON: ${sqliteErr?.message || sqliteErr}`);
            authResult = await useMultiFileAuthState('session');
        }
    } else {
        authResult = await useMultiFileAuthState('session');
    }
    const { state, saveCreds } = authResult;
    coreMetrics.setAuthMode(activeAuthMode);
    const clearAuthSession = async () => {
        try { fs.rmSync('session', { recursive: true, force: true }); } catch (_) {}
    };
    global._authSessionMode = activeAuthMode;
    const isRegistered = !!state.creds?.registered;
    let sessionWasRegistered = isRegistered;

    if (!isRegistered) {
        const envPairNum = normalizeBotNumber(process.env.PAIRING_NUMBER || process.env.BOT_NUMBER || '');
        if (envPairNum && envPairNum.length >= 8) {
            printBanner();
            loginMethod = '1';
            verifiedNumber = envPairNum;
            console.log(chalk.cyan(`[Headless Pairing] Menggunakan PAIRING_NUMBER dari env: +${verifiedNumber}`));
        } else {
        console.clear();
        printBanner();
        console.log('');

        console.log(chalk.hex('#00BBF9').bold('Metode koneksi:'));
        console.log(chalk.hex('#C77DFF').bold('1. Pairing Code'));
        console.log(chalk.hex('#C77DFF').bold('2. Scan QR'));

        try {
            const choice = await question(chalk.hex('#FFD166').bold('> '));
            loginMethod = choice.trim() === '2' ? '2' : '1';
        } catch (_) {
            loginMethod = '1';
        }

        if (loginMethod === '1') {
            while (!verifiedNumber) {
                let inputNumber = '';
                try {
                    inputNumber = await question(
                        chalk.hex('#00F5D4').bold('# Masukkan Nomor WhatsApp\nContoh : 62812XXX\n> ')
                    );
                } catch (_) {}

                const normalized = normalizeBotNumber(inputNumber);
                if (!normalized || normalized.length < 8) {
                    console.log(
                        chalk.bgRed.white.bold(
                            `\n Format nomor (${inputNumber}) tidak valid! Contoh: 62812xxx\n`
                        )
                    );
                    continue;
                }

                verifiedNumber = normalized;
                console.log(chalk.bgGreen.white.bold('\n Nomor siap digunakan untuk pairing!\n'));
            }
        }
        }
    } else {
        printBanner();
        const sessionNumber = normalizeBotNumber(state.creds.me?.id);
        if (!sessionNumber) {
            console.log(
                chalk.bgRed.white.bold(
                    '\n Session tidak memiliki identitas nomor yang valid! Menghapus session untuk login ulang...\n'
                )
            );
            await clearAuthSession().catch(() => {});
            setTimeout(() => process.exit(1), 1500);
            return;
        }
        currentBotNumber = sessionNumber;
    }

    const store = createInMemoryStore();
    let waVersion;
    try {
        const verRes = await Promise.race([
            fetchLatestBaileysVersion(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('version_fetch_timeout')), 8000))
        ]);
        if (Array.isArray(verRes?.version)) waVersion = verRes.version;
    } catch (verErr) {
        coreLogger.logWarn('Connection', `Gagal mengambil versi WA terbaru, memakai default Baileys: ${verErr?.message || verErr}`);
    }

    const socketAuth = {
        creds: state.creds,
        keys: typeof makeCacheableSignalKeyStore === 'function'
            ? makeCacheableSignalKeyStore(state.keys, baileysLogger)
            : state.keys
    };
    connectionHealth.status = 'connecting';

    const sock = makeWASocket({
        ...(waVersion ? { version: waVersion } : {}),
        printQRInTerminal: false,
        logger: baileysLogger,
        auth: socketAuth,
        browser: (() => {
            const web = Browsers.ubuntu('Chrome');
            if (!socketAuth?.creds?.registered || process.env.ASTA_BROWSER === 'web') return web;
            try {
                const platform = String(socketAuth.creds.platform || '').toLowerCase();
                if (platform.startsWith('smb') && Browsers.SMB_ANDROID) return Browsers.SMB_ANDROID;
                if (typeof Browsers.android === 'function') return Browsers.android('13');
            } catch {}
            coreLogger.logWarn('ViewOnce', 'Baileys ini tidak punya Browsers.android — identitas tetap web (view-once bisa dibatasi WA).');
            return web;
        })(),
        generateHighQualityLinkPreview: false,
        markOnlineOnConnect: false,
        syncFullHistory: false,
        fireInitQueries: true,
        retryRequestDelayMs: 350,
        maxMsgRetryCount: 5,
        msgRetryCounterCache,
        userDevicesCache,
        cachedGroupMetadata: async (jid) => groupCache.get(jid),
        getMessage: async (key) => {
            try {
                if (!key || !key.id) return undefined;
                const cached = sentMessageCache.get(key.id);
                if (cached) return cached;
                const relayHit = global._baileysSentCache?.get(key.id);
                if (relayHit?.msg) return relayHit.msg;
                const loaded = await store.loadMessage(key.remoteJid, key.id);
                if (loaded?.message) return loaded.message;
                const rawDigits = String(key.remoteJid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                if (rawDigits) {
                    const altJids = [];
                    if (global.lidMap?.[rawDigits]) altJids.push(`${global.lidMap[rawDigits]}@s.whatsapp.net`);
                    if (global.phoneToLidMap?.[rawDigits]) altJids.push(`${global.phoneToLidMap[rawDigits]}@lid`);
                    for (const alt of altJids) {
                        const altLoaded = await store.loadMessage(alt, key.id);
                        if (altLoaded?.message) return altLoaded.message;
                    }
                }
                const captured = messageCapture.getCapturedRawMessage(key.remoteJid, key.id);
                if (captured?.message) return captured.message;
                const voStored = viewOnceService.getStoredWAMessage(key);
                if (voStored) return voStored;
            } catch (_) {}
            return undefined;
        },
        connectTimeoutMs: 90000,
        keepAliveIntervalMs: 20000,
        defaultQueryTimeoutMs: 60000
    });
    attachChatThemeHelpers(sock);
    sock.store = store;
    global.store = store;

    const wipeSessionFolder = async () => {
        try { await clearAuthSession(); } catch (_) {}
        try { fs.rmSync('session', { recursive: true, force: true }); } catch (_) {}
        if (typeof botCtx.resetBotNumberBinding === 'function') botCtx.resetBotNumberBinding();
        currentBotNumber = null;
        reconnectAttempts = 0;
        unregisteredCloseCount = 0;
    };

    const scheduleFreshPairingRestart = async (reasonLabel) => {
        if (reconnecting) return;
        reconnecting = true;
        console.log(chalk.hex('#FFB703').bold(`\n[Smart Pairing] ${reasonLabel}`));
        console.log(chalk.hex('#94A3B8')('[Smart Pairing] Menghapus folder session rusak & memulai ulang pairing otomatis dalam 2 detik...\n'));
        await wipeSessionFolder();
        setTimeout(async () => {
            try {
                if (global.socket) {
                    try {
                        global.socket.ev.removeAllListeners();
                        global.socket.ws?.close();
                    } catch (_) {}
                }
                await startBot();
            } catch (e) {
                console.error(chalk.red('[Smart Pairing] Gagal restart pairing:'), e.message);
            } finally {
                reconnecting = false;
            }
        }, 2000);
    };


    sock.safeGroupMetadata = async (jid) => {
        const cached = groupCache.get(jid);
        if (cached) return cached;
        if (inflightGroupMeta.has(jid)) return inflightGroupMeta.get(jid);
        const p = (async () => {
            try {
                const metadata = await sock.groupMetadata(jid);
                groupCache.set(jid, metadata);
                staleGroupCache.set(jid, metadata);
                if (staleGroupCache.size > 500) {
                    const oldest = staleGroupCache.keys().next().value;
                    staleGroupCache.delete(oldest);
                }
                return metadata;
            } catch (err) {
                if (staleGroupCache.has(jid)) {
                    return staleGroupCache.get(jid);
                }
                console.error(chalk.yellow('[Group Metadata Error]'), err.message);
                return { id: jid, subject: 'Unknown', participants: [] };
            } finally {
                inflightGroupMeta.delete(jid);
            }
        })();
        inflightGroupMeta.set(jid, p);
        return p;
    };
    sock.ev.on('group-participants.update', (u) => { if (u?.id) groupCache.del(u.id); });
    sock.ev.on('groups.update', (updates) => {
        if (Array.isArray(updates)) updates.forEach((u) => { if (u?.id) groupCache.del(u.id); });
    });

    if (!isRegistered && loginMethod === '1' && verifiedNumber) {
        (async () => {
            try {
                await waitForTransportOpen(sock, 25000);
                await new Promise((r) => setTimeout(r, 1200));
                if (sock !== global.socket || sock.authState?.creds?.registered) return;
                const code = await sock.requestPairingCode(verifiedNumber, global.custompairing);
                const prettyCode = code && code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
                const b = chalk.hex('#475569');
                const w = 44;
                const r = '─'.repeat(w);
                console.log(
                    [
                        '',
                        b(`╭${r}╮`),
                        padBoxRow('  ' + chalk.hex('#FBBF24').bold('PAIRING CODE : ') + chalk.hex('#10B981').bold(prettyCode), w, b),
                        padBoxRow('  ' + chalk.hex('#94A3B8')(`Nomor        : +${verifiedNumber}`), w, b),
                        b(`╰${r}╯`),
                        ''
                    ].join('\n')
                );
                currentBotNumber = verifiedNumber;
            } catch (pairErr) {
                console.error(chalk.red('[Pairing Error]'), pairErr?.message || pairErr);
                if (!sessionWasRegistered && !sock.authState?.creds?.registered) {
                    await scheduleFreshPairingRestart('Gagal meminta kode pairing (koneksi terputus / nomor bermasalah).');
                }
            }
        })();
    }

    sock.ev.on('creds.update', async () => {
        await saveCreds();
    });

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr && loginMethod === '2') {
            const qrUrl = getQRLink(qr);
            console.log(chalk.green.bold('\nLink QR: ') + chalk.white.bold(qrUrl));
            console.log(chalk.yellow.bold('Silakan buka link dan scan QR\n'));
        }

        if (connection === 'close') {
            const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
            const errMsg = lastDisconnect?.error?.message || 'Unknown';
            connectionHealth.status = 'closed';
            connectionHealth.lastCloseAt = Date.now();
            connectionHealth.lastDisconnectCode = statusCode || null;
            connectionHealth.lastDisconnectReason = errMsg;
            coreMetrics.incReconnect(`${statusCode || 'closed'}: ${errMsg}`);
            const currentlyRegistered = Boolean(sock.authState?.creds?.registered);
            const hasValidSession = sessionWasRegistered || currentlyRegistered;
            console.log(chalk.hex('#FBBF24')(`[Connection] Terputus — kode: ${statusCode || 'Unknown'} (${errMsg})`));

            if (!hasValidSession && statusCode !== DisconnectReason.restartRequired && statusCode !== 515) {
                unregisteredCloseCount++;
                const isFatalAuth = statusCode === DisconnectReason.loggedOut || statusCode === 401 || statusCode === 405;
                if (isFatalAuth || unregisteredCloseCount >= 3) {
                    await scheduleFreshPairingRestart(`Pairing gagal atau terputus sebelum selesai (kode ${statusCode || 'closed'}).`);
                } else if (!reconnecting) {
                    reconnecting = true;
                    console.log(chalk.yellow(`[Connection] Koneksi terputus sebelum pairing selesai (${unregisteredCloseCount}/3), mencoba sambung ulang tanpa menghapus session...`));
                    setTimeout(async () => {
                        try {
                            await startBot();
                        } catch (e) {
                            console.error(chalk.red('[Reconnect] Gagal:'), e.message);
                        } finally {
                            reconnecting = false;
                        }
                    }, 3000);
                }
                return;
            }

            if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                await scheduleFreshPairingRestart(`Perangkat dikeluarkan oleh WhatsApp (Logged Out / kode ${statusCode}).`);
                return;
            }

            if (statusCode === DisconnectReason.badSession || statusCode === 500 || statusCode === DisconnectReason.multideviceMismatch || statusCode === 411) {
                badSessionCount++;
                if (badSessionCount >= 3) {
                    await scheduleFreshPairingRestart(`Sesi rusak/tidak sinkron berulang (kode ${statusCode}).`);
                    return;
                }
            }

            if (statusCode === DisconnectReason.connectionReplaced || statusCode === 440) {
                console.log(chalk.red('[Connection] Koneksi tertimpa (440). Menunggu 15 detik sebelum menyambung ulang (session tetap aman)...'));
                if (!reconnecting) {
                    reconnecting = true;
                    clearReconnectTimer();
                    reconnectTimer = setTimeout(async () => {
                        reconnectTimer = null;
                        try {
                            await startBot();
                        } catch (e) {
                            console.error(chalk.red('[Reconnect 440] Gagal:'), e.message);
                        } finally {
                            reconnecting = false;
                        }
                    }, 15000);
                }
                return;
            }

            const isRestartRequired = statusCode === DisconnectReason.restartRequired || statusCode === 515;
            if (!reconnecting) {
                reconnecting = true;
                if (!isRestartRequired) reconnectAttempts++;
                connectionHealth.reconnectAttempts = reconnectAttempts;
                const cappedAttempt = Math.min(reconnectAttempts, MAX_RECONNECT_ATTEMPTS);
                const jitter = Math.floor(Math.random() * 1200);
                const waitMs = isRestartRequired
                    ? 800
                    : (statusCode === 429 || /rate/i.test(errMsg)
                        ? Math.min(15000 * cappedAttempt, 60000) + jitter
                        : Math.min(3000 * Math.pow(1.35, cappedAttempt), 35000) + jitter);
                try { sock.ev.removeAllListeners(); sock.ws?.close(); } catch (_) {}
                console.log(
                    chalk.hex('#94A3B8')(
                        isRestartRequired
                            ? `[Reconnect] Restart stream diminta server (515), menyambung ulang dalam ${(waitMs / 1000).toFixed(1)}s...`
                            : `[Reconnect] Menyambung ulang (#${reconnectAttempts}) dalam ${(waitMs / 1000).toFixed(1)}s (session aman)...`
                    )
                );
                clearReconnectTimer();
                reconnectTimer = setTimeout(async () => {
                    reconnectTimer = null;
                    try {
                        await startBot();
                    } catch (e) {
                        console.error(chalk.red('[Reconnect] Gagal:'), e.message);
                    } finally {
                        reconnecting = false;
                    }
                }, waitMs);
            }
        } else if (connection === 'open') {
            sessionWasRegistered = true;
            reconnectAttempts = 0;
            unregisteredCloseCount = 0;
            badSessionCount = 0;
            connectionHealth.status = 'open';
            connectionHealth.lastOpenAt = Date.now();
            connectionHealth.reconnectAttempts = 0;
            const connectedNumber = normalizeBotNumber(sock.user?.id || state.creds.me?.id);
            const connectedLid = sock.user?.lid ? String(sock.user.lid).split(':')[0] : '-';

            if (verifiedNumber && connectedNumber && connectedNumber !== verifiedNumber) {
                await scheduleFreshPairingRestart(`Nomor terhubung (${connectedNumber}) berbeda dengan nomor pairing (${verifiedNumber}).`);
                return;
            }

            if (connectedNumber) {
                currentBotNumber = connectedNumber;
                if (typeof botCtx.bindBotNumberStorage === 'function') {
                    try {
                        const bindRes = await botCtx.bindBotNumberStorage(connectedNumber);
                        if (bindRes && bindRes.mode === 'mongodb' && !bindRes.alreadyBound) {
                            console.log(
                                chalk.green(
                                    `[Database] Terhubung ke slot MongoDB khusus nomor +${connectedNumber} (${bindRes.docId}) ✓`
                                )
                            );
                        }
                    } catch (bindErr) {
                        console.warn(chalk.yellow('[Database] Gagal bind slot nomor:'), bindErr?.message || bindErr);
                    }
                }
            }

            const nowWib = moment().tz(global.timezone || 'Asia/Jakarta').format('DD/MM/YYYY HH:mm:ss [WIB]');
            const okB = chalk.hex('#10B981');
            const w = 44;
            const r = '─'.repeat(w);
            console.log(
                [
                    '',
                    okB(`╭${r}╮`),
                    padBoxRow('  ' + chalk.hex('#10B981').bold('● ONLINE ') + chalk.white.bold(fitVisible(`${global.botname || 'ASTA'} Ready`, 31)), w, okB),
                    padBoxRow('  ' + chalk.hex('#94A3B8')('Nomor : ') + chalk.white(fitVisible(`+${connectedNumber || '-'}`, 34)), w, okB),
                    padBoxRow('  ' + chalk.hex('#94A3B8')('LID   : ') + chalk.white(fitVisible(connectedLid, 34)), w, okB),
                    padBoxRow('  ' + chalk.hex('#94A3B8')('Waktu : ') + chalk.white(fitVisible(nowWib, 34)), w, okB),
                    okB(`╰${r}╯`),
                    ''
                ].join('\n')
            );

            // Auto-follow newsletter dinonaktifkan untuk menjaga zero auto-follow policy.

        }
    });

    await store.bind(sock.ev);

    // Baileys v7 emits resolved PN/LID pairs as a dedicated mapping event.
    sock.ev.on('lid-mapping.update', (payload = {}) => {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const item of items) {
            if (item?.lid && item?.pn) recordLidPair(item.lid, item.pn, '', sock);
        }
    });

    sock.resolveUserId = async (jid) => {
        const raw = String(jid || '').trim();
        if (!raw) return { phoneNumber: undefined, lid: undefined };
        if (typeof sock.findUserId === 'function') {
            try {
                const res = await sock.findUserId(raw);
                if (res && (res.phoneNumber || res.lid)) {
                    if (res.lid && res.phoneNumber) recordLidPair(res.lid, res.phoneNumber, '', sock);
                    return res;
                }
            } catch (_) {}
        }
        const digits = raw.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        if (!digits) return { phoneNumber: undefined, lid: undefined };
        if (raw.endsWith('@lid')) {
            const pn = global.lidMap?.[digits] ? `${global.lidMap[digits]}@s.whatsapp.net` : undefined;
            return { phoneNumber: pn, lid: `${digits}@lid` };
        }
        const lid = global.phoneToLidMap?.[digits] ? `${global.phoneToLidMap[digits]}@lid` : undefined;
        return { phoneNumber: `${digits}@s.whatsapp.net`, lid };
    };
    // Optimasi RAM: Prune store.messages, cache relay, & file tmp setiap 5 menit agar RAM tetap hemat & stabil 24/7
    if (global._mainStorePruneTimer) clearInterval(global._mainStorePruneTimer);
    global._mainStorePruneTimer = setInterval(() => {
        try {
            if (store?.messages) {
                const jids = Object.keys(store.messages);
                if (jids.length > 220) {
                    for (const oldJid of jids.slice(0, jids.length - 220)) {
                        delete store.messages[oldJid];
                    }
                }
                for (const jid of Object.keys(store.messages)) {
                    const dict = store.messages[jid];
                    if (dict?.array && dict.array.length > 50) {
                        const removed = dict.array.splice(0, dict.array.length - 50);
                        if (dict.dict) {
                            for (const rm of removed) {
                                if (rm?.key?.id) delete dict.dict[rm.key.id];
                            }
                        }
                    }
                }
            }
            if (global._baileysSentCache instanceof Map && global._baileysSentCache.size > 600) {
                const drop = global._baileysSentCache.size - 600;
                let i = 0;
                for (const k of global._baileysSentCache.keys()) {
                    if (i++ >= drop) break;
                    global._baileysSentCache.delete(k);
                }
            }
            const tmpDir = path.join(process.cwd(), 'tmp');
            if (fs.existsSync(tmpDir)) {
                const now = Date.now();
                for (const f of fs.readdirSync(tmpDir)) {
                    const fp = path.join(tmpDir, f);
                    try {
                        const st = fs.statSync(fp);
                        if (now - st.mtimeMs > 15 * 60 * 1000) {
                            fs.rmSync(fp, { recursive: true, force: true });
                        }
                    } catch (_) {}
                }
            }
            coreCache.cooldownCache.pruneExpired();
            coreCache.rateLimitCache.pruneExpired();
            coreCache.groupMetaCache.pruneExpired();
            if (typeof global.gc === 'function') global.gc();
        } catch (_) {}
    }, 5 * 60 * 1000);
    if (typeof global._mainStorePruneTimer.unref === 'function') global._mainStorePruneTimer.unref();

    // Watchdog koneksi WebSocket + AutoBio (setiap 45 detik)
    if (global._wsKeepAliveTimer) clearInterval(global._wsKeepAliveTimer);
    global._wsKeepAliveTimer = setInterval(() => {
        try {
            const curSock = global.socket;
            const wsReady = Boolean(curSock?.ws?.isOpen || curSock?.ws?.socket?.readyState === 1 || curSock?.ws?.readyState === 1);
            if (curSock?.ws && typeof curSock.ws.ping === 'function' && wsReady) {
                curSock.ws.ping();
            }
            if (curSock?.user && global.db?.settings?.autobio === true && typeof curSock.updateProfileStatus === 'function') {
                const upSec = Math.floor(process.uptime());
                const h = Math.floor(upSec / 3600);
                const m = Math.floor((upSec % 3600) / 60);
                const bio = `${global.botname || 'ASTA'} v${global.versi || '1.5'} • Aktif ${h}j ${m}m`;
                curSock.updateProfileStatus(bio).catch(() => {});
            }
        } catch (_) {}
    }, 45 * 1000);
    if (typeof global._wsKeepAliveTimer.unref === 'function') global._wsKeepAliveTimer.unref();

    await Solving(sock, store);
    setActiveSocket(sock);

    startSchedulers(database);

    sock.ev.on('messages.upsert', async (chatUpdate) => {
        try {
            messageCapture.captureUpsert(sock, chatUpdate);
        } catch (_) {}
        try {
            for (const msg of (chatUpdate?.messages || [])) {
                if (!msg?.message) continue;
                viewOnceService.rememberWAMessage(msg);
                if (chatUpdate?.type === 'notify') viewOnceService.capture(sock, msg);
            }
        } catch (_) {}
        try {
            await MessagesUpsert(sock, chatUpdate, store);
        } catch (err) {
            console.error(chalk.red('[Messages Upsert Error]'), err);
        }
    });

    sock.ev.on('messages.update', (updates) => {
        try {
            messageCapture.captureUpdates(sock, updates);
        } catch (_) {}
        antiDelCall.handleMessagesUpdateForAntiDelete(sock, updates).catch((e) => coreLogger.logWarn('AntiDelete', e?.message || e));
    });

    sock.ev.on('messaging-history.set', (historyPayload) => {
        try {
            messageCapture.captureHistorySet(sock, historyPayload);
        } catch (_) {}
    });

    sock.ev.on('call', (calls) => {
        antiDelCall.handleIncomingCalls(sock, calls).catch((e) => coreLogger.logWarn('AntiCall', e?.message || e));
    });

    sock.ev.on('group-participants.update', (anu) => handleGroupParticipantsUpdate(sock, anu));

    const captureContactsLid = (contacts) => {
        if (!Array.isArray(contacts)) return;
        for (const c of contacts) {
            if (!c) continue;
            const cName = c.notify || c.name || c.verifiedName || '';
            if (c.id && c.lid) recordLidPair(c.lid, c.id, cName, sock);
            else if (c.id && cName) recordLidPair('', c.id, cName, sock);
        }
    };
    sock.ev.on('contacts.upsert', captureContactsLid);
    sock.ev.on('contacts.update', captureContactsLid);

    try {
        presence.attachPresenceListener(sock);
    } catch (e) { coreLogger.logWarn('Presence', e?.message || e); }

    wrapQueuedSendMessage(sock, sentMessageCache);

    return sock;
}

export { startBot, normalizeBotNumber, getConnectionHealth };
export default { startBot, normalizeBotNumber, getConnectionHealth };
