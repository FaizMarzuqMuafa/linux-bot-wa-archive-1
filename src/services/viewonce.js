import * as messageCapture from './message-capture.js';

export const VIEWONCE_TARGET_JID = '6287899151000@s.whatsapp.net';

export function resolveViewOnceTargetJid(override = '') {
    const raw = String(
        override ||
        globalThis.vvTargetNumber ||
        globalThis.owner ||
        VIEWONCE_TARGET_JID
    ).trim();
    if (!raw) return VIEWONCE_TARGET_JID;
    if (raw.includes('@')) return raw;
    const digits = raw.replace(/\D/g, '').replace(/^0/, '62');
    return digits ? `${digits}@s.whatsapp.net` : VIEWONCE_TARGET_JID;
}
export const VIEWONCE_COMMANDS = [
    'vv', 'viewonce', 'vo',
    'rvo', 'readviewonce', 'bukavo',
    'openvo', 'liatvo', 'cekvo'
];

const TTL = 6 * 60 * 60 * 1000;
const KINDS = ['imageMessage', 'videoMessage', 'audioMessage'];
const cache = new Map(); // id -> { buf, kind, mime, caption, ptt, seconds, at, size }
const inflight = new Map(); // id -> Promise

const MESSAGE_STORE_LIMIT = 1500;
const messageStore = new Map(); // id -> { message, jids: Set }

let baileysPromise = null;
let silentLoggerPromise = null;


async function getBaileys() {
    if (globalThis.__ASTA_BAILEYS__) {
        return {
            baileys: globalThis.__ASTA_BAILEYS__,
            downloadContentFromMessage: globalThis.__ASTA_BAILEYS__.downloadContentFromMessage,
            normalizeMessageContent: globalThis.__ASTA_BAILEYS__.normalizeMessageContent
        };
    }
    if (!baileysPromise) baileysPromise = import('../core/baileys.js');
    return baileysPromise;
}

async function getSilentLogger() {
    if (!silentLoggerPromise) {
        silentLoggerPromise = import('pino')
            .then((m) => (m.default || m)({ level: 'silent' }))
            .catch(() => ({
                level: 'silent',
                info: () => {},
                warn: () => {},
                error: () => {},
                debug: () => {},
                trace: () => {},
                child: function () { return this; }
            }));
    }
    return silentLoggerPromise;
}

const bare = (j) => String(j || '').split('@')[0].split(':')[0];

export function unwrapVO(message) {
    if (!message) return null;
    let m = message;
    let hasWrapperFlag = false;
    for (let i = 0; i < 6 && m; i++) {
        if (m.viewOnceMessage?.message) { hasWrapperFlag = true; m = m.viewOnceMessage.message; continue; }
        if (m.viewOnceMessageV2?.message) { hasWrapperFlag = true; m = m.viewOnceMessageV2.message; continue; }
        if (m.viewOnceMessageV2Extension?.message) { hasWrapperFlag = true; m = m.viewOnceMessageV2Extension.message; continue; }
        const inner = m.ephemeralMessage?.message || m.documentWithCaptionMessage?.message || m.editedMessage?.message;
        if (!inner) break;
        m = inner;
    }
    for (const k of KINDS) {
        const node = m?.[k];
        if (node) {
            return {
                kind: k,
                node,
                flagged: Boolean(node.viewOnce || hasWrapperFlag)
            };
        }
    }
    return null;
}

function unwrapFull(message) {
    let cur = message;
    let viewOnce = false;
    for (let i = 0; i < 6 && cur; i++) {
        const v = cur.viewOnceMessage || cur.viewOnceMessageV2 || cur.viewOnceMessageV2Extension;
        if (v?.message) { viewOnce = true; cur = v.message; continue; }
        const wrap = cur.ephemeralMessage || cur.documentWithCaptionMessage || cur.editedMessage;
        if (wrap?.message) { cur = wrap.message; continue; }
        break;
    }
    const type = cur?.imageMessage ? 'image' : cur?.videoMessage ? 'video' : cur?.audioMessage ? 'audio' : null;
    const media = type ? cur[`${type}Message`] : null;
    if (media?.viewOnce) viewOnce = true;
    return { cur, type, media, viewOnce };
}

function evict() {
    const now = Date.now();
    for (const [id, v] of cache) {
        if (now - v.at > TTL) cache.delete(id);
    }
}

