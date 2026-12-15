import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import axios from 'axios';

const CACHE_DIR = path.resolve(process.cwd(), 'tmp', 'maker-cache');

function extractRawArgs(ctx) {
    const body = typeof ctx?.body === 'string' ? ctx.body : '';
    const cmd = String(ctx?.command || '').trim();
    const pfx = String(ctx?.usedPrefix || '');
    if (body) {
        let rest = body.trimStart();
        if (pfx && rest.startsWith(pfx)) {
            rest = rest.slice(pfx.length).trimStart();
        } else if (/^[./!#$]/.test(rest)) {
            rest = rest.slice(1).trimStart();
        }
        const m = rest.match(/^([^\s]+)(?:[ \t]+|\r?\n)?([\s\S]*)$/);
        if (m) {
            const afterCmd = m[2] || '';
            if (afterCmd.trim().length > 0) return afterCmd.trim();
        }
    }
    const fallback = String(ctx?.text || ctx?.m?.quoted?.text || ctx?.m?.quoted?.caption || '').trim();
    return fallback;
}

async function getInputImageBuffer(ctx) {
    const { sock, m, quoted, qmsg, mime } = ctx || {};
    const isImg = /image/i.test(mime || '') || m?.quoted?.type === 'imageMessage' || m?.type === 'imageMessage';
    if (!isImg) return null;
    if (typeof qmsg?.download === 'function') {
        const buf = await qmsg.download().catch(() => null);
        if (buf && buf.length) return buf;
    }
    if (typeof quoted?.download === 'function') {
        const buf = await quoted.download().catch(() => null);
        if (buf && buf.length) return buf;
    }
    if (typeof sock?.downloadMediaMessage === 'function') {
        return sock.downloadMediaMessage(quoted || m).catch(() => null);
    }
    return null;
}

async function getAvatarBuffer(sock, jid) {
    try {
        const url = await sock.profilePictureUrl(jid, 'image');
        if (url) {
            const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 10000 });
            const buf = Buffer.from(res.data);
            if (buf.length > 100) return buf;
        }
    } catch (_) {}
    try {
        const fallbackRes = await axios.get('https://files.catbox.moe/nwvkbt.png', { responseType: 'arraybuffer', timeout: 10000 });
        return Buffer.from(fallbackRes.data);
    } catch (_) {
        return null;
    }
}

function canvasRoundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
}

function canvasDrawAvatar(ctx, img, x, y, size) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    const minSide = Math.min(img.width, img.height);
    const sx = (img.width - minSide) / 2;
    const sy = (img.height - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, x, y, size, size);
    ctx.restore();
}

async function ensureCachedFile(url, relPath) {
    const target = path.join(CACHE_DIR, relPath);
    if (fs.existsSync(target)) {
        const st = await fsp.stat(target).catch(() => null);
        if (st && st.size > 0) return target;
    }
    await fsp.mkdir(path.dirname(target), { recursive: true });
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 20000,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    const buf = Buffer.from(res.data);
    await fsp.writeFile(target, buf);
    return target;
}

function isImageMagicBytes(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
    const hex = buf.subarray(0, 12).toString('hex').toLowerCase();
    if (hex.startsWith('89504e47')) return true; // PNG
    if (hex.startsWith('ffd8ff')) return true;   // JPEG
    if (hex.startsWith('47494638')) return true; // GIF
    if (hex.startsWith('52494646') && buf.subarray(8, 12).toString('ascii') === 'WEBP') return true; // WEBP
    return false;
}

function assertImageBuffer(buf, contentType = '') {
    const buffer = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || '');
    if (isImageMagicBytes(buffer)) return buffer;

    const preview = buffer.toString('utf8', 0, Math.min(buffer.length, 1024)).trim();
    let parsedErr = null;
    if (preview.startsWith('{') || preview.startsWith('[')) {
        try {
            const json = JSON.parse(preview);
            parsedErr = json?.error || json?.message || json?.msg || json?.detail || null;
        } catch (_) {}
    }
    if (parsedErr) {
        throw new Error(String(parsedErr));
    }
    if (contentType && /json|text\/html|text\/plain/i.test(contentType)) {
        throw new Error(`Server mengembalikan respons non-gambar (${contentType}).`);
    }
    throw new Error('Server mengembalikan gambar tidak valid.');
}

async function uploadTempImage(buffer, filename = 'image.jpg', mime = 'image/jpeg', uploadUniversalTourl = null) {
    if (typeof uploadUniversalTourl === 'function') {
        try {
            const res = await uploadUniversalTourl(buffer, mime, filename);
            const url = typeof res === 'string' ? res : res?.url;
            if (url && /^https?:\/\//i.test(url)) return url;
        } catch (_) {}
    }
    try {
        const fd = new FormData();
        fd.append('file', new Blob([buffer], { type: mime }), filename);
        const r = await fetch('https://cdn.zass.in/upload', { method: 'POST', body: fd });
        const j = await r.json().catch(() => null);
        if (j?.url) return j.url;
    } catch (_) {}
    try {
        const fd = new FormData();
        fd.append('reqtype', 'fileupload');
        fd.append('fileToUpload', new Blob([buffer], { type: mime }), filename);
        const r = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: fd });
        const t = (await r.text()).trim();
        if (/^https?:\/\//i.test(t)) return t;
    } catch (_) {}
    throw new Error('Gagal mengunggah media ke server sementara.');
}


let _canvasLibCache = null;
async function loadCanvasLib() {
    if (_canvasLibCache) return _canvasLibCache;
    try {
        _canvasLibCache = await import('@napi-rs/canvas');
        return _canvasLibCache;
    } catch {
        try {
            const c = await import('canvas');
            _canvasLibCache = c.default || c;
            return _canvasLibCache;
        } catch {
            throw new Error('Modul @napi-rs/canvas atau canvas belum terpasang.');
        }
    }
}

export {
    CACHE_DIR,
    extractRawArgs,
    getInputImageBuffer,
    getAvatarBuffer,
    canvasRoundedRectPath,
    canvasDrawAvatar,
    ensureCachedFile,
    isImageMagicBytes,
    assertImageBuffer,
    uploadTempImage,
    loadCanvasLib
};
