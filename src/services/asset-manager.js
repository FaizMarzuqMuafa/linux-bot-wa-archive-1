import fs from 'node:fs';
import path from 'node:path';
import { BoundedTTLCache } from '../core/cache.js';

const ROOT_DIR = process.cwd();
const ASSETS_DIR = path.join(ROOT_DIR, 'assets');
const MEDIA_DIR = path.join(ASSETS_DIR, 'media');
const TMP_DIR = path.join(ROOT_DIR, 'tmp');

const assetBufferCache = new BoundedTTLCache({
    maxSize: 64,
    ttlMs: 15 * 60 * 1000
});

const MAX_CACHED_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per asset in RAM cache

function resolveSafePath(baseDir, relOrName) {
    const clean = String(relOrName || '').trim();
    if (!clean) return '';
    const candidate = path.resolve(baseDir, clean);
    const baseResolved = path.resolve(baseDir);
    if (!candidate.startsWith(baseResolved + path.sep) && candidate !== baseResolved) {
        return '';
    }
    return candidate;
}

function getAssetPath(key = 'menu.jpg', baseDir = MEDIA_DIR) {
    const direct = resolveSafePath(baseDir, key);
    if (direct && fs.existsSync(direct)) return direct;
    const inAssets = resolveSafePath(ASSETS_DIR, key);
    if (inAssets && fs.existsSync(inAssets)) return inAssets;
    return '';
}

function hasAsset(key = 'menu.jpg', baseDir = MEDIA_DIR) {
    const filePath = getAssetPath(key, baseDir);
    return Boolean(filePath && fs.existsSync(filePath));
}

function getAssetBuffer(key = 'menu.jpg', baseDir = MEDIA_DIR) {
    const filePath = getAssetPath(key, baseDir);
    if (!filePath || !fs.existsSync(filePath)) return null;

    try {
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) return null;
        const cached = assetBufferCache.get(filePath);
        if (cached && cached.mtimeMs === stat.mtimeMs && Buffer.isBuffer(cached.buffer)) {
            return cached.buffer;
        }
        const buf = fs.readFileSync(filePath);
        if (stat.size <= MAX_CACHED_FILE_BYTES) {
            assetBufferCache.set(filePath, { mtimeMs: stat.mtimeMs, buffer: buf });
        }
        return buf;
    } catch (_) {
        return null;
    }
}

function cleanupTmpDir({ dir = TMP_DIR, maxAgeMs = 60 * 60 * 1000 } = {}) {
    let removed = 0;
    let freedBytes = 0;
    try {
        if (!fs.existsSync(dir)) return { removed, freedBytes };
        const now = Date.now();
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!entry.isFile()) continue;
            const fullPath = path.join(dir, entry.name);
            try {
                const stat = fs.statSync(fullPath);
                if (now - stat.mtimeMs >= maxAgeMs) {
                    fs.unlinkSync(fullPath);
                    removed++;
                    freedBytes += stat.size;
                }
            } catch (_) {}
        }
    } catch (_) {}
    return { removed, freedBytes };
}

export {
    ROOT_DIR,
    ASSETS_DIR,
    MEDIA_DIR,
    TMP_DIR,
    getAssetPath,
    hasAsset,
    getAssetBuffer,
    cleanupTmpDir
};

export default {
    ROOT_DIR,
    ASSETS_DIR,
    MEDIA_DIR,
    TMP_DIR,
    getAssetPath,
    hasAsset,
    getAssetBuffer,
    cleanupTmpDir
};
