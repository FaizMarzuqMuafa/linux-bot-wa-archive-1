import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const require = createRequire(import.meta.url);

let _nativeAddon = null;
let _nativeSource = 'js-fallback';

function tryLoadNativeAddon() {
    if (_nativeAddon !== null) return _nativeAddon;
    const archKey = `${process.platform}-${process.arch}`;
    const prebuiltDir = path.join(rootDir, 'engines/rust-core/prebuilt');
    const prebuiltNodes = fs.existsSync(prebuiltDir)
        ? fs.readdirSync(prebuiltDir)
            .filter((f) => f.endsWith('.node'))
            .map((f) => path.join(prebuiltDir, f))
        : [];
    const candidates = [
        path.join(prebuiltDir, `asta_native.${archKey}.node`),
        ...prebuiltNodes,
        path.join(rootDir, 'engines/rust-core/index.node'),
        path.join(rootDir, 'engines/rust-core/target/release/asta_native.node')
    ];

    for (const candidate of candidates) {
        if (!fs.existsSync(candidate)) continue;
        try {
            const loaded = require(candidate);
            if (loaded && typeof loaded.sha256Hex === 'function') {
                _nativeAddon = loaded;
                _nativeSource = `rust-napi:${path.basename(candidate)}`;
                return _nativeAddon;
            }
        } catch (_) {}
    }
    _nativeAddon = false;
    _nativeSource = 'js-fallback';
    return false;
}

class JsMessageDeduper {
    constructor(maxSize = 5000, ttlMs = 300000) {
        this.maxSize = Math.max(100, Number(maxSize) || 5000);
        this.ttlMs = Math.max(1000, Number(ttlMs) || 300000);
        this.map = new Map();
    }

    checkAndMark(id, nowMs = Date.now()) {
        if (!id) return false;
        const key = String(id);
        const existing = this.map.get(key);
        if (existing !== undefined && nowMs - existing < this.ttlMs) {
            return true;
        }
        this.map.set(key, nowMs);
        if (this.map.size > this.maxSize) {
            const cutoff = nowMs - this.ttlMs;
            for (const [k, ts] of this.map) {
                if (ts <= cutoff || this.map.size > this.maxSize) {
                    this.map.delete(k);
                }
                if (this.map.size <= this.maxSize) break;
            }
        }
        return false;
    }

    size() {
        return this.map.size;
    }
}

function jsScoreSpamSignal(text = '', recentCount = 0) {
    const clean = String(text || '').trim();
    if (!clean) return 0;
    let score = 0;
    if (recentCount >= 5) score += 40;
    else if (recentCount >= 3) score += 20;

    if (clean.length > 800) score += 20;
    const uniqueChars = new Set(clean.toLowerCase()).size;
    if (clean.length >= 25 && uniqueChars <= 4) score += 35;

    const urlMatches = clean.match(/https?:\/\/\S+/gi) || [];
    if (urlMatches.length >= 3) score += 25;

    return Math.min(100, score);
}

function sha256Hex(input) {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input || ''), 'utf8');
    const addon = tryLoadNativeAddon();
    if (addon && typeof addon.sha256Hex === 'function') {
        try {
            return addon.sha256Hex(buf);
        } catch (_) {}
    }
    return createHash('sha256').update(buf).digest('hex');
}

function scoreSpamSignal(text = '', recentCount = 0) {
    const addon = tryLoadNativeAddon();
    if (addon && typeof addon.scoreSpamSignal === 'function') {
        try {
            return addon.scoreSpamSignal(String(text || ''), Number(recentCount) || 0);
        } catch (_) {}
    }
    return jsScoreSpamSignal(text, recentCount);
}

function createMessageDeduper(maxSize = 5000, ttlMs = 300000) {
    const addon = tryLoadNativeAddon();
    if (addon && typeof addon.MessageDeduper === 'function') {
        try {
            return new addon.MessageDeduper(maxSize, ttlMs);
        } catch (_) {}
    }
    return new JsMessageDeduper(maxSize, ttlMs);
}

class JsSpamGuard {
    constructor(maxHits = 8, windowMs = 10_000, blockScore = 70) {
        Object.assign(this, { maxHits, windowMs, blockScore, senders: new Map() });
    }

    check(sender, text, nowMs = Date.now()) {
        let e = this.senders.get(sender);
        if (!e || nowMs - e.start >= this.windowMs) {
            if (this.senders.size >= 5000) {
                for (const [k, v] of this.senders) if (nowMs - v.start >= this.windowMs) this.senders.delete(k);
                if (this.senders.size >= 5000) this.senders.delete(this.senders.keys().next().value);
            }
            e = { start: nowMs, count: 0 };
            this.senders.set(sender, e);
        }
        e.count += 1;
        const spamScore = jsScoreSpamSignal(text, e.count);
        const limited = e.count > this.maxHits;
        return {
            action: limited ? 'rate-limit' : spamScore >= this.blockScore ? 'spam' : 'allow',
            spamScore,
            retryAfterMs: limited ? Math.max(0, this.windowMs - (nowMs - e.start)) : 0
        };
    }
}

function createSpamGuard(maxHits, windowMs, blockScore) {
    const addon = tryLoadNativeAddon();
    if (addon && typeof addon.SpamGuard === 'function') {
        try {
            return new addon.SpamGuard(maxHits, windowMs, blockScore);
        } catch (_) {}
    }
    return new JsSpamGuard(maxHits, windowMs, blockScore);
}

function getNativeBridgeInfo() {
    tryLoadNativeAddon();
    return {
        active: Boolean(_nativeAddon),
        source: _nativeSource
    };
}

export {
    sha256Hex,
    scoreSpamSignal,
    createMessageDeduper,
    getNativeBridgeInfo,
    JsMessageDeduper,
    JsSpamGuard,
    createSpamGuard,
    jsScoreSpamSignal
};

export default {
    sha256Hex,
    scoreSpamSignal,
    createMessageDeduper,
    getNativeBridgeInfo
};
