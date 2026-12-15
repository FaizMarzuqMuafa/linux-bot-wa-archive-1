import chalk from 'chalk';
import { delay, generateMessageID, generateMessageIDV2 } from './baileys.js';
import { incMessagesOut } from './metrics.js';
import { injectInteractiveNodes, sendAlbumMessage, sendCarouselMessage, sendInteractiveMessage } from './baileys-helper.js';

function normalizeMentionList(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const clean = [];
    for (const item of rawList) {
        let s = '';
        if (typeof item === 'string') s = item;
        else if (item && typeof item === 'object') s = item.id || item.jid || item.lid || '';
        s = String(s || '').trim();
        if (!s) continue;
        if (!s.includes('@')) s = `${s.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
        if (s.endsWith('@lid')) {
            const digits = s.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
            if (digits && global.lidMap && global.lidMap[digits]) {
                s = `${global.lidMap[digits]}@s.whatsapp.net`;
            }
        }
        if (s && s !== '@s.whatsapp.net' && !seen.has(s)) {
            seen.add(s);
            clean.push(s);
        }
    }
    return clean;
}

function sanitizeMessagePayload(content) {
    if (!content || typeof content !== 'object') return content;
    const copy = { ...content };
    if (Array.isArray(copy.mentions)) {
        copy.mentions = normalizeMentionList(copy.mentions);
    }
    if (copy.contextInfo && typeof copy.contextInfo === 'object') {
        copy.contextInfo = { ...copy.contextInfo };
        if (Array.isArray(copy.contextInfo.mentionedJid)) {
            copy.contextInfo.mentionedJid = normalizeMentionList(copy.contextInfo.mentionedJid);
        }
    }
    if (copy.quoted && typeof copy.quoted === 'object' && copy.quoted.key) {
        if (!copy.quoted.key.id || typeof copy.quoted.key.id !== 'string') {
            delete copy.quoted;
        }
    }
    for (const key of ['image', 'video', 'audio', 'sticker', 'document']) {
        if (copy[key] !== undefined && copy[key] !== null) {
            if (typeof copy[key] === 'string' && copy[key].trim()) {
                copy[key] = { url: copy[key] };
            }
        }
    }
    return copy;
}

function recordSentBotMessage(msgId, message, sentMessageCache) {
    if (!msgId || !message) return;
    if (sentMessageCache) sentMessageCache.set(msgId, message);
    if (!global._baileysSentCache) global._baileysSentCache = new Map();
    global._baileysSentCache.set(msgId, { msg: message, ts: Date.now() });
    if (global._baileysSentCache.size > 800) {
        const oldestKey = global._baileysSentCache.keys().next().value;
        global._baileysSentCache.delete(oldestKey);
    }
}

function wrapQueuedSendMessage(sock, sentMessageCache) {
    const sendQueues = new Map();
    const lastSendTime = new Map();
    const originalSendMessage = sock.sendMessage.bind(sock);
    const SEND_TIMEOUT_MS = 45000;
    const withSendTimeout = (promise) => {
        let timer = null;
        return Promise.race([
            promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('sendMessage timed out after 45s')), SEND_TIMEOUT_MS);
                if (typeof timer.unref === 'function') timer.unref();
            })
        ]).finally(() => {
            if (timer) clearTimeout(timer);
        });
    };

    if (typeof sock.relayMessage === 'function') {
        const originalRelayMessage = sock.relayMessage.bind(sock);
        sock.relayMessage = async (jid, message, opts = {}) => {
            let targetJid = jid;
            if (!opts?.participant && typeof targetJid === 'string' && targetJid.endsWith('@lid')) {
                const lidDigits = targetJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                if (lidDigits && global.lidMap && global.lidMap[lidDigits]) {
                    targetJid = `${global.lidMap[lidDigits]}@s.whatsapp.net`;
                }
            }
            const userJid = sock.authState?.creds?.me?.id || sock.user?.id;
            const msgId = opts?.messageId || (typeof generateMessageIDV2 === 'function' ? generateMessageIDV2(userJid) : undefined) || (typeof generateMessageID === 'function' ? generateMessageID() : undefined);
            recordSentBotMessage(msgId, message, sentMessageCache);
            const additionalNodes = injectInteractiveNodes(targetJid, message, opts?.additionalNodes);
            const relayOpts = {
                ...opts,
                ...(msgId ? { messageId: msgId } : {}),
                ...(additionalNodes.length ? { additionalNodes } : {})
            };
            delete relayOpts.AI;
            return originalRelayMessage(targetJid, message, relayOpts);
        };
    }

    sock.sendMessage = async (jid, content, options) => {
        let targetJid = jid;
        if (typeof targetJid === 'string' && targetJid.endsWith('@lid')) {
            const lidDigits = targetJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
            if (lidDigits && global.lidMap && global.lidMap[lidDigits]) {
                targetJid = `${global.lidMap[lidDigits]}@s.whatsapp.net`;
            }
        }
        const safeContent = sanitizeMessagePayload(content);

        if (safeContent && typeof safeContent === 'object' && (safeContent.carousel || Array.isArray(safeContent.cards))) {
            const carouselPayload = safeContent.carousel && typeof safeContent.carousel === 'object' ? safeContent.carousel : safeContent;
            return withSendTimeout(sendCarouselMessage(sock, targetJid, carouselPayload, options || {}));
        }

        if (safeContent && typeof safeContent === 'object' && Array.isArray(safeContent.albumMessage)) {
            return withSendTimeout(sendAlbumMessage(sock, targetJid, safeContent.albumMessage, options || {}));
        }

        if (safeContent && typeof safeContent === 'object' && (Array.isArray(safeContent.interactiveButtons) || Array.isArray(safeContent.nativeFlow)) && !safeContent.interactiveMessage) {
            return withSendTimeout(sendInteractiveMessage(sock, targetJid, safeContent, options || {}));
        }

        if (safeContent && typeof safeContent === 'object' && safeContent.react && Object.keys(safeContent).length === 1) {
            try {
                const sentReact = await originalSendMessage(targetJid, safeContent, options);
                if (sentReact && sentReact.key && sentReact.key.id) {
                    recordSentBotMessage(sentReact.key.id, sentReact.message, sentMessageCache);
                }
                return sentReact;
            } catch (_) {
                return null;
            }
        }

        const now = Date.now();
        const prev = lastSendTime.get(targetJid) || 0;
        if (now - prev < 15) {
            await delay(15 - (now - prev));
        }
        const prevQueue = sendQueues.get(targetJid) || Promise.resolve();
        const nextQueue = prevQueue.then(async () => {
            try {
                let sent = null;
                const trySendWithTransientRetry = async (opts) => {
                    try {
                        return await withSendTimeout(originalSendMessage(targetJid, safeContent, opts));
                    } catch (e) {
                        const msgStr = String(e?.message || e || '');
                        if (/rate-overlimit|429/i.test(msgStr)) {
                            await delay(1500);
                            return await withSendTimeout(originalSendMessage(targetJid, safeContent, opts));
                        }
                        throw e;
                    }
                };
                try {
                    sent = await trySendWithTransientRetry(options);
                } catch (firstErr) {
                    const firstMsg = String(firstErr?.message || firstErr || '');
                    if (options && options.quoted && !/timed out|timeout/i.test(firstMsg)) {
                        const { quoted, ...restOpts } = options;
                        sent = await trySendWithTransientRetry(restOpts);
                    } else {
                        throw firstErr;
                    }
                }
                if (sent && sent.key && sent.key.id) {
                    incMessagesOut();
                    recordSentBotMessage(sent.key.id, sent.message, sentMessageCache);
                }
                if (lastSendTime.size > 1000) lastSendTime.clear();
                lastSendTime.set(targetJid, Date.now());
                return sent;
            } catch (err) {
                console.error(chalk.red('[Send Error]'), err?.message || err);
                if (options?.throwOnError) throw err;
                return null;
            }
        }).finally(() => {
            if (sendQueues.get(targetJid) === nextQueue) {
                sendQueues.delete(targetJid);
            }
        });
        sendQueues.set(targetJid, nextQueue);
        return nextQueue;
    };
}

export {
    normalizeMentionList,
    sanitizeMessagePayload,
    recordSentBotMessage,
    wrapQueuedSendMessage
};

export default {
    normalizeMentionList,
    sanitizeMessagePayload,
    recordSentBotMessage,
    wrapQueuedSendMessage
};
