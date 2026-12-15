import fs from 'node:fs';
import path from 'node:path';

const CAPTURE_FILE = path.join(process.cwd(), 'data', 'message-capture.json');
const MAX_RAW_MESSAGES = 2000;
const MAX_CAPTURE_LOG = 500;
const SAVE_DEBOUNCE_MS = 3000;

const RAW_BY_COMPOSITE = (global._MSG_CAPTURE_RAW = global._MSG_CAPTURE_RAW || new Map());
const RAW_BY_ID = (global._MSG_CAPTURE_BY_ID = global._MSG_CAPTURE_BY_ID || new Map());
const CAPTURE_LOG = (global._MSG_CAPTURE_LOG = global._MSG_CAPTURE_LOG || []);
const CAPTURE_META = (global._MSG_CAPTURE_META = global._MSG_CAPTURE_META || {
    enabled: true,
    persist: true,
    totalUpserts: 0,
    totalUpdates: 0,
    totalHistory: 0,
    totalViewOnce: 0,
    lastCapturedAt: 0
});

let loadedFromDisk = false;
let saveTimer = null;

function loadCaptureLogOnce() {
    if (loadedFromDisk) return;
    loadedFromDisk = true;
    try {
        if (!fs.existsSync(CAPTURE_FILE)) return;
        const parsed = JSON.parse(fs.readFileSync(CAPTURE_FILE, 'utf8'));
        if (Array.isArray(parsed) && CAPTURE_LOG.length === 0) {
            for (const entry of parsed.slice(-MAX_CAPTURE_LOG)) {
                if (entry && entry.id) CAPTURE_LOG.push(entry);
            }
        }
    } catch (_) {}
}

function scheduleSaveLog() {
    if (!CAPTURE_META.persist || saveTimer) return;
    saveTimer = setTimeout(() => {
        saveTimer = null;
        try {
            fs.mkdirSync(path.dirname(CAPTURE_FILE), { recursive: true });
            const snapshot = CAPTURE_LOG.slice(-MAX_CAPTURE_LOG);
            fs.promises.writeFile(CAPTURE_FILE, JSON.stringify(snapshot), 'utf8').catch(() => {});
        } catch (_) {}
    }, SAVE_DEBOUNCE_MS);
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

function toTimestampMs(val) {
    if (!val) return Date.now();
    if (typeof val === 'number') return val < 1e12 ? val * 1000 : val;
    if (typeof val === 'object') {
        if (typeof val.toNumber === 'function') {
            const n = val.toNumber();
            return n < 1e12 ? n * 1000 : n;
        }
        if (typeof val.low === 'number') {
            return val.low < 1e12 ? val.low * 1000 : val.low;
        }
    }
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return Date.now();
    return n < 1e12 ? n * 1000 : n;
}

function detectMessageSummary(rawMessage) {
    if (!rawMessage || typeof rawMessage !== 'object') {
        return { type: 'stub', text: '', isMedia: false, isViewOnce: false };
    }
    let cur = rawMessage;
    let isViewOnce = false;
    const wrappers = [
        'deviceSentMessage',
        'ephemeralMessage',
        'viewOnceMessage',
        'viewOnceMessageV2',
        'viewOnceMessageV2Extension',
        'spoilerMessage',
        'documentWithCaptionMessage',
        'editedMessage',
        'associatedChildMessage',
        'botInvokeMessage',
        'groupMentionedMessage'
    ];
    for (let i = 0; i < 8 && cur && typeof cur === 'object'; i++) {
        let unwrapped = null;
        for (const w of wrappers) {
            if (cur[w] && typeof cur[w] === 'object') {
                if (/viewOnce|spoiler/i.test(w)) isViewOnce = true;
                if (cur[w].message && typeof cur[w].message === 'object') {
                    unwrapped = cur[w].message;
                    break;
                }
            }
        }
        if (!unwrapped && cur.protocolMessage?.editedMessage) {
            unwrapped = cur.protocolMessage.editedMessage;
        }
        if (!unwrapped) break;
        cur = unwrapped;
    }

    const keys = Object.keys(cur).filter((k) => k !== 'messageContextInfo' && k !== 'senderKeyDistributionMessage');
    const type = keys[0] || Object.keys(rawMessage)[0] || 'unknown';
    const node = cur[type];
    if (node && typeof node === 'object' && (node.viewOnce || node.contextInfo?.isSpoiler)) {
        isViewOnce = true;
    }

    const mediaTypes = new Set(['imageMessage', 'videoMessage', 'ptvMessage', 'audioMessage', 'documentMessage', 'stickerMessage', 'lottieStickerMessage']);
    const isMedia = mediaTypes.has(type);
    const text =
        (typeof cur.conversation === 'string' && cur.conversation) ||
        node?.text ||
        node?.caption ||
        node?.selectedDisplayText ||
        node?.title ||
        node?.fileName ||
        '';

    return {
        type,
        text: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 400),
        isMedia,
        isViewOnce
    };
}

