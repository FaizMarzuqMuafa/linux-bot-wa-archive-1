import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as mongo from './mongo.js';
import astaIdentity, { buildDefaultMessages } from '../config/identity.js';

const als = new AsyncLocalStorage();

const DATA_DIR = path.join(process.cwd(), 'data');
const MAIN_MEDIA_DIR = path.join(process.cwd(), 'assets', 'media');

const DEFAULT_BADWORDS = [
    'kontol', 'memek', 'mmk', 'meki',
    'peler', 'pler', 'ngentot', 'ngntot', 'ngewe', 'jembut',
    'pepek', 'titit'
];

const STORE_DEFAULTS = {
    owner: () => [],
    premium: () => [],
    welcome: () => ({}),
    left: () => ({}),
    badwords: () => ({ words: [...DEFAULT_BADWORDS] }),
    afk: () => ({}),
    claim: () => ({}),
    limit_config: () => ({ defaultLimit: 25, users: {} }),
    limit_usage: () => [],
    limit_bonus: () => ({}),
    amroles: () => ({ pts: {}, resellers: {} }),
    lid_cache: () => ({ lidToPhone: {}, phoneToLid: {}, names: {} }),
    clans: () => ({}),
    clan_invites: () => ({}),
    giveaways: () => ({})
};

function createDefaultStore() {
    const store = {};
    for (const [key, factory] of Object.entries(STORE_DEFAULTS)) {
        store[key] = factory();
    }
    return store;
}

function createDefaultBotData() {
    return {
        users: {},
        groups: {},
        database: {},
        settings: {
            autoread: false,
            autotyping: false,
            isPublic: true,
            prefixMode: 'multi',
            prefix: '.',
            audiomenu: true,
            menuStyle: 1,
            replyStyle: 1,
            levelupNotif: false,
            notifUpdate: false,
            callAudioQuality: 'clear'
        },
        store: createDefaultStore()
    };
}

function normalizeBotData(raw) {
    const defaults = createDefaultBotData();
    const src = raw && typeof raw === 'object' ? raw : {};
    const merged = {
        ...defaults,
        ...src,
        users: src.users && typeof src.users === 'object' ? src.users : defaults.users,
        groups: src.groups && typeof src.groups === 'object' ? src.groups : defaults.groups,
        database: src.database && typeof src.database === 'object' ? src.database : defaults.database,
        settings: {
            ...defaults.settings,
            ...(src.settings && typeof src.settings === 'object' ? src.settings : {})
        },
        store: {
            ...defaults.store,
            ...(src.store && typeof src.store === 'object' ? src.store : {})
        }
    };

    if (typeof merged.settings.audiomenu === 'undefined' || merged.settings.audiomenu === null) {
        merged.settings.audiomenu = true;
    }
    if (typeof merged.settings.levelupNotif !== 'boolean') {
        merged.settings.levelupNotif = false;
    }
    if (typeof merged.settings.notifUpdate !== 'boolean') {
        merged.settings.notifUpdate = false;
    }
    if (!merged.settings.callAudioQuality || typeof merged.settings.callAudioQuality !== 'string') {
        merged.settings.callAudioQuality = 'clear';
    }
    if (!Number.isInteger(merged.settings.replyStyle) || merged.settings.replyStyle < 1 || merged.settings.replyStyle > 2) {
        const parsedReply = parseInt(merged.settings.replyStyle, 10);
        merged.settings.replyStyle = (parsedReply >= 1 && parsedReply <= 2) ? parsedReply : 1;
    }
    if (!Number.isInteger(merged.settings.menuStyle) || merged.settings.menuStyle < 1 || merged.settings.menuStyle > 20) {
        const parsedStyle = parseInt(merged.settings.menuStyle, 10);
        merged.settings.menuStyle = (parsedStyle >= 1 && parsedStyle <= 20) ? parsedStyle : 1;
    }
    if (typeof merged.settings.antidelete !== 'boolean') {
        merged.settings.antidelete = false;
    }
    if (merged.settings.anticall !== 'block' && merged.settings.anticall !== 'reject' && typeof merged.settings.anticall !== 'boolean') {
        merged.settings.anticall = false;
    }
    if (typeof merged.settings.autobio !== 'boolean') {
        merged.settings.autobio = false;
    }
    if (typeof merged.settings.autoreactsw !== 'boolean' && typeof merged.settings.autoreactsw !== 'string') {
        merged.settings.autoreactsw = false;
    }

    for (const [key, factory] of Object.entries(STORE_DEFAULTS)) {
        if (typeof merged.store[key] === 'undefined' || merged.store[key] === null) {
            merged.store[key] = factory();
        }
    }

    return merged;
}

