// Pool instance Cobalt komunitas (daftar publik di instances.cobalt.best)
// Adaptasi Native ESM untuk ASTA — dapat diuji tanpa node_modules via dependency injection.

const UA = 'Asta/1.6.3 (+WhatsApp-Bot)';
const LIST_URLS = [
    'https://instances.cobalt.best/instances.json',
    'https://instances.cobalt.best/api/instances.json'
];
const SERVICES = [
    'youtube',
    'instagram',
    'twitter',
    'facebook',
    'reddit',
    'tiktok',
    'pinterest',
    'soundcloud',
    'twitch',
    'vimeo',
    'dailymotion',
    'bluesky',
    'tumblr',
    'streamable'
];

let cache = { at: 0, list: [] };
const bad = new Map();

async function getHttpClient(customClient) {
    if (customClient) return customClient;
    const mod = await import('axios');
    return mod.default || mod;
}

function hostOf(url) {
    try {
        return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    } catch (_) {
        return '';
    }
}

function serviceOf(url) {
    const h = hostOf(url);
    if (!h) return null;
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return 'youtube';
    if (h === 'x.com' || /(^|\.)twitter\.com$/.test(h)) return 'twitter';
    if (/(^|\.)(fb\.watch|facebook\.com|fb\.com)$/.test(h)) return 'facebook';
    return SERVICES.find((s) => h.includes(s)) || null;
}

function supports(url) {
    return Boolean(serviceOf(url));
}

async function instances({ httpClient, forceRefresh = false } = {}) {
    if (!forceRefresh && Date.now() - cache.at < 30 * 60 * 1000 && cache.list.length) {
        return cache.list;
    }
    const http = await getHttpClient(httpClient);
    let data = null;
    for (const u of LIST_URLS) {
        try {
            const res = await http.get(u, {
                headers: { 'User-Agent': UA },
                timeout: 15000
            });
            if (Array.isArray(res?.data)) {
                data = res.data;
                break;
            }
        } catch (_) {}
    }
    if (!Array.isArray(data)) return cache.list;
    cache = { at: Date.now(), list: data };
    return data;
}

async function pick(service, { httpClient } = {}) {
    const list = await instances({ httpClient });
    const now = Date.now();
    return list
        .filter((i) => i && i.api && (i.online === true || i.online?.api === true) && i.services?.[service] === true && !i.nodomain)
        .filter((i) => !(bad.get(i.api) > now))
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .slice(0, 8);
}

async function resolve(url, { audio = false, videoQuality = '720', tries = 4, httpClient } = {}) {
    const service = serviceOf(url);
    if (!service) throw new Error('Situs tidak didukung oleh Cobalt pool');

    const http = await getHttpClient(httpClient);
    const candidates = await pick(service, { httpClient: http });
    if (!candidates.length) throw new Error('Tidak ada instance Cobalt yang tersedia');

    const body = { url, filenameStyle: 'basic', videoQuality: String(videoQuality || '720') };
    if (audio) {
        Object.assign(body, { downloadMode: 'audio', audioFormat: 'mp3', audioBitrate: '128' });
    }

    const notes = [];
    for (const inst of candidates.slice(0, tries)) {
        const base = `${inst.protocol || 'https'}://${inst.api}/`;
        try {
            const res = await http.post(base, body, {
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'User-Agent': UA
                },
                timeout: 20000,
                validateStatus: () => true
            });
            const d = res?.data;
            if (d && (d.status === 'tunnel' || d.status === 'redirect') && d.url) {
                return { url: d.url, filename: d.filename || '', instance: inst.api };
            }
            if (d && d.status === 'picker' && Array.isArray(d.picker) && d.picker[0]?.url && !audio) {
                return { url: d.picker[0].url, filename: d.filename || '', instance: inst.api };
            }
            const code = d?.error?.code || `HTTP ${res?.status || 'ERR'}`;
            notes.push(`${inst.api}: ${String(code).replace('error.api.', '')}`);
            bad.set(inst.api, Date.now() + (/auth|jwt|key/i.test(code) ? 6 * 3600e3 : 10 * 60e3));
        } catch (err) {
            notes.push(`${inst.api}: ${err?.code || err?.message || 'gagal'}`);
            bad.set(inst.api, Date.now() + 10 * 60e3);
        }
    }
    throw new Error(`Semua instance Cobalt gagal (${notes.slice(0, 3).join('; ')})`);
}

function _reset() {
    cache = { at: 0, list: [] };
    bad.clear();
}

export {
    resolve,
    supports,
    instances,
    pick,
    serviceOf,
    _reset
};

export default {
    resolve,
    supports,
    instances,
    pick,
    serviceOf,
    _reset
};
