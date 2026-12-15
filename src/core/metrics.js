const state = {
    startedAt: Date.now(),
    messagesIn: 0,
    messagesOut: 0,
    commandsExecuted: 0,
    commandErrors: 0,
    reconnectCount: 0,
    lastDisconnectReason: '',
    authMode: 'multi-file',
    storageMode: 'json'
};

function incMessagesIn() { state.messagesIn += 1; }
function incMessagesOut() { state.messagesOut += 1; }
function incCommandsExecuted() { state.commandsExecuted += 1; }
function incCommandErrors() { state.commandErrors += 1; }
function incReconnect(reason = '') {
    state.reconnectCount += 1;
    if (reason) state.lastDisconnectReason = String(reason);
}
function setAuthMode(mode) { if (mode) state.authMode = String(mode); }
function setStorageMode(mode) { if (mode) state.storageMode = String(mode); }

function getMetricsSnapshot() {
    const mem = process.memoryUsage();
    return {
        ...state,
        uptimeSec: Math.floor(process.uptime()),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        nodeVersion: process.version
    };
}

export {
    incMessagesIn,
    incMessagesOut,
    incCommandsExecuted,
    incCommandErrors,
    incReconnect,
    setAuthMode,
    setStorageMode,
    getMetricsSnapshot
};

export default {
    incMessagesIn,
    incMessagesOut,
    incCommandsExecuted,
    incCommandErrors,
    incReconnect,
    setAuthMode,
    setStorageMode,
    getMetricsSnapshot
};