function normalizeRootDb(raw) {
    const base = normalizeBotData(raw);
    if (raw && raw._meta && typeof raw._meta === 'object') {
        base._meta = {
            updatedAt: Number(raw._meta.updatedAt) || 0,
            botNumber: String(raw._meta.botNumber || '')
        };
    } else {
        base._meta = { updatedAt: 0, botNumber: '' };
    }
    return base;
}

function getDatabasePath() {
    const filename = String(global.tempatDB || 'database.json').trim() || 'database.json';
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }
    return path.join(dataDir, filename);
}

function loadRootDbFromDisk() {
    const dbFile = getDatabasePath();
    let parsed = {};
    const existed = fs.existsSync(dbFile);
    if (existed) {
        try {
            parsed = JSON.parse(fs.readFileSync(dbFile, 'utf8') || '{}');
        } catch (e) {
            console.error('[Database] Gagal membaca database.json, menggunakan struktur default:', e.message);
            parsed = {};
        }
    }
    const normalized = normalizeRootDb(parsed);
    if (!existed) {
        // File baru kosong -> biarkan _meta.updatedAt = 0 agar tidak menimpa data MongoDB milik nomor bot saat pindah panel
        writeRootDbToDisk(normalized, false, { keepMetaTimestamp: true });
    }
    return normalized;
}

let activeStorageMode = 'local';
let syncedMongoDocId = '';
let lastDiskSerialized = '';
let lastMongoSerialized = '';
let diskWriteTimer = null;
let diskWriteInFlight = false;
let diskWriteDirty = false;
let mongoPushTimer = null;
let mongoPushInFlight = null;
let lastMongoPushAt = 0;
const MONGO_MIN_INTERVAL_MS = 60 * 1000;

function writeRootDbToDisk(rootObj, force = false, opts = {}) {
    const dbFile = getDatabasePath();
    const dir = path.dirname(dbFile);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (rootObj && typeof rootObj === 'object' && !opts.keepMetaTimestamp) {
        const curBotNum = typeof mongo.getActiveBotNumber === 'function' ? mongo.getActiveBotNumber() : '';
        rootObj._meta = {
            updatedAt: Date.now(),
            botNumber: curBotNum || String(rootObj._meta?.botNumber || '')
        };
    }
    // Gunakan JSON compact (tanpa indentasi 2 spasi) -> ~40% lebih kecil & 3x lebih cepat di-stringify!
    const payload = JSON.stringify(rootObj);
    if (!force && payload === lastDiskSerialized && fs.existsSync(dbFile)) {
        return { dbFile, payload, changed: false };
    }
    const tmpFile = `${dbFile}.tmp`;
    if (force) {
        try {
            fs.writeFileSync(tmpFile, payload, 'utf8');
            fs.renameSync(tmpFile, dbFile);
        } catch (e) {
            try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (_) {}
            fs.writeFileSync(dbFile, payload, 'utf8');
        }
        lastDiskSerialized = payload;
        diskWriteDirty = false;
        return { dbFile, payload, changed: true };
    }

    // Penulisan disk ASYNC agar event loop tidak pernah macet saat menulis file >1MB
    if (diskWriteInFlight) {
        diskWriteDirty = true;
        return { dbFile, payload, changed: true, queued: true };
    }
    diskWriteInFlight = true;
    diskWriteDirty = false;
    const writePayload = payload;
    (async () => {
        let wrote = false;
        try {
            await fs.promises.writeFile(tmpFile, writePayload, 'utf8');
            await fs.promises.rename(tmpFile, dbFile);
            wrote = true;
        } catch (_) {
            try { await fs.promises.unlink(tmpFile); } catch (_) {}
            try {
                await fs.promises.writeFile(dbFile, writePayload, 'utf8');
                wrote = true;
            } catch (_) {}
        }
        if (wrote) {
            lastDiskSerialized = writePayload;
        }
    })().finally(() => {
        diskWriteInFlight = false;
        if (diskWriteDirty) {
            diskWriteDirty = false;
            try { writeRootDbToDisk(getRootDb(), false); } catch (_) {}
        }
    });
    return { dbFile, payload, changed: true };
}