async function downloadNode(kind, node) {
    const { downloadContentFromMessage } = await getBaileys();
    const type = kind.replace('Message', '');
    const stream = await downloadContentFromMessage(node, type);
    const chunks = [];
    for await (const c of stream) {
        chunks.push(c);
    }
    const buf = Buffer.concat(chunks);
    if (!buf.length) throw new Error('media kosong');
    return buf;
}

function storeMedia(id, kind, node, buf) {
    cache.set(id, {
        buf,
        kind,
        mime: node.mimetype,
        caption: node.caption || '',
        ptt: !!node.ptt,
        seconds: node.seconds,
        at: Date.now(),
        size: buf.length
    });
    evict();
}

export function capture(_sock, msg) {
    try {
        const id = msg?.key?.id;
        if (!id || cache.has(id) || inflight.has(id)) return;
        const vo = unwrapVO(msg.message);
        if (!vo || !vo.flagged) return;
        const p = downloadNode(vo.kind, vo.node)
            .then((buf) => storeMedia(id, vo.kind, vo.node, buf))
            .catch(() => {})
            .finally(() => inflight.delete(id));
        inflight.set(id, p);
    } catch {}
}

export async function find(msg) {
    let normalizeMessageContent = null;
    try {
        const b = await getBaileys();
        normalizeMessageContent = b.normalizeMessageContent;
    } catch {}
    const ctx = msg.message?.extendedTextMessage?.contextInfo ||
        Object.values(msg.message || {}).map((v) => v?.contextInfo).find(Boolean) ||
        (normalizeMessageContent ? normalizeMessageContent(msg.message)?.extendedTextMessage?.contextInfo : null);
    const id = ctx?.stanzaId;
    const q = ctx?.quotedMessage;
    if (id) {
        if (inflight.has(id)) await inflight.get(id);
        if (cache.has(id)) return cache.get(id);
    }
    if (!q) return null;
    const vo = unwrapVO(q);
    if (!vo) return null;
    try {
        const buf = await downloadNode(vo.kind, vo.node);
        if (id) storeMedia(id, vo.kind, vo.node, buf);
        return {
            buf,
            kind: vo.kind,
            mime: vo.node.mimetype,
            caption: vo.node.caption || '',
            ptt: !!vo.node.ptt
        };
    } catch {
        return null;
    }
}

function jidAliases(list) {
    const set = new Set();
    for (const j of list || []) {
        if (!j) continue;
        const s = String(j);
        set.add(s);
        set.add(s.split(':')[0].split('@')[0]);
    }
    return set;
}

export function rememberWAMessage(message) {
    const id = message?.key?.id;
    if (!id || !message.message) return;
    messageStore.delete(id);
    messageStore.set(id, {
        message: message.message,
        jids: jidAliases([message.key.remoteJid, message.key.remoteJidAlt])
    });
    while (messageStore.size > MESSAGE_STORE_LIMIT) {
        messageStore.delete(messageStore.keys().next().value);
    }
}

export function getStoredWAMessage(key) {
    const id = key?.id;
    const entry = id ? messageStore.get(id) : null;
    if (!entry) return undefined;
    const requested = jidAliases([key.remoteJid, key.remoteJidAlt]);
    if (requested.size && entry.jids.size && ![...requested].some((j) => entry.jids.has(j))) {
        return undefined;
    }
    messageStore.delete(id);
    messageStore.set(id, entry);
    return entry.message;
}

