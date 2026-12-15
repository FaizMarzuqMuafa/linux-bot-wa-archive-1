import zlib from 'node:zlib';
import { fetchChannelPage } from './channel-web.js';
import { withTimeout } from '../utils/with-timeout.js';

export class ChannelError extends Error {}

const MEX_QUERY_IDS = {
    METADATA: '6563316087068696',
    SUBSCRIBED: '6388546374527196'
};

export function parseChannelRef(input) {
    const s = String(input || '').trim();
    if (!s) return null;
    let m = s.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)(?:\/(\d+))?/i);
    if (m) return { type: 'invite', code: m[1], serverId: m[2] || null };
    m = s.match(/^(\d{8,25})@newsletter(?:\/(\d+))?$/i);
    if (m) return { type: 'jid', jid: `${m[1]}@newsletter`, serverId: m[2] || null };
    return null;
}

export function assertChannelMethod(sock, ...fns) {
    const missing = fns.filter((f) => typeof sock?.[f] !== 'function');
    if (missing.length) {
        throw new ChannelError(`Versi Baileys di bot ini belum mendukung fungsi saluran (${missing.join(', ')}).`);
    }
}

const textOf = (v) => (v && typeof v === 'object' ? (v.text ?? '') : (v ?? ''));

export function normalizeChannelMetadata(md) {
    const vm = md?.viewer_metadata || {};
    return {
        id: md?.id || '',
        name: String(textOf(md?.name) || textOf(md?.thread_metadata?.name) || '-'),
        desc: String(textOf(md?.description) || textOf(md?.thread_metadata?.description) || ''),
        invite: md?.invite || md?.thread_metadata?.invite || '',
        subs: Number(md?.subscribers ?? md?.thread_metadata?.subscribers_count ?? 0) || 0,
        verified: /verified/i.test(String(md?.verification || md?.thread_metadata?.verification || '')),
        created: Number(md?.creation_time ?? md?.thread_metadata?.creation_time ?? 0) || 0,
        role: String(vm.role || vm.view_role || md?.role || '').toUpperCase(),
        state: String(md?.state?.type ?? md?.state ?? '')
    };
}

function inflateIfNeeded(buf) {
    try {
        if (buf[0] === 0x1f && buf[1] === 0x8b) return zlib.gunzipSync(buf);
        if (buf[0] === 0x78 && [0x01, 0x5e, 0x9c, 0xda].includes(buf[1])) return zlib.inflateSync(buf);
    } catch (_) {}
    return buf;
}

function binaryContentToText(content) {
    if (content == null) return '';
    if (typeof content === 'string') return content;
    if (content instanceof Uint8Array) return inflateIfNeeded(Buffer.from(content)).toString('utf8');
    if (Array.isArray(content)) {
        return content.map((c) => binaryContentToText(c?.content ?? c)).join(' ');
    }
    return '';
}

function findResultNode(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.tag === 'result') return node;
    if (Array.isArray(node.content)) {
        for (const child of node.content) {
            const hit = findResultNode(child);
            if (hit) return hit;
        }
    }
    return null;
}

function parseMexPayloadText(rawText, inviteCode = '') {
    const raw = String(rawText || '');
    if (!raw) return null;

    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
            const parsed = JSON.parse(raw.slice(firstBrace, lastBrace + 1));
            const md = parsed?.data?.xwa2_newsletter
                || parsed?.data?.xwa2_newsletter_metadata
                || parsed?.xwa2_newsletter_metadata
                || parsed?.data?.newsletter
                || parsed?.data
                || parsed;
            if (md?.id) return md;
        } catch (_) {}
    }

    const jidMatch = raw.match(/(\d{10,25})@newsletter/);
    if (jidMatch) {
        return { id: `${jidMatch[1]}@newsletter`, invite: inviteCode, stub: true };
    }
    const numMatch = raw.match(/(120363\d{10,20})/);
    if (numMatch) {
        return { id: `${numMatch[1]}@newsletter`, invite: inviteCode, stub: true };
    }
    return null;
}