function scheduleDiskWrite() {
    if (diskWriteTimer) return;
    diskWriteTimer = setTimeout(() => {
        diskWriteTimer = null;
        try { writeRootDbToDisk(getRootDb(), false); } catch (_) {}
    }, 15000);
    if (typeof diskWriteTimer.unref === 'function') diskWriteTimer.unref();
}

async function pushRootDbToMongo(force = false, preSerialized = null) {
    if (!mongo.isReadyForSync()) {
        activeStorageMode = 'local';
        return false;
    }
    const now = Date.now();
    if (!force && (now - lastMongoPushAt) < MONGO_MIN_INTERVAL_MS) {
        scheduleMongoPush();
        return true;
    }
    if (mongoPushTimer) {
        clearTimeout(mongoPushTimer);
        mongoPushTimer = null;
    }

    const payload = typeof preSerialized === 'string' ? preSerialized : JSON.stringify(getRootDb());
    if (!force && payload === lastMongoSerialized) {
        return true;
    }

    if (mongoPushInFlight) {
        if (!force) return true;
        try { await mongoPushInFlight; } catch (_) {}
    }

    const latestPayload = force ? JSON.stringify(getRootDb()) : payload;
    if (!force && latestPayload === lastMongoSerialized) {
        return true;
    }

    mongoPushInFlight = (async () => {
        const ok = await mongo.savePayload(latestPayload);
        if (ok) {
            lastMongoSerialized = latestPayload;
            lastMongoPushAt = Date.now();
            activeStorageMode = 'mongodb';
            syncedMongoDocId = mongo.getMongoDocId();
        }
        return ok;
    })();

    try {
        return await mongoPushInFlight;
    } finally {
        mongoPushInFlight = null;
    }
}

function scheduleMongoPush() {
    if (!mongo.isReadyForSync()) return;
    if (mongoPushTimer) return;
    const elapsed = Date.now() - lastMongoPushAt;
    const waitMs = Math.max(5000, MONGO_MIN_INTERVAL_MS - elapsed);
    mongoPushTimer = setTimeout(() => {
        mongoPushTimer = null;
        pushRootDbToMongo(false).catch(() => {});
    }, waitMs);
    if (typeof mongoPushTimer.unref === 'function') mongoPushTimer.unref();
}

function getStorageMode() {
    return activeStorageMode;
}

function getMongoSlotId() {
    return mongo.getMongoDocId();
}

function hasMeaningfulLocalDb(dbObj) {
    if (!dbObj || typeof dbObj !== 'object') return false;
    const userCount = Object.keys(dbObj.users || {}).length;
    const groupCount = Object.keys(dbObj.groups || {}).length;
    const hasExplicitSettings = Boolean(dbObj.settings && Number(dbObj.settings._updatedAt || 0) > 0);
    return userCount > 0 || groupCount > 0 || hasExplicitSettings;
}

