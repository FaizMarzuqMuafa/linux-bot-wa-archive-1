import fs from 'fs';
import path from 'path';
import { formatCard, toMono, toBoldSans } from '../../../utils/formatter.js';
import astaIdentity, { buildDefaultMessages } from '../../../config/identity.js';
import * as botCtx from '../../../core/context.js';

const MAIN_DEFAULT_CONFIG = {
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

function getSettingsPath() {
    return path.join(process.cwd(), 'settings.js');
}

function escapeSingleQuote(val) {
    return String(val ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r?\n/g, ' ');
}

function escapeDoubleQuote(val) {
    return String(val ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, ' ');
}

function requireMainSetupAccess(ctx) {
    const { isCreator, isMainOwner, Reply } = ctx;
    if (!isCreator || !isMainOwner) {
        Reply(global.mess.owner);
        return false;
    }
    return true;
}

function clearMediaCaches() {
    if (global._menuImgCache && typeof global._menuImgCache.clear === 'function') {
        global._menuImgCache.clear();
    }
    if (global._audioMenuCache instanceof Map) {
        global._audioMenuCache.clear();
    } else {
        global._audioMenuCache = new Map();
    }
}

function persistIdentityOverride(patch = {}) {
    try {
        const db = global.db;
        if (db && typeof db === 'object') {
            if (!db.settings || typeof db.settings !== 'object') db.settings = {};
            const prev = (db.settings.identityOverrides && typeof db.settings.identityOverrides === 'object')
                ? db.settings.identityOverrides
                : {};
            const next = { ...prev };
            for (const [k, v] of Object.entries(patch)) {
                if (v && typeof v === 'object' && !Array.isArray(v)) {
                    next[k] = { ...(prev[k] && typeof prev[k] === 'object' ? prev[k] : {}), ...v };
                } else {
                    next[k] = v;
                }
            }
            db.settings.identityOverrides = next;
            db.settings._updatedAt = Date.now();
            botCtx.saveRootDb();
        }
    } catch (e) {
        console.error('[Setup] Gagal simpan identityOverrides ke database:', e.message);
    }
}

function clearIdentityOverrides() {
    try {
        const db = global.db;
        if (db && typeof db === 'object' && db.settings && typeof db.settings === 'object') {
            delete db.settings.identityOverrides;
            db.settings._updatedAt = Date.now();
            botCtx.saveRootDb();
        }
    } catch (e) {
        console.error('[Setup] Gagal reset identityOverrides di database:', e.message);
    }
}

function syncRuntimeSideEffects(key, value) {
    if (key === 'botname' || key === 'messHeader') {
        if (typeof botCtx.syncDefaultMessages === 'function') {
            botCtx.syncDefaultMessages();
        } else {
            global.mess = {
                ...(global.mess || {}),
                ...buildDefaultMessages(global._mainConfig?.botname, global._mainConfig?.messHeader)
            };
        }
    }
    if (key === 'email') {
        global.cpanelEmail = { ...(global.cpanelEmail || {}), defaultEmail: String(value || '') };
    }
}

function updateSettingsScalar(key, value, { isBoolean = false } = {}) {
    global._mainConfig = global._mainConfig || {};
    global._mainConfig[key] = value;

    persistIdentityOverride({ [key]: value });
    syncRuntimeSideEffects(key, value);

    const settingsPath = getSettingsPath();
    if (!fs.existsSync(settingsPath)) return true;

    try {
        let src = fs.readFileSync(settingsPath, 'utf8');
        const literal = isBoolean ? (value ? 'true' : 'false') : `'${escapeSingleQuote(value)}'`;
        const re = new RegExp(`(global\\.${key}\\s*=\\s*)([^;\\n]+)(;)`);
        if (re.test(src)) {
            src = src.replace(re, `$1${literal}$3`);
        } else {
            const anchor = '// Hot-reload plugin aktif secara otomatis melalui src/core/plugins.js.';
            const line = `global.${key} = ${literal};\n`;
            src = src.includes(anchor) ? src.replace(anchor, `${line}\n${anchor}`) : `${src}\n${line}`;
        }
        fs.writeFileSync(settingsPath, src, 'utf8');
        return true;
    } catch (e) {
        console.error(`[Setup] Gagal simpan ${key} ke settings.js:`, e.message);
        return false;
    }
}

function updateSettingsImage(patch = {}) {
    global._mainConfig = global._mainConfig || {};
    const prevImg = global._mainConfig.image || {};
    const nextImg = {
        menu: prevImg.menu || MAIN_DEFAULT_CONFIG.image.menu,
        qris: prevImg.qris || MAIN_DEFAULT_CONFIG.image.qris,
        ...(prevImg.menuVideo ? { menuVideo: prevImg.menuVideo } : {}),
        ...(prevImg.menuGif ? { menuGif: prevImg.menuGif } : {}),
        ...patch
    };
    global._mainConfig.image = nextImg;
    clearMediaCaches();
    persistIdentityOverride({ image: nextImg });

    const settingsPath = getSettingsPath();
    if (!fs.existsSync(settingsPath)) return nextImg;

    try {
        let src = fs.readFileSync(settingsPath, 'utf8');
        const entries = Object.entries(nextImg)
            .map(([k, v]) => `\t${k}: "${escapeDoubleQuote(v)}"`)
            .join(',\n');
        const block = `global.image = {\n${entries}\n};`;
        if (/global\.image\s*=\s*\{[\s\S]*?\};/.test(src)) {
            src = src.replace(/global\.image\s*=\s*\{[\s\S]*?\};/, block);
        } else {
            src += `\n${block}\n`;
        }
        fs.writeFileSync(settingsPath, src, 'utf8');
    } catch (e) {
        console.error('[Setup] Gagal simpan global.image ke settings.js:', e.message);
    }
    return nextImg;
}

function updateSettingsPayment(patch = {}) {
    global._mainConfig = global._mainConfig || {};
    const nextPay = {
        qris: global._mainConfig.payment?.qris || '',
        dana: global._mainConfig.payment?.dana || '',
        gopay: global._mainConfig.payment?.gopay || '',
        an: global._mainConfig.payment?.an || '',
        ...patch
    };
    global._mainConfig.payment = nextPay;
    persistIdentityOverride({ payment: nextPay });

    const settingsPath = getSettingsPath();
    if (fs.existsSync(settingsPath)) {
        try {
            let src = fs.readFileSync(settingsPath, 'utf8');
            const block =
                `global.payment = {\n` +
                `\tqris: "${escapeDoubleQuote(nextPay.qris || '')}",\n` +
                `\tdana: "${escapeDoubleQuote(nextPay.dana || '')}",\n` +
                `\tgopay: "${escapeDoubleQuote(nextPay.gopay || '')}",\n` +
                `\tan: "${escapeDoubleQuote(nextPay.an || '')}"\n` +
                `};`;
            if (/global\.payment\s*=\s*\{[\s\S]*?\};/.test(src)) {
                src = src.replace(/global\.payment\s*=\s*\{[\s\S]*?\};/, block);
            } else {
                src += `\n${block}\n`;
            }
            fs.writeFileSync(settingsPath, src, 'utf8');
        } catch (e) {
            console.error('[Setup] Gagal simpan global.payment ke settings.js:', e.message);
        }
    }

    if (patch.qris) {
        updateSettingsImage({ qris: patch.qris });
    }
    return nextPay;
}

function updateIdentityChannel(patch = {}) {
    global._mainConfig = global._mainConfig || {};
    const prevCh = global._mainConfig.channel || MAIN_DEFAULT_CONFIG.channel;
    const nextCh = {
        name: prevCh.name || MAIN_DEFAULT_CONFIG.channel.name,
        url: prevCh.url || MAIN_DEFAULT_CONFIG.channel.url,
        id: prevCh.id || MAIN_DEFAULT_CONFIG.channel.id,
        ...patch
    };
    global._mainConfig.channel = nextCh;
    persistIdentityOverride({ channel: nextCh });

    const settingsPath = getSettingsPath();
    if (fs.existsSync(settingsPath)) {
        try {
            let src = fs.readFileSync(settingsPath, 'utf8');
            const block =
                `global.channel = {\n` +
                `\tname: "${escapeDoubleQuote(nextCh.name || '')}",\n` +
                `\turl: "${escapeDoubleQuote(nextCh.url || '')}",\n` +
                `\tid: "${escapeDoubleQuote(nextCh.id || '')}"\n` +
                `};`;
            if (/global\.channel\s*=\s*\{[\s\S]*?\};/.test(src)) {
                src = src.replace(/global\.channel\s*=\s*\{[\s\S]*?\};/, block);
            } else {
                const anchor = '// Hot-reload plugin aktif secara otomatis melalui src/core/plugins.js.';
                src = src.includes(anchor) ? src.replace(anchor, `${block}\n\n${anchor}`) : `${src}\n${block}\n`;
            }
            fs.writeFileSync(settingsPath, src, 'utf8');
        } catch (e) {
            console.error('[Setup] Gagal simpan global.channel ke settings.js:', e.message);
        }
    }
    return nextCh;
}

async function uploadImageToCdn(buffer, mimeType, uploadToCDN) {
    try {
        const uploader = (await import('../../../services/uploader.js')).default ?? await import('../../../services/uploader.js');
        const generateFilename = (m) => `upload_${Date.now()}.${uploader.getMimeExt(m)}`;
        const top4topRes = await uploader.uploadTop4Top(buffer, mimeType, generateFilename).catch(() => null);
        if (top4topRes?.downloadUrl) return top4topRes.downloadUrl;
        const uni = await uploader.uploadUniversalTourl(buffer, mimeType).catch(() => null);
        if (uni?.url) return uni.url;
    } catch (_) {}
    if (typeof uploadToCDN === 'function') {
        const fallback = await uploadToCDN(buffer, mimeType).catch(() => null);
        if (fallback) return fallback;
    }
    return '';
}

async function saveMainLocalMenuImage(bufferOrUrl, axios) {
    try {
        const mediaDir = path.join(process.cwd(), 'assets', 'media');
        if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true });
        let buf = Buffer.isBuffer(bufferOrUrl) ? bufferOrUrl : null;
        if (!buf && typeof bufferOrUrl === 'string' && /^https?:\/\//i.test(bufferOrUrl) && axios) {
            const res = await axios.get(bufferOrUrl, { responseType: 'arraybuffer', timeout: 15000 }).catch(() => null);
            if (res && res.status === 200 && res.data && res.data.length > 512) {
                buf = Buffer.from(res.data);
            }
        }
        if (buf && buf.length > 0) {
            for (const old of ['menu.png', 'menu.jpeg', 'menu.jpg']) {
                const p = path.join(mediaDir, old);
                if (old !== 'menu.jpg' && fs.existsSync(p)) {
                    try { fs.unlinkSync(p); } catch (_) {}
                }
            }
            fs.writeFileSync(path.join(mediaDir, 'menu.jpg'), buf);
            clearMediaCaches();
            return true;
        }
    } catch (_) {}
    return false;
}

