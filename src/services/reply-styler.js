import fs from 'node:fs';
import path from 'node:path';
import { buildVerifiedQuoted } from '../core/baileys-helper.js';
import * as botCtx from '../core/context.js';

const REPLY_STYLES = [
    {
        id: 1,
        key: 'meta',
        name: 'Meta AI Verified',
        desc: 'Fake quoted kontak Meta AI + centang biru (default)'
    },
    {
        id: 2,
        key: 'doc',
        name: 'Document Greeting',
        desc: 'Dokumen PNG + thumbnail menu, ucapan waktu, & badge verified'
    }
];

const TINY_PNG_BUFFER = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
);

let _sharp = null;
let _sharpChecked = false;
async function getSharp() {
    if (_sharpChecked) return _sharp;
    _sharpChecked = true;
    try {
        const mod = await import('sharp');
        _sharp = mod.default || mod;
    } catch (_) {
        _sharp = null;
    }
    return _sharp;
}

let _canvasMod = null;
let _canvasChecked = false;
async function getCanvas() {
    if (_canvasChecked) return _canvasMod;
    _canvasChecked = true;
    try {
        const mod = await import('@napi-rs/canvas');
        if (typeof mod?.createCanvas === 'function' && typeof mod?.loadImage === 'function') {
            _canvasMod = mod;
        }
    } catch (_) {
        _canvasMod = null;
    }
    return _canvasMod;
}

function getReplyStyle(settings) {
    const raw = parseInt(settings?.replyStyle, 10);
    if (Number.isInteger(raw) && raw >= 1 && raw <= REPLY_STYLES.length) return raw;
    return 1;
}

function getReplyStyleInfo(id) {
    return REPLY_STYLES.find((s) => s.id === id) || REPLY_STYLES[0];
}

function resolveReplyStyleInput(rawInput) {
    const raw = String(rawInput || '').trim().toLowerCase();
    if (!raw) return null;
    const num = parseInt(raw, 10);
    if (Number.isInteger(num) && num >= 1 && num <= REPLY_STYLES.length) return num;
    const byKey = REPLY_STYLES.find((s) => s.key === raw || s.name.toLowerCase().includes(raw));
    return byKey ? byKey.id : null;
}

function getGreetingLabel() {
    const tz = global.db?.settings?.timezone || global.timezone || 'Asia/Jakarta';
    let hour = new Date().getHours();
    try {
        const formatted = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: false }).format(new Date());
        const parsed = parseInt(formatted, 10);
        if (Number.isFinite(parsed)) hour = parsed % 24;
    } catch (_) {}
    if (hour >= 4 && hour < 11) return 'Selamat Pagi';
    if (hour >= 11 && hour < 15) return 'Selamat Siang';
    if (hour >= 15 && hour < 18) return 'Selamat Sore';
    return 'Selamat Malam';
}

async function loadRawMenuImageBuffer() {
    const mediaDir = path.join(process.cwd(), 'assets', 'media');
    for (const fname of ['menu.jpg', 'menu.png', 'menu.jpeg']) {
        const p = path.join(mediaDir, fname);
        try {
            if (fs.existsSync(p)) {
                const buf = fs.readFileSync(p);
                if (buf.length > 0) return buf;
            }
        } catch (_) {}
    }

    const customUrl = String(global._mainConfig?.image?.menu || global.image?.menu || '').trim();
    if (/^https?:\/\//i.test(customUrl)) {
        try {
            const axios = (await import('axios')).default;
            const res = await axios.get(customUrl, { responseType: 'arraybuffer', timeout: 10000 });
            if (res?.data && res.data.byteLength > 0) {
                return Buffer.from(res.data);
            }
        } catch (_) {}
    }
    return null;
}

async function makeReplyThumbBuffer(imageBuffer) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) return null;
    const sharp = await getSharp();
    if (sharp) {
        try {
            const out = await sharp(imageBuffer).resize({ width: 200 }).jpeg({ quality: 65 }).toBuffer();
            if (out && out.length > 0) return out;
        } catch (_) {}
    }
    const canvasMod = await getCanvas();
    if (canvasMod) {
        try {
            const img = await canvasMod.loadImage(imageBuffer);
            const targetW = 200;
            const targetH = Math.max(1, Math.round((img.height / Math.max(1, img.width)) * targetW));
            const canvas = canvasMod.createCanvas(targetW, targetH);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const out = canvas.toBuffer('image/jpeg', { quality: 0.65 });
            if (out && out.length > 0) return out;
        } catch (_) {}
    }
    return imageBuffer.length <= 45000 ? imageBuffer : null;
}