async function initStorage() {
    const localDb = loadRootDbFromDisk();
    if (!mongo.isReadyForSync()) {
        activeStorageMode = 'local';
        syncedMongoDocId = '';
        global._mainDb = localDb;
        return { mode: 'local', pendingPairing: mongo.isConfigured(), data: global._mainDb };
    }

    const { connected, payload, docId } = await mongo.loadPayload();
    if (!connected) {
        activeStorageMode = 'local';
        global._mainDb = localDb;
        return { mode: 'local', data: global._mainDb };
    }

    activeStorageMode = 'mongodb';
    syncedMongoDocId = docId || mongo.getMongoDocId();
    const currentBotNum = typeof mongo.getActiveBotNumber === 'function' ? mongo.getActiveBotNumber() : '';
    const localBotNum = String(localDb?._meta?.botNumber || '');
    const localMatchesBot = !localBotNum || !currentBotNum || localBotNum === currentBotNum;

    if (payload && typeof payload === 'object' && Object.keys(payload).length > 0) {
        const cloudNorm = normalizeRootDb(payload);
        const localHasData = localMatchesBot && hasMeaningfulLocalDb(localDb);
        const localTs = localHasData ? Number(localDb?._meta?.updatedAt || 0) : 0;
        const cloudTs = Number(cloudNorm?._meta?.updatedAt || 0);
        const localSettingsTs = localMatchesBot ? Number(localDb?.settings?._updatedAt || 0) : 0;
        const cloudSettingsTs = Number(cloudNorm?.settings?._updatedAt || cloudTs);

        if (localMatchesBot && localSettingsTs > cloudSettingsTs && localDb?.settings) {
            cloudNorm.settings = { ...cloudNorm.settings, ...localDb.settings };
        }
        if (localHasData && localTs > cloudTs && cloudTs > 0) {
            global._mainDb = localDb;
            writeRootDbToDisk(global._mainDb, true);
            await pushRootDbToMongo(true);
            return { mode: 'mongodb', docId: syncedMongoDocId, source: 'local_newer_synced', data: global._mainDb };
        }

        const rawBefore = JSON.stringify(payload);
        global._mainDb = cloudNorm;
        const normAfter = JSON.stringify(global._mainDb);
        writeRootDbToDisk(global._mainDb, true);
        if (normAfter !== rawBefore || (localMatchesBot && localSettingsTs > cloudSettingsTs)) {
            await pushRootDbToMongo(true);
        } else {
            lastMongoSerialized = normAfter;
        }
        applyIdentityOverrides(global._mainDb?.settings?.identityOverrides);
        return { mode: 'mongodb', docId: syncedMongoDocId, source: 'cloud', data: global._mainDb };
    }

    // Jika cache lokal milik nomor bot lain (habis ganti nomor pairing di panel sama), mulai DB bersih untuk nomor baru!
    global._mainDb = localMatchesBot ? localDb : normalizeRootDb({});
    writeRootDbToDisk(global._mainDb, true);
    await pushRootDbToMongo(true);
    applyIdentityOverrides(global._mainDb?.settings?.identityOverrides);
    return { mode: 'mongodb', docId: syncedMongoDocId, source: 'created_new_slot', data: global._mainDb };
}

/**
 * Dipanggil saat koneksi WA open / selesai pairing untuk mengikat database MongoDB ke nomor WA bot (`bot_<nomor>`).
 */
async function bindBotNumberStorage(botNumber) {
    const clean = mongo.setActiveBotNumber(botNumber);
    if (!clean || !mongo.isReadyForSync()) {
        return { mode: activeStorageMode, docId: '' };
    }
    const targetDocId = mongo.getMongoDocId();
    if (activeStorageMode === 'mongodb' && syncedMongoDocId === targetDocId) {
        return { mode: 'mongodb', docId: targetDocId, alreadyBound: true };
    }
    lastMongoSerialized = '';
    lastMongoPushAt = 0;
    return initStorage();
}

function resetBotNumberBinding() {
    mongo.setActiveBotNumber('');
    syncedMongoDocId = '';
    lastMongoSerialized = '';
    lastMongoPushAt = 0;
}

async function flushStorage(force = false) {
    const root = getRootDb();
    const res = writeRootDbToDisk(root, force);
    if (mongo.isReadyForSync()) {
        if (force) {
            await pushRootDbToMongo(true, res.payload);
        } else if (res.changed) {
            await pushRootDbToMongo(false, res.payload);
        }
    }
    return getDatabasePath();
}

