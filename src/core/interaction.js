import { BoundedTTLCache } from './cache.js';

const sessions = new BoundedTTLCache({ maxSize: 1500, ttlMs: 180_000 });

function buildSessionKey(_sock, chatId, senderId) {
    return `main:${String(chatId || '')}:${String(senderId || '')}`;
}

function registerSession(sock, chatId, senderId, { handler, ttlMs = 180_000, data = {} } = {}) {
    if (typeof handler !== 'function') {
        throw new TypeError('Interactive session handler must be a function.');
    }
    const key = buildSessionKey(sock, chatId, senderId);
    const entry = {
        handler,
        data: { ...data },
        createdAt: Date.now()
    };
    sessions.set(key, entry, ttlMs);
    return key;
}

function getSession(sock, chatId, senderId) {
    return sessions.get(buildSessionKey(sock, chatId, senderId));
}

function clearSession(sock, chatId, senderId) {
    return sessions.delete(buildSessionKey(sock, chatId, senderId));
}

async function tryHandleReply(sock, m, extra = {}) {
    const key = buildSessionKey(sock, m?.chat, m?.sender);
    const entry = sessions.get(key);
    if (!entry || typeof entry.handler !== 'function') return false;

    const body = String(m?.body || '').trim();
    if (/^(?:batal|cancel|keluar|exit)$/i.test(body)) {
        sessions.delete(key);
        if (typeof extra.Reply === 'function') {
            await extra.Reply('❌ Sesi interaktif dibatalkan.').catch(() => {});
        }
        return true;
    }

    const result = await entry.handler({
        sock,
        m,
        body,
        data: entry.data,
        Reply: extra.Reply,
        done: () => sessions.delete(key),
        next: (nextData = {}, nextTtlMs = 180_000) => {
            sessions.set(key, {
                ...entry,
                data: { ...entry.data, ...nextData }
            }, nextTtlMs);
        }
    });
    return result !== false;
}

export {
    registerSession,
    getSession,
    clearSession,
    tryHandleReply
};

export default {
    registerSession,
    getSession,
    clearSession,
    tryHandleReply
};