export async function runVV({ sock, msg, cmdName = 'vv', targetJid = '' }) {
    const chat = msg.key.remoteJid;
    const dm = resolveViewOnceTargetJid(targetJid);
    const sendOpt = dm === chat ? { quoted: msg } : {};
    const tellTarget = (text) => sock.sendMessage(dm, { text }, sendOpt).catch(() => {});
    const tellOrigin = (text) => sock.sendMessage(chat, { text }, { quoted: msg }).catch(() => {});
    const notes = [];

    try {
        let normalizeMessageContent = null;
        try {
            const b = await getBaileys();
            normalizeMessageContent = b.normalizeMessageContent;
        } catch {}

        const own = (normalizeMessageContent ? normalizeMessageContent(msg.message) : null) || msg.message || {};
        const ctx = Object.values(own).find((v) => v && typeof v === 'object' && v.contextInfo?.stanzaId)?.contextInfo;
        if (!ctx?.stanzaId) {
            await tellOrigin(`ⓘ .${cmdName} — balas pesan sekali-lihat dengan .${cmdName}`);
            return;
        }

        if (inflight.has(ctx.stanzaId)) {
            await inflight.get(ctx.stanzaId);
        }

        let buffer = null;
        let found = null;

        const early = cache.get(ctx.stanzaId);
        if (early?.buf?.length) {
            const t = early.kind.replace('Message', '');
            buffer = early.buf;
            found = {
                type: t,
                media: {
                    caption: early.caption,
                    mimetype: early.mime,
                    ptt: early.ptt
                }
            };
            notes.push('cache saat masuk: ok');
        }

        const key = {
            remoteJid: chat,
            id: ctx.stanzaId,
            ...(ctx.participant ? { participant: ctx.participant } : {}),
            ...(msg.key.remoteJidAlt ? { remoteJidAlt: msg.key.remoteJidAlt } : {})
        };
        const sources = found ? [] : [
            ['salinan asli', getStoredWAMessage(key)],
            ['salinan capture', messageCapture.getCapturedRawMessage(chat, ctx.stanzaId)?.message
                || (ctx.participant ? messageCapture.getCapturedRawMessage(ctx.participant, ctx.stanzaId)?.message : undefined)],
            ['salinan kutipan', ctx.quotedMessage]
        ].filter(([, m]) => m);

        if (!found && !sources.length) {
            notes.push('Bot tidak punya salinan pesan itu (kemungkinan dikirim sebelum bot online).');
        }

        if (!found && sources.length) {
            const { baileys, downloadContentFromMessage } = await getBaileys();
            const silentLogger = await getSilentLogger();

            for (const [label, source] of sources) {
                const u = unwrapFull(source);
                if (!u.type) {
                    notes.push(`${label}: tidak ada foto/video/suara di dalamnya`);
                    continue;
                }
                notes.push(
                    `${label}: ${u.type}${u.viewOnce ? ' (sekali-lihat)' : ''}, mediaKey ${u.media.mediaKey ? 'ada' : 'TIDAK ADA'}, directPath ${u.media.directPath ? 'ada' : 'TIDAK ADA'}`
                );
                try {
                    buffer = await baileys.downloadMediaMessage(
                        { key, message: u.cur },
                        'buffer',
                        {},
                        {
                            logger: silentLogger,
                            reuploadRequest: (m) => sock.updateMediaMessage(m)
                        }
                    );
                } catch (e1) {
                    notes.push(`${label} gagal unduh: ${e1?.message || e1}`);
                    try {
                        const stream = await downloadContentFromMessage(u.media, u.type);
                        const chunks = [];
                        for await (const c of stream) chunks.push(c);
                        buffer = Buffer.concat(chunks);
                    } catch (e2) {
                        notes.push(`${label} coba ulang gagal: ${e2?.message || e2}`);
                        buffer = null;
                    }
                }
                if (Buffer.isBuffer(buffer) && buffer.length) {
                    found = u;
                    break;
                }
                buffer = null;
            }
        }

        if (!found || !buffer) throw new Error('Media tidak bisa diunduh');

        const caption = `◇ View-once tersimpan\n◈ Chat: ${bare(chat)}` +
            (ctx.participant ? `\n◉ Pengirim: ${bare(ctx.participant)}` : '') +
            (found.media.caption ? `\n✎ ${found.media.caption}` : '');

        if (found.type === 'image') {
            await sock.sendMessage(dm, {
                image: buffer,
                caption,
                mimetype: found.media.mimetype || 'image/jpeg'
            }, sendOpt);
        } else if (found.type === 'video') {
            await sock.sendMessage(dm, {
                video: buffer,
                caption,
                mimetype: found.media.mimetype || 'video/mp4'
            }, sendOpt);
        } else {
            await sock.sendMessage(dm, {
                audio: buffer,
                mimetype: found.media.mimetype || 'audio/ogg; codecs=opus',
                ptt: !!found.media.ptt
            }, sendOpt);
            await sock.sendMessage(dm, { text: caption }, sendOpt);
        }
    } catch (e) {
        await tellTarget(
            `✗ .${cmdName} gagal\n◈ Chat: ${bare(chat)}\n△ ${e?.message || e}\n\n◈ Detail:\n${notes.join('\n') || '(tidak ada)'}\n\nⓘ Balas pesan sekali-lihat itu SEBELUM dibuka di HP — setelah dibuka, WhatsApp bisa menghapus filenya.`
        );
    }
}

setInterval(evict, 10 * 60 * 1000).unref?.();