function storeRawMessage(msg) {
    if (!msg || !msg.key || !msg.key.id) return;
    const jid = msg.key.remoteJid || '';
    const id = msg.key.id;
    const composite = `${jid}:${id}`;

    if (RAW_BY_COMPOSITE.has(composite)) {
        const existing = RAW_BY_COMPOSITE.get(composite);
        if (msg.message && !existing.message) {
            RAW_BY_COMPOSITE.set(composite, msg);
            RAW_BY_ID.set(id, msg);
        }
    } else {
        RAW_BY_COMPOSITE.set(composite, msg);
        RAW_BY_ID.set(id, msg);
        if (RAW_BY_COMPOSITE.size > MAX_RAW_MESSAGES) {
            const oldestKey = RAW_BY_COMPOSITE.keys().next().value;
            if (oldestKey !== undefined) RAW_BY_COMPOSITE.delete(oldestKey);
        }
        if (RAW_BY_ID.size > MAX_RAW_MESSAGES) {
            const oldestId = RAW_BY_ID.keys().next().value;
            if (oldestId !== undefined) RAW_BY_ID.delete(oldestId);
        }
    }
}

function appendLogEntry(msg, source = 'upsert', upsertType = 'notify') {
    loadCaptureLogOnce();
    const id = msg?.key?.id || '';
    const chatJid = msg?.key?.remoteJid || '';
    if (!id || !chatJid) return null;

    const senderJid = msg?.key?.participant || msg?.participant || (msg?.key?.fromMe ? 'me' : chatJid);
    const summary = detectMessageSummary(msg.message);
    const now = Date.now();

    const existingIdx = CAPTURE_LOG.findIndex((item) => item.id === id && item.chatJid === chatJid);
    if (existingIdx !== -1) {
        const prev = CAPTURE_LOG[existingIdx];
        if (msg.message && (prev.type === 'stub' || !prev.text)) {
            CAPTURE_LOG[existingIdx] = {
                ...prev,
                type: summary.type,
                text: summary.text || prev.text,
                isMedia: summary.isMedia || prev.isMedia,
                isViewOnce: summary.isViewOnce || prev.isViewOnce,
                updatedAt: now
            };
            scheduleSaveLog();
        }
        return CAPTURE_LOG[existingIdx];
    }

    const entry = {
        id,
        chatJid,
        senderJid,
        pushName: msg.pushName || '',
        fromMe: Boolean(msg.key?.fromMe),
        source,
        upsertType,
        type: summary.type,
        text: summary.text,
        isMedia: summary.isMedia,
        isViewOnce: summary.isViewOnce,
        timestamp: toTimestampMs(msg.messageTimestamp),
        capturedAt: now,
        updatedAt: now
    };
    CAPTURE_LOG.push(entry);
    if (CAPTURE_LOG.length > MAX_CAPTURE_LOG) {
        CAPTURE_LOG.splice(0, CAPTURE_LOG.length - MAX_CAPTURE_LOG);
    }
    CAPTURE_META.lastCapturedAt = now;
    scheduleSaveLog();
    return entry;
}

function captureSingleMessage(msg, source = 'upsert', upsertType = 'notify') {
    if (!CAPTURE_META.enabled || !msg || !msg.key || !msg.key.id) return null;

    storeRawMessage(msg);

    if (msg.message) {
        const summary = detectMessageSummary(msg.message);
        if (summary.isViewOnce) CAPTURE_META.totalViewOnce += 1;
    }

    return appendLogEntry(msg, source, upsertType);
}

function captureUpsert(_sock, payload = {}) {
    if (!CAPTURE_META.enabled) return 0;
    const list = Array.isArray(payload?.messages) ? payload.messages : [];
    const upsertType = payload?.type || 'notify';
    let count = 0;
    for (const msg of list) {
        if (!msg || !msg.key?.id) continue;
        captureSingleMessage(msg, 'upsert', upsertType);
        count += 1;
    }
    CAPTURE_META.totalUpserts += count;
    return count;
}