async function getCachedReplyThumb() {
    if (!global._menuImgCache) global._menuImgCache = new Map();
    const cached = global._menuImgCache.get('replyDocThumb');
    if (Buffer.isBuffer(cached) && cached.length > 0) return cached;

    const raw = await loadRawMenuImageBuffer();
    if (!raw) return null;
    const thumb = await makeReplyThumbBuffer(raw);
    if (Buffer.isBuffer(thumb) && thumb.length > 0) {
        global._menuImgCache.set('replyDocThumb', thumb);
        return thumb;
    }
    return null;
}

function buildStatusQuoted(text = 'ASTA') {
    const safeText = String(text || 'ASTA').replace(/[\r\n]+/g, ' ').trim().slice(0, 120) || 'ASTA';
    return {
        key: {
            id: `AST${Date.now().toString(36).toUpperCase()}`,
            fromMe: false,
            participant: '0@s.whatsapp.net',
            remoteJid: 'status@broadcast'
        },
        message: {
            conversation: safeText
        }
    };
}

function resolveQuotedForStyle(styleId, { m = null, botname = 'ASTA' } = {}) {
    if (styleId === 2) {
        const cmdPreview = String(m?.text || m?.body || botname || 'ASTA').trim();
        return buildStatusQuoted(cmdPreview);
    }
    return buildVerifiedQuoted(botname);
}

async function buildStyledReplyPayload(teks, { mentions = [], m = null, settings = global.db?.settings } = {}) {
    const styleId = getReplyStyle(settings);
    const id = botCtx.getBotIdentity ? botCtx.getBotIdentity() : {};
    const botname = id.botname || global.botname || 'ASTA';
    const quoted = resolveQuotedForStyle(styleId, { m, botname });

    const baseContextInfo = {};
    if (Array.isArray(mentions) && mentions.length > 0) {
        baseContextInfo.mentionedJid = mentions;
    }

    if (styleId === 2) {
        const thumb = await getCachedReplyThumb();
        return {
            payload: {
                document: thumb || TINY_PNG_BUFFER,
                mimetype: 'image/png',
                fileName: getGreetingLabel(),
                fileLength: 102400,
                caption: String(teks ?? ''),
                ...(thumb ? { jpegThumbnail: thumb } : {}),
                ...(Object.keys(baseContextInfo).length > 0 ? { contextInfo: baseContextInfo } : {})
            },
            quoted,
            styleId
        };
    }

    const payload = { text: String(teks ?? '') };
    if (Object.keys(baseContextInfo).length > 0) {
        payload.contextInfo = baseContextInfo;
    }
    return { payload, quoted, styleId };
}

async function sendStyledReply(sock, chat, teks, { mentions = [], m = null, settings = global.db?.settings } = {}) {
    const { payload, quoted, styleId } = await buildStyledReplyPayload(teks, { mentions, m, settings });
    try {
        return await sock.sendMessage(chat, payload, quoted ? { quoted } : {});
    } catch (err) {
        if (styleId === 2) {
            const fallback = { text: String(teks ?? '') };
            if (Array.isArray(mentions) && mentions.length > 0) {
                fallback.contextInfo = { mentionedJid: mentions };
            }
            return sock.sendMessage(chat, fallback, m ? { quoted: m } : {});
        }
        throw err;
    }
}

export {
    REPLY_STYLES,
    getReplyStyle,
    getReplyStyleInfo,
    resolveReplyStyleInput,
    getGreetingLabel,
    makeReplyThumbBuffer,
    buildStatusQuoted,
    resolveQuotedForStyle,
    buildStyledReplyPayload,
    sendStyledReply
};

export default {
    REPLY_STYLES,
    getReplyStyle,
    getReplyStyleInfo,
    resolveReplyStyleInput,
    getGreetingLabel,
    makeReplyThumbBuffer,
    buildStatusQuoted,
    resolveQuotedForStyle,
    buildStyledReplyPayload,
    sendStyledReply
};
