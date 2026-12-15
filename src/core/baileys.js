import './crypto-polyfill.js';
import * as rawBaileys from 'baileys';

const makeWASocket = typeof rawBaileys === 'function'
    ? rawBaileys
    : (rawBaileys?.makeWASocket
        || rawBaileys?.default?.makeWASocket
        || rawBaileys?.default?.default
        || rawBaileys?.default);

if (typeof makeWASocket !== 'function') {
    throw new TypeError('The installed baileys package does not expose makeWASocket.');
}

const baileys = {
    ...(typeof rawBaileys === 'object' && rawBaileys ? rawBaileys : {}),
    default: makeWASocket,
    makeWASocket,
    __isCustomBaileysFork: false,
    __baileysSource: 'WhiskeySockets/Baileys'
};

globalThis.__ASTA_BAILEYS__ = baileys;

const {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    generateMessageID,
    delay,
    Browsers,
    jidNormalizedUser,
    proto,
    getBinaryNodeChildren,
    getBinaryNodeChild,
    generateWAMessageContent,
    generateForwardMessageContent,
    prepareWAMessageMedia,
    areJidsSameUser,
    extractMessageContent,
    downloadContentFromMessage,
    generateWAMessageFromContent,
    encodeNewsletterMessage,
    jidDecode,
    generateWAMessage,
    toBuffer,
    getContentType,
    getDevice,
    makeCacheableSignalKeyStore,
    makeInMemoryStore,
    normalizeMessageContent,
    isJidGroup,
    isJidNewsletter,
    isJidStatusBroadcast,
    useSqliteAuthState
} = baileys;

const generateMessageIDV2 = baileys.generateMessageIDV2 || generateMessageID;

export {
    makeWASocket,
    baileys,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    generateMessageID,
    generateMessageIDV2,
    delay,
    Browsers,
    jidNormalizedUser,
    proto,
    getBinaryNodeChildren,
    getBinaryNodeChild,
    generateWAMessageContent,
    generateForwardMessageContent,
    prepareWAMessageMedia,
    areJidsSameUser,
    extractMessageContent,
    downloadContentFromMessage,
    generateWAMessageFromContent,
    encodeNewsletterMessage,
    jidDecode,
    generateWAMessage,
    toBuffer,
    getContentType,
    getDevice,
    makeCacheableSignalKeyStore,
    makeInMemoryStore,
    normalizeMessageContent,
    isJidGroup,
    isJidNewsletter,
    isJidStatusBroadcast,
    useSqliteAuthState
};

export default makeWASocket;