async function queryNewsletterMetadataViaMex(sock, type, key, timeoutMs, viewRole = null) {
    if (typeof sock?.query !== 'function') return null;
    const queryId = process.env.NEWSLETTER_QUERY_ID || MEX_QUERY_IDS.METADATA;
    const variables = {
        input: { key, type: type === 'jid' ? 'JID' : 'INVITE', ...(viewRole ? { view_role: viewRole } : {}) },
        fetch_viewer_metadata: true,
        fetch_full_image: true,
        fetch_creation_time: true
    };
    const msgTag = typeof sock.generateMessageTag === 'function'
        ? sock.generateMessageTag()
        : `asta-mex-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const iqRes = await sock.query({
        tag: 'iq',
        attrs: { id: msgTag, to: 's.whatsapp.net', type: 'get', xmlns: 'w:mex' },
        content: [{ tag: 'query', attrs: { query_id: queryId }, content: Buffer.from(JSON.stringify({ variables }), 'utf8') }]
    }, timeoutMs);
    const resultNode = findResultNode(iqRes) || iqRes;
    const rawText = binaryContentToText(resultNode?.content ?? resultNode);
    const md = parseMexPayloadText(rawText, type === 'invite' ? key : '');
    if (!md?.id) {
        console.warn(`[channel] respons w:mex tak terbaca (query_id=${queryId}): ${JSON.stringify(rawText.slice(0, 200))}`);
    }
    return md;
}

function extractNewsletterJidFromError(err) {
    const msg = String(err?.message || err || '');
    const m = msg.match(/(120363\d{10,20})/);
    return m ? `${m[1]}@newsletter` : null;
}

const LOOKUP_BUDGET_MS = 2800;
const CACHE_TTL_MS = 10 * 60 * 1000;
const metadataCache = new WeakMap();

async function findInSubscribed(sock, ref) {
    const list = await sock.newsletterFetchAllParticipating();
    const items = Array.isArray(list) ? list : Object.values(list || {});
    return items.find((i) => (ref.type === 'jid'
        ? i?.id === ref.jid
        : (i?.invite || i?.thread_metadata?.invite) === ref.code));
}

export async function getChannelMetadata(sock, ref, { timeoutMs = LOOKUP_BUDGET_MS } = {}) {
    assertChannelMethod(sock, 'newsletterMetadata');
    const key = ref.type === 'jid' ? ref.jid : ref.code;
    const cache = metadataCache.get(sock) || new Map();
    metadataCache.set(sock, cache);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.md;

    const deadline = Date.now() + timeoutMs;
    const errors = [];
    const stubs = [];
    const page = ref.type === 'invite' ? fetchChannelPage(key).catch(() => null) : null;
    const attempt = async (fn) => {
        const left = Math.max(1, deadline - Date.now());
        try {
            const md = await withTimeout(Promise.resolve().then(() => fn(left)), left);
            if (md?.id && !md.stub) return md;
            if (md?.id) stubs.push(md.id);
        } catch (err) {
            errors.push(err);
        }
        throw new Error('kosong');
    };

    // Semua jalur jalan paralel, jawaban valid pertama menang.
    const jobs = [
        attempt(() => sock.newsletterMetadata(ref.type, key)),
        attempt((left) => queryNewsletterMetadataViaMex(sock, ref.type, key, left)),
        attempt((left) => queryNewsletterMetadataViaMex(sock, ref.type, key, left, 'GUEST'))
    ];
    if (typeof sock.newsletterFetchAllParticipating === 'function') {
        jobs.push(attempt(() => findInSubscribed(sock, ref)));
    }

    const md = await Promise.any(jobs).catch(() => null);
    if (md) {
        const out = normalizeChannelMetadata(md);
        cache.set(key, { at: Date.now(), md: out });
        return out;
    }

    // Data parsial (hanya ID). Tidak di-cache supaya dicoba lagi nanti.
    const configured = parseChannelRef(globalThis.channel?.url);
    const partialId = (ref.type === 'invite' && configured?.code === ref.code && globalThis.channel?.id)
        || stubs[0]
        || errors.map(extractNewsletterJidFromError).find(Boolean);
    if (partialId) {
        const jid = String(partialId);
        const full = await attempt(() => sock.newsletterMetadata('jid', jid)).catch(() => null);
        if (full) return normalizeChannelMetadata(full);
        const web = await page;
        const base = normalizeChannelMetadata({ id: partialId, invite: ref.code || '', name: web?.name, description: web?.desc });
        return { ...base, subsText: web?.subsText || '', partial: true };
    }

    const real = errors.find((e) => !/timed out/i.test(String(e?.message)));
    if (real) throw real;
    if (errors.length) throw errors[0];
    throw new ChannelError('Saluran tidak ditemukan. Periksa link atau ID-nya.');
}

export async function resolveChannelJid(sock, ref) {
    if (ref.type === 'jid') return ref.jid;
    const md = await getChannelMetadata(sock, ref);
    return md.id;
}

export async function followChannel(sock, ref) {
    assertChannelMethod(sock, 'newsletterFollow');
    const md = await getChannelMetadata(sock, ref);
    await withTimeout(sock.newsletterFollow(md.id), 5000);
    return md;
}

export async function unfollowChannel(sock, ref) {
    assertChannelMethod(sock, 'newsletterUnfollow');
    const md = await getChannelMetadata(sock, ref);
    await withTimeout(sock.newsletterUnfollow(md.id), 5000);
    return md;
}

export async function muteChannel(sock, ref) {
    assertChannelMethod(sock, 'newsletterMute');
    const md = await getChannelMetadata(sock, ref);
    await withTimeout(sock.newsletterMute(md.id), 5000);
    return md;
}

export async function unmuteChannel(sock, ref) {
    assertChannelMethod(sock, 'newsletterUnmute');
    const md = await getChannelMetadata(sock, ref);
    await withTimeout(sock.newsletterUnmute(md.id), 5000);
    return md;
}

export async function reactChannelMessage(sock, ref, emoji) {
    assertChannelMethod(sock, 'newsletterReactMessage');
    if (!ref.serverId) {
        throw new ChannelError('Sertakan link pesan saluran lengkap (contoh: https://whatsapp.com/channel/0029Va.../123).');
    }
    const jid = await resolveChannelJid(sock, ref);
    const cleanEmoji = String(emoji || '👍').trim() || '👍';
    try {
        await withTimeout(sock.newsletterReactMessage(jid, String(ref.serverId), cleanEmoji), 5000);
    } catch (err) {
        if (!/timed out/i.test(String(err?.message))) throw err;
        throw new ChannelError('WhatsApp belum mengonfirmasi reaksi (timeout). Cek postingannya sebelum mengulang.');
    }
    return { jid, serverId: ref.serverId, emoji: cleanEmoji };
}

export function explainChannelError(err) {
    const m = String(err?.message || err || 'error tidak diketahui');
    if (err instanceof ChannelError) return m;
    if (/is not valid JSON|Unexpected token/i.test(m)) {
        return 'WhatsApp mengembalikan respons non-JSON saat membaca link saluran. Pastikan bot sudah follow saluran tersebut atau gunakan format `<id>@newsletter/<id_pesan>` (contoh: `120363...@newsletter/123`).';
    }
    if (/not-authorized|forbidden|\b40[13]\b|unauthorized/i.test(m)) {
        return 'Akun bot tidak punya izin di saluran ini.';
    }
    if (/\b404\b|not-found|item-not-found/i.test(m)) {
        return 'Saluran atau pesan tidak ditemukan. Periksa link/ID-nya.';
    }
    if (/time(d)? ?out/i.test(m)) {
        return 'WhatsApp tidak merespons (timeout). Coba lagi sebentar lagi.';
    }
    return m;
}
