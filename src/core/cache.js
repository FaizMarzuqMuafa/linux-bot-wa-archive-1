import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

class BoundedTTLCache {
    constructor({ maxSize = 1000, ttlMs = 0 } = {}) {
        this.maxSize = Math.max(10, Number(maxSize) || 1000);
        this.ttlMs = Math.max(0, Number(ttlMs) || 0);
        this.store = new Map();
    }

    get(key) {
        const entry = this.store.get(key);
        if (!entry) return undefined;
        if (entry.expiresAt > 0 && Date.now() > entry.expiresAt) {
            this.store.delete(key);
            return undefined;
        }
        // Refresh insertion order (LRU)
        this.store.delete(key);
        this.store.set(key, entry);
        return entry.value;
    }

    set(key, value, customTtlMs = null) {
        const ttl = customTtlMs !== null ? Math.max(0, Number(customTtlMs) || 0) : this.ttlMs;
        const expiresAt = ttl > 0 ? Date.now() + ttl : 0;
        if (this.store.has(key)) {
            this.store.delete(key);
        } else if (this.store.size >= this.maxSize) {
            this.pruneExpired();
            if (this.store.size >= this.maxSize) {
                const oldestKey = this.store.keys().next().value;
                if (oldestKey !== undefined) this.store.delete(oldestKey);
            }
        }
        this.store.set(key, { value, expiresAt });
        return value;
    }

    has(key) {
        return this.get(key) !== undefined;
    }

    delete(key) {
        return this.store.delete(key);
    }

    clear() {
        this.store.clear();
    }

    pruneExpired() {
        const now = Date.now();
        let removed = 0;
        for (const [k, entry] of this.store.entries()) {
            if (entry.expiresAt > 0 && now > entry.expiresAt) {
                this.store.delete(k);
                removed++;
            }
        }
        return removed;
    }

    get size() {
        return this.store.size;
    }
}

const totalRamGb = os.totalmem() / (1024 * 1024 * 1024);
const envScale = Number(process.env.CACHE_SCALE || 0);
const CACHE_SCALE = envScale > 0 ? Math.min(8, Math.max(1, envScale)) : (totalRamGb >= 6 ? 3 : totalRamGb >= 3.5 ? 2 : 1);

const cooldownCache = new BoundedTTLCache({ maxSize: 3000 * CACHE_SCALE, ttlMs: 120_000 });
const rateLimitCache = new BoundedTTLCache({ maxSize: 3000 * CACHE_SCALE, ttlMs: 60_000 });
const groupMetaCache = new BoundedTTLCache({ maxSize: 600 * CACHE_SCALE, ttlMs: 300_000 });

const LID_STORE_PATH = path.join(process.cwd(), 'data', 'lid-cache.json');
let lidFlushTimer = null;

function hydrateLidCache() {
    global.lidMap = global.lidMap || {};
    global.phoneToLidMap = global.phoneToLidMap || {};
    global.lidNames = global.lidNames || {};
    try {
        if (!fs.existsSync(LID_STORE_PATH)) return 0;
        const parsed = JSON.parse(fs.readFileSync(LID_STORE_PATH, 'utf8'));
        if (parsed && typeof parsed === 'object') {
            if (parsed.lidMap && typeof parsed.lidMap === 'object') {
                Object.assign(global.lidMap, parsed.lidMap);
            }
            if (parsed.phoneToLidMap && typeof parsed.phoneToLidMap === 'object') {
                Object.assign(global.phoneToLidMap, parsed.phoneToLidMap);
            }
            if (parsed.lidNames && typeof parsed.lidNames === 'object') {
                Object.assign(global.lidNames, parsed.lidNames);
            }
        }
        return Object.keys(global.lidMap).length;
    } catch (_) {
        return 0;
    }
}

function flushLidCacheSync() {
    try {
        const dir = path.dirname(LID_STORE_PATH);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const lidEntries = Object.entries(global.lidMap || {}).slice(-3000);
        const pnEntries = Object.entries(global.phoneToLidMap || {}).slice(-3000);
        const nameEntries = Object.entries(global.lidNames || {}).slice(-3000);
        const payload = JSON.stringify({
            lidMap: Object.fromEntries(lidEntries),
            phoneToLidMap: Object.fromEntries(pnEntries),
            lidNames: Object.fromEntries(nameEntries)
        });
        const tmp = `${LID_STORE_PATH}.tmp`;
        fs.writeFileSync(tmp, payload, 'utf8');
        fs.renameSync(tmp, LID_STORE_PATH);
    } catch (_) {}
}

function scheduleLidCacheFlush() {
    if (lidFlushTimer) return;
    lidFlushTimer = setTimeout(() => {
        lidFlushTimer = null;
        flushLidCacheSync();
    }, 5000);
    if (typeof lidFlushTimer.unref === 'function') lidFlushTimer.unref();
}

function checkRateLimit(key, { maxHits = 6, windowMs = 10_000 } = {}) {
    const now = Date.now();
    const existing = rateLimitCache.get(key);
    if (!existing || now - existing.windowStart >= windowMs) {
        rateLimitCache.set(key, { count: 1, windowStart: now }, windowMs);
        return { limited: false, count: 1, retryAfterMs: 0 };
    }
    existing.count += 1;
    if (existing.count > maxHits) {
        return {
            limited: true,
            count: existing.count,
            retryAfterMs: Math.max(0, windowMs - (now - existing.windowStart))
        };
    }
    return { limited: false, count: existing.count, retryAfterMs: 0 };
}

function checkCooldown(key, cooldownMs = 0) {
    if (!cooldownMs || cooldownMs <= 0) return { active: false, remainingMs: 0 };
    const until = cooldownCache.get(key);
    const now = Date.now();
    if (until && until > now) {
        return { active: true, remainingMs: until - now };
    }
    cooldownCache.set(key, now + cooldownMs, cooldownMs);
    return { active: false, remainingMs: 0 };
}

function getCacheStats() {
    return {
        cooldowns: cooldownCache.size,
        rateLimits: rateLimitCache.size,
        groupMeta: groupMetaCache.size,
        lidMappings: Object.keys(global.lidMap || {}).length
    };
}

export {
    BoundedTTLCache,
    cooldownCache,
    rateLimitCache,
    groupMetaCache,
    hydrateLidCache,
    flushLidCacheSync,
    scheduleLidCacheFlush,
    checkRateLimit,
    checkCooldown,
    getCacheStats
};

export default {
    BoundedTTLCache,
    cooldownCache,
    rateLimitCache,
    groupMetaCache,
    hydrateLidCache,
    flushLidCacheSync,
    scheduleLidCacheFlush,
    checkRateLimit,
    checkCooldown,
    getCacheStats
};