function captureUpdates(_sock, updates = []) {
    if (!CAPTURE_META.enabled || !Array.isArray(updates)) return 0;
    loadCaptureLogOnce();
    let count = 0;
    for (const item of updates) {
        const key = item?.key;
        const update = item?.update;
        if (!key?.id) continue;
        count += 1;

        const existing = getCapturedRawMessage(key.remoteJid, key.id);
        if (update?.message) {
            const merged = existing
                ? { ...existing, ...update, key: { ...existing.key, ...key }, message: update.message }
                : { key, message: update.message };
            captureSingleMessage(merged, 'update', 'update');
        } else if (existing && update) {
            Object.assign(existing, update);
        }

        if (update?.status !== undefined) {
            const logItem = CAPTURE_LOG.find((e) => e.id === key.id && (!key.remoteJid || e.chatJid === key.remoteJid));
            if (logItem) {
                logItem.status = update.status;
                logItem.updatedAt = Date.now();
                scheduleSaveLog();
            }
        }
    }
    CAPTURE_META.totalUpdates += count;
    return count;
}

function captureHistorySet(_sock, payload = {}) {
    if (!CAPTURE_META.enabled) return 0;
    const list = Array.isArray(payload?.messages) ? payload.messages : [];
    let count = 0;
    for (const msg of list) {
        if (!msg || !msg.key?.id) continue;
        captureSingleMessage(msg, 'history', payload?.syncType ? String(payload.syncType) : 'history');
        count += 1;
    }
    CAPTURE_META.totalHistory += count;
    return count;
}

function getCapturedRawMessage(jid, id) {
    if (!id) return undefined;
    if (jid) {
        const exact = RAW_BY_COMPOSITE.get(`${jid}:${id}`);
        if (exact) return exact;

        const digits = String(jid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        if (digits) {
            if (global.lidMap?.[digits]) {
                const pnHit = RAW_BY_COMPOSITE.get(`${global.lidMap[digits]}@s.whatsapp.net:${id}`);
                if (pnHit) return pnHit;
            }
            if (global.phoneToLidMap?.[digits]) {
                const lidHit = RAW_BY_COMPOSITE.get(`${global.phoneToLidMap[digits]}@lid:${id}`);
                if (lidHit) return lidHit;
            }
        }
    }
    return RAW_BY_ID.get(id);
}

function getRecentCapturedMessages({ chatJid = '', senderJid = '', type = '', query = '', viewOnceOnly = false, limit = 20 } = {}) {
    loadCaptureLogOnce();
    const q = String(query || '').trim().toLowerCase();
    const t = String(type || '').trim().toLowerCase();
    const max = Math.max(1, Math.min(100, Number(limit) || 20));

    const out = [];
    for (let i = CAPTURE_LOG.length - 1; i >= 0 && out.length < max; i -= 1) {
        const item = CAPTURE_LOG[i];
        if (!item) continue;
        if (chatJid && item.chatJid !== chatJid) continue;
        if (senderJid && item.senderJid !== senderJid) continue;
        if (viewOnceOnly && !item.isViewOnce) continue;
        if (t && !String(item.type || '').toLowerCase().includes(t)) continue;
        if (q) {
            const hay = `${item.id} ${item.chatJid} ${item.senderJid} ${item.pushName} ${item.text}`.toLowerCase();
            if (!hay.includes(q)) continue;
        }
        out.push(item);
    }
    return out;
}

function getCaptureStats() {
    loadCaptureLogOnce();
    return {
        enabled: CAPTURE_META.enabled,
        persist: CAPTURE_META.persist,
        rawCached: RAW_BY_COMPOSITE.size,
        logEntries: CAPTURE_LOG.length,
        totalUpserts: CAPTURE_META.totalUpserts,
        totalUpdates: CAPTURE_META.totalUpdates,
        totalHistory: CAPTURE_META.totalHistory,
        totalViewOnce: CAPTURE_META.totalViewOnce,
        lastCapturedAt: CAPTURE_META.lastCapturedAt
    };
}

function configureCapture(opts = {}) {
    if (typeof opts.enabled === 'boolean') CAPTURE_META.enabled = opts.enabled;
    if (typeof opts.persist === 'boolean') CAPTURE_META.persist = opts.persist;
    return getCaptureStats();
}

function clearCapturedMessages() {
    RAW_BY_COMPOSITE.clear();
    RAW_BY_ID.clear();
    CAPTURE_LOG.length = 0;
    try {
        if (fs.existsSync(CAPTURE_FILE)) fs.unlinkSync(CAPTURE_FILE);
    } catch (_) {}
    return getCaptureStats();
}

export {
    captureSingleMessage,
    captureUpsert,
    captureUpdates,
    captureHistorySet,
    getCapturedRawMessage,
    getRecentCapturedMessages,
    getCaptureStats,
    configureCapture,
    clearCapturedMessages,
    detectMessageSummary
};

export default {
    captureSingleMessage,
    captureUpsert,
    captureUpdates,
    captureHistorySet,
    getCapturedRawMessage,
    getRecentCapturedMessages,
    getCaptureStats,
    configureCapture,
    clearCapturedMessages,
    detectMessageSummary
};