global._mainConfig = global._mainConfig || {
    owner: astaIdentity.owner.number,
    namaOwner: astaIdentity.owner.name,
    email: astaIdentity.owner.email,
    packname: astaIdentity.bot.packname,
    author: astaIdentity.bot.author,
    botname: astaIdentity.bot.name,
    asciiName: astaIdentity.bot.asciiName,
    asciiFont: astaIdentity.bot.asciiFont,
    audiomenu: astaIdentity.media.audiomenu,
    messHeader: astaIdentity.messaging.header,
    image: {
        menu: astaIdentity.media.menu,
        qris: astaIdentity.media.qris
    },
    payment: {
        qris: astaIdentity.payment.qris,
        dana: astaIdentity.payment.dana,
        gopay: astaIdentity.payment.gopay,
        an: astaIdentity.payment.an
    },
    channel: {
        name: astaIdentity.channel.name,
        url: astaIdentity.channel.url,
        id: astaIdentity.channel.id
    }
};

if (!global._mainDb || !global._mainDb.store) {
    global._mainDb = loadRootDbFromDisk();
}

function syncDefaultMessages() {
    const nextMess = buildDefaultMessages(
        global._mainConfig?.botname || astaIdentity.bot.name,
        global._mainConfig?.messHeader || astaIdentity.messaging.header
    );
    global.mess = { ...(global.mess && typeof global.mess === 'object' ? global.mess : {}), ...nextMess };
    return global.mess;
}

function applyIdentityOverrides(overrides) {
    if (!overrides || typeof overrides !== 'object') {
        syncDefaultMessages();
        return global._mainConfig;
    }
    const scalarKeys = ['owner', 'namaOwner', 'email', 'packname', 'author', 'botname', 'asciiName', 'asciiFont', 'messHeader'];
    for (const key of scalarKeys) {
        if (typeof overrides[key] === 'string' && overrides[key].trim() !== '') {
            global._mainConfig[key] = overrides[key];
        } else if (key === 'messHeader' && typeof overrides[key] === 'string') {
            global._mainConfig[key] = overrides[key];
        }
    }
    if (typeof overrides.audiomenu === 'boolean') {
        global._mainConfig.audiomenu = overrides.audiomenu;
    }
    if (overrides.image && typeof overrides.image === 'object') {
        global._mainConfig.image = { ...(global._mainConfig.image || {}), ...overrides.image };
    }
    if (overrides.payment && typeof overrides.payment === 'object') {
        global._mainConfig.payment = { ...(global._mainConfig.payment || {}), ...overrides.payment };
    }
    if (overrides.channel && typeof overrides.channel === 'object') {
        global._mainConfig.channel = { ...(global._mainConfig.channel || {}), ...overrides.channel };
    }
    if (global._mainConfig.email) {
        global.cpanelEmail = { ...(global.cpanelEmail || {}), defaultEmail: global._mainConfig.email };
    }
    syncDefaultMessages();
    return global._mainConfig;
}

function getRootDb() {
    if (!global._mainDb || !global._mainDb.store) {
        global._mainDb = normalizeRootDb(global._mainDb);
    }
    return global._mainDb;
}

function reloadRootDb() {
    global._mainDb = loadRootDbFromDisk();
    return global._mainDb;
}

function saveRootDb() {
    scheduleDiskWrite();
    scheduleMongoPush();
    return getDatabasePath();
}

async function saveSettingsNow() {
    const root = getRootDb();
    if (!root.settings || typeof root.settings !== 'object') root.settings = {};
    root.settings._updatedAt = Date.now();
    return flushStorage(true);
}

