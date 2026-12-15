import { createMessageDeduper } from './native-bridge.js';

const processedMsgIds = new Set();
const messageDeduper = createMessageDeduper(2000, 300_000);
let activeSocket = null;

function getActiveSocket() {
    return activeSocket || global.socket || null;
}

function setActiveSocket(sock) {
    activeSocket = sock || null;
    global.socket = activeSocket;
    return activeSocket;
}

function markMessageProcessed(dedupKey, maxSize = 2000) {
    if (!dedupKey) return false;
    const isDup = messageDeduper.checkAndMark(String(dedupKey), Date.now());
    if (!isDup) {
        processedMsgIds.add(dedupKey);
        if (processedMsgIds.size > maxSize) {
            const oldest = processedMsgIds.values().next().value;
            if (oldest !== undefined) processedMsgIds.delete(oldest);
        }
    }
    return isDup;
}

function getRuntimeConfig() {
    return {
        botName: global.botname || 'ASTA',
        owner: global.owner || '',
        ownerName: global.namaOwner || 'Alfredo Philia',
        timezone: global.timezone || 'Asia/Jakarta',
        apiBaseUrl: global.apiBaseUrl || '',
        apiKey: global.apiKey || ''
    };
}

export {
    processedMsgIds,
    messageDeduper,
    getActiveSocket,
    setActiveSocket,
    markMessageProcessed,
    getRuntimeConfig
};

export default {
    processedMsgIds,
    messageDeduper,
    getActiveSocket,
    setActiveSocket,
    markMessageProcessed,
    getRuntimeConfig
};