async function saveMainLocalMenuVideo(bufferOrUrl, axios, ext = 'mp4') {
    try {
        const mediaDir = path.join(process.cwd(), 'assets', 'media');
        if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true });
        let buf = Buffer.isBuffer(bufferOrUrl) ? bufferOrUrl : null;
        if (!buf && typeof bufferOrUrl === 'string' && /^https?:\/\//i.test(bufferOrUrl) && axios) {
            const res = await axios.get(bufferOrUrl, { responseType: 'arraybuffer', timeout: 25000 }).catch(() => null);
            if (res && res.status === 200 && res.data && res.data.length > 512) {
                buf = Buffer.from(res.data);
            }
        }
        if (buf && buf.length > 0) {
            const safeExt = ext === 'gif' ? 'gif' : 'mp4';
            for (const old of ['menu.mp4', 'menu.gif']) {
                const p = path.join(mediaDir, old);
                if (old !== `menu.${safeExt}` && fs.existsSync(p)) {
                    try { fs.unlinkSync(p); } catch (_) {}
                }
            }
            const outPath = path.join(mediaDir, `menu.${safeExt}`);
            fs.writeFileSync(outPath, buf);
            clearMediaCaches();
            return outPath;
        }
    } catch (_) {}
    return '';
}

function normalizeWaNumber(raw) {
    let digits = String(raw || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    if (digits.startsWith('08')) digits = '62' + digits.slice(1);
    else if (digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) digits = '62' + digits;
    return digits;
}

export default {
    MAIN_DEFAULT_CONFIG,
    formatCard,
    toMono,
    toBoldSans,
    requireMainSetupAccess,
    clearMediaCaches,
    persistIdentityOverride,
    clearIdentityOverrides,
    updateSettingsScalar,
    updateSettingsImage,
    updateSettingsPayment,
    updateIdentityChannel,
    uploadImageToCdn,
    saveMainLocalMenuImage,
    saveMainLocalMenuVideo,
    normalizeWaNumber
};

export {
    MAIN_DEFAULT_CONFIG,
    formatCard,
    toMono,
    toBoldSans,
    requireMainSetupAccess,
    clearMediaCaches,
    persistIdentityOverride,
    clearIdentityOverrides,
    updateSettingsScalar,
    updateSettingsImage,
    updateSettingsPayment,
    updateIdentityChannel,
    uploadImageToCdn,
    saveMainLocalMenuImage,
    saveMainLocalMenuVideo,
    normalizeWaNumber
};