function normalizeNumber(raw) {
    return String(raw || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function getActiveStore(sock) {
    const store = als.getStore();
    return { sock: sock || store?.sock || null };
}

function normalizeSectionName(name) {
    return String(name || '').replace(/\.json$/i, '').trim();
}

function getSection(sectionName, _sock) {
    const key = normalizeSectionName(sectionName);
    const root = getRootDb();
    if (!root.store) {
        root.store = createDefaultStore(false);
    }
    if (typeof root.store[key] === 'undefined' || root.store[key] === null) {
        const factory = STORE_DEFAULTS[key];
        root.store[key] = factory ? factory(false) : {};
    }
    return root.store[key];
}

function setSection(sectionName, data, _sock) {
    const key = normalizeSectionName(sectionName);
    const root = getRootDb();
    if (!root.store) {
        root.store = createDefaultStore(false);
    }
    root.store[key] = data;
    saveRootDb();
    return data;
}

function getMainSection(sectionName) {
    return getSection(sectionName);
}

function setMainSection(sectionName, data) {
    return setSection(sectionName, data);
}

function setRootDb(data) {
    const root = getRootDb();
    if (!data || data === global._mainDb) return;
    global._mainDb = normalizeRootDb({
        ...(data && typeof data === 'object' ? data : {}),
        store: data?.store || root.store
    });
}

function getAudioMenuDir(_sock) {
    if (!fs.existsSync(MAIN_MEDIA_DIR)) fs.mkdirSync(MAIN_MEDIA_DIR, { recursive: true });
    return MAIN_MEDIA_DIR;
}

function getBotIdentity(_sock) {
    return {
        number: normalizeNumber(global._mainConfig.owner),
        botname: global._mainConfig.botname || astaIdentity.bot.name,
        namaOwner: global._mainConfig.namaOwner || astaIdentity.owner.name,
        owner: global._mainConfig.owner || astaIdentity.owner.number,
        email: global._mainConfig.email || astaIdentity.owner.email,
        packname: global._mainConfig.packname || astaIdentity.bot.packname,
        author: global._mainConfig.author || global._mainConfig.namaOwner || astaIdentity.bot.author,
        asciiName: global._mainConfig.asciiName || global._mainConfig.botname || astaIdentity.bot.asciiName,
        asciiFont: global._mainConfig.asciiFont || astaIdentity.bot.asciiFont || 'ANSI Shadow',
        audiomenu: typeof global._mainConfig.audiomenu === 'boolean' ? global._mainConfig.audiomenu : true,
        messHeader: global._mainConfig.messHeader || '',
        hasCustomMenuImage: false,
        image: global._mainConfig.image || {},
        payment: global._mainConfig.payment || {},
        channel: global._mainConfig.channel || astaIdentity.channel,
        project: astaIdentity.project
    };
}

function getMainOwner() {
    return global._mainConfig.owner || astaIdentity.owner.number;
}

function getMainConfig() {
    return global._mainConfig;
}

function runWithBotContext(sock, fn) {
    return als.run({ sock }, fn);
}

function installGlobalContextProps() {
    const defineCtxProp = (prop, setOnMain) => {
        Object.defineProperty(global, prop, {
            configurable: true,
            enumerable: true,
            get() {
                return global._mainConfig[prop];
            },
            set(val) {
                if (setOnMain) setOnMain(val);
                else global._mainConfig[prop] = val;
            }
        });
    };

    defineCtxProp('botname');
    defineCtxProp('namaOwner');
    defineCtxProp('packname');
    defineCtxProp('owner');
    defineCtxProp('asciiName');
    defineCtxProp('asciiFont');
    defineCtxProp('audiomenu');
    defineCtxProp('image');
    defineCtxProp('payment');
    defineCtxProp('author');
    defineCtxProp('email');
    defineCtxProp('channel');
    defineCtxProp('messHeader');

    Object.defineProperty(global, 'db', {
        configurable: true,
        enumerable: true,
        get() {
            return getRootDb();
        },
        set(val) {
            setRootDb(val);
        }
    });
}

installGlobalContextProps();

export {
    als,
    DATA_DIR,
    MAIN_MEDIA_DIR,
    getDatabasePath,
    getStorageMode,
    getMongoSlotId,
    bindBotNumberStorage,
    resetBotNumberBinding,
    initStorage,
    flushStorage,
    getRootDb,
    setRootDb,
    reloadRootDb,
    saveRootDb,
    saveSettingsNow,
    runWithBotContext,
    getSection,
    setSection,
    getMainSection,
    setMainSection,
    getAudioMenuDir,
    getBotIdentity,
    getMainOwner,
    getMainConfig,
    installGlobalContextProps,
    applyIdentityOverrides,
    syncDefaultMessages
};
