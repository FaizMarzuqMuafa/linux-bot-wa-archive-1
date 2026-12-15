let chalk = null;
try { const m = await import('chalk'); chalk = m.default ?? m; } catch (_) {}
const colorize = (fnName, s) => (chalk && typeof chalk[fnName] === 'function' ? chalk[fnName](s) : s);

const MAX_ERROR_RING = 200;
const errorRingBuffer = [];

const LEVELS = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40
};

function getCurrentLevel() {
    const envLevel = String(process.env.LOG_LEVEL || 'info').toLowerCase();
    return LEVELS[envLevel] ?? LEVELS.info;
}

function pushErrorRing(tag, message, detail = '') {
    errorRingBuffer.push({
        ts: Date.now(),
        tag: String(tag || 'SYSTEM'),
        message: String(message || 'Unknown error').slice(0, 400),
        detail: String(detail || '').slice(0, 400)
    });
    if (errorRingBuffer.length > MAX_ERROR_RING) {
        errorRingBuffer.shift();
    }
}

function logDebug(tag, msg) {
    if (getCurrentLevel() > LEVELS.debug) return;
    console.log(colorize('blueBright', `[${tag}] ${msg}`));
}

function logInfo(tag, msg) {
    if (getCurrentLevel() > LEVELS.info) return;
    console.log(colorize('cyan', `[${tag}] ${msg}`));
}

function logWarn(tag, msg) {
    if (getCurrentLevel() > LEVELS.warn) return;
    console.warn(colorize('yellow', `[${tag}] ${msg}`));
}

function logError(tag, errOrMsg, detail = '') {
    const message = errOrMsg instanceof Error ? errOrMsg.message : String(errOrMsg || 'Unknown error');
    const stack = errOrMsg instanceof Error ? String(errOrMsg.stack || '').split('\n').slice(0, 3).join(' | ') : String(detail || '');
    pushErrorRing(tag, message, stack);
    console.error(colorize('red', `[${tag}] ${message}`));
}

function getRecentErrors(limit = 20) {
    const n = Math.max(1, Math.min(MAX_ERROR_RING, Number(limit) || 20));
    return errorRingBuffer.slice(-n).reverse();
}

function clearRecentErrors() {
    errorRingBuffer.length = 0;
}

export {
    logDebug,
    logInfo,
    logWarn,
    logError,
    getRecentErrors,
    clearRecentErrors
};

export default {
    logDebug,
    logInfo,
    logWarn,
    logError,
    getRecentErrors,
    clearRecentErrors
};
