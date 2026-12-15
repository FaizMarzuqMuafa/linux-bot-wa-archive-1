const USER_AGENT = 'Mozilla/5.0 (compatible; ASTA-Bot/2.1.1; +https://github.com/Pratama-Host/asta)';
const DEFAULT_TIMEOUT_MS = 12000;
const MAX_CACHE_ENTRIES = 64;

const cacheStore = new Map();

function getCached(key) {
    const entry = cacheStore.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        cacheStore.delete(key);
        return null;
    }
    return entry.value;
}

function setCached(key, value, ttlMs) {
    if (cacheStore.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = cacheStore.keys().next().value;
        if (oldestKey !== undefined) cacheStore.delete(oldestKey);
    }
    cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
}

export function decodeHtmlEntities(input = '') {
    const named = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
        nbsp: ' ',
        ndash: '–',
        mdash: '—',
        hellip: '...',
        lsquo: '‘',
        rsquo: '’',
        ldquo: '“',
        rdquo: '”'
    };
    return String(input)
        .replace(/&#(\d+);/g, (_, code) => {
            const n = Number.parseInt(code, 10);
            return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
        })
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
            const n = Number.parseInt(hex, 16);
            return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
        })
        .replace(/&([a-zA-Z]+);/g, (m, name) => (name in named ? named[name] : m));
}

export function stripHtml(html = '') {
    return decodeHtmlEntities(
        String(html)
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
    )
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
}

async function fetchText(url, { timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}) {
    const res = await fetch(url, {
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
            ...headers
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} dari ${new URL(url).hostname}`);
    return await res.text();
}

async function fetchJson(url, { timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}) {
    const res = await fetch(url, {
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/json,text/plain;q=0.9,*/*;q=0.8',
            ...headers
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} dari ${new URL(url).hostname}`);
    return await res.json();
}

function pickRandom(list) {
    if (!Array.isArray(list) || list.length === 0) return null;
    return list[Math.floor(Math.random() * list.length)];
}

// 1. WhatTheCommit
const FALLBACK_COMMITS = [
    'Fixed a bug by introducing two more.',
    'It compiles! Ship it!',
    'To be honest, I do not quite remember everything I changed here today.',
    'One does not simply merge into master.',
    'Removed test case since code did not pass QA.'
];

export async function getRandomCommitExcuse() {
    try {
        const text = (await fetchText('https://whatthecommit.com/index.txt')).trim();
        if (text && text.length <= 400) {
            return { message: text, source: 'whatthecommit.com' };
        }
    } catch (_) {}
    return { message: pickRandom(FALLBACK_COMMITS), source: 'whatthecommit.com (fallback)' };
}

// 2. Morso Random Fact
const MORSO_CATEGORY_ALIASES = {
    finance: 'Finance',
    keuangan: 'Finance',
    uang: 'Finance',
    technology: 'Technology',
    tech: 'Technology',
    teknologi: 'Technology',
    tekno: 'Technology',
    science: 'Science',
    sains: 'Science',
    ipa: 'Science',
    history: 'History',
    sejarah: 'History',
    philosophy: 'Philosophy',
    filsafat: 'Philosophy',
    culture: 'Culture',
    budaya: 'Culture'
};

const FALLBACK_FACTS = [
    { category: 'Technology', fact: 'The term "debugging" is often credited to computing pioneer Grace Hopper after a literal moth was found inside a relay.' },
    { category: 'Science', fact: 'Unwound end to end, the DNA inside all of your cells combined would stretch for many round trips to the Sun and back.' },
    { category: 'History', fact: 'The printing press predates the first true newspaper by roughly 150 years.' },
    { category: 'Finance', fact: 'The term "ticker symbol" comes from the old ticker tape machines that physically printed stock letters and prices onto paper tape.' }
];

export function parseMorsoFactsHtml(html = '') {
    const items = [];
    const seen = new Set();
    const blockRegex = /<(?:p|li|div|h[1-6])[^>]*>([\s\S]{5,420}?)<\/(?:p|li|div|h[1-6])>/gi;
    const categoryHints = ['Finance', 'Technology', 'Science', 'History', 'Philosophy', 'Culture'];
    let currentCat = 'General';

    const cleanFull = String(html);
    let match;
    while ((match = blockRegex.exec(cleanFull)) !== null) {
        const raw = stripHtml(match[1]);
        if (!raw) continue;
        const matchedCat = categoryHints.find((c) => raw.toLowerCase() === `${c.toLowerCase()} facts` || raw.toLowerCase() === c.toLowerCase());
        if (matchedCat) {
            currentCat = matchedCat;
            continue;
        }
        if (raw.length < 35 || raw.length > 320) continue;
        if (/^(what is|are these|is there|can i|how do|embed|random fact|skip to|turn these|why is this)/i.test(raw)) continue;
        if (!/[.!?]$/.test(raw)) continue;
        const key = raw.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ category: currentCat, fact: raw });
    }
    return items;
}

export async function getRandomMorsoFact(categoryQuery = '') {
    const cacheKey = 'morso:facts';
    let facts = getCached(cacheKey);
    let fromFallback = false;

    if (!facts) {
        try {
            const html = await fetchText('https://www.morso.app/tools/random-fact');
            const parsed = parseMorsoFactsHtml(html);
            if (parsed.length >= 10) {
                facts = setCached(cacheKey, parsed, 6 * 60 * 60 * 1000);
            }
        } catch (_) {}
    }

    if (!facts || facts.length === 0) {
        facts = FALLBACK_FACTS;
        fromFallback = true;
    }

    const normQuery = String(categoryQuery || '').trim().toLowerCase();
    const mappedCat = MORSO_CATEGORY_ALIASES[normQuery] || '';
    const pool = mappedCat
        ? facts.filter((item) => item.category.toLowerCase() === mappedCat.toLowerCase())
        : facts;

    const chosen = pickRandom(pool.length ? pool : facts);
    return {
        ...chosen,
        totalPool: facts.length,
        source: fromFallback ? 'morso.app (fallback)' : 'morso.app/tools/random-fact'
    };
}

// 3. Tebak-Tebakan Receh
const FALLBACK_TEBAK_RECEH = [
    { question: 'Sayur apa yang susah move on?', answer: 'Bayam (bayam-bayam dirimu).' },
    { question: 'Telor apa yang paling sangar?', answer: 'Telor asin, soalnya ada tatonya.' },
    { question: 'Buah apa yang sering jadi tanda film selesai?', answer: 'Toamat (tamat).' },
    { question: 'Kipas apa yang ditunggu-tunggu cewek?', answer: 'Kipastian untuk dilamar.' },
    { question: 'Daun apa yang nggak boleh disentuh?', answer: 'Daun touch me.' },
    { question: 'Hewan apa yang hobi ke WC?', answer: 'Burung pipit.' },
    { question: 'Minyak apa yang bikin mabuk?', answer: 'Minyaksikan kamu tersenyum.' },
    { question: 'Rumah apa yang nggak bisa dimasuki orang?', answer: 'Rumah keong.' }
];

export function parseTebakRecehHtml(html = '') {
    const items = [];
    const seen = new Set();
    const liRegex = /<li[^>]*>([\s\S]{10,450}?)<\/li>/gi;
    let m;
    while ((m = liRegex.exec(String(html))) !== null) {
        const text = stripHtml(m[1]).replace(/\s+/g, ' ').trim();
        const qa = text.match(/^(.{8,180}?\?)\s*(?:Jawaban|Jawab|Jwb)\s*[:\-]\s*(.{2,180})$/i);
        if (!qa) continue;
        const question = qa[1].trim();
        const answer = qa[2].trim();
        const key = question.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ question, answer });
    }
    return items;
}

export async function getRandomTebakReceh() {
    const cacheKey = 'receh:list';
    let list = getCached(cacheKey);
    let source = 'deepublishstore.com';

    if (!list) {
        try {
            const html = await fetchText('https://deepublishstore.com/blog/insight/tebak-tebakan-receh/');
            const parsed = parseTebakRecehHtml(html);
            if (parsed.length >= 5) {
                list = setCached(cacheKey, parsed, 12 * 60 * 60 * 1000);
            }
        } catch (_) {}
    }

    if (!list || list.length === 0) {
        list = FALLBACK_TEBAK_RECEH;
        source = 'kurasi lokal';
    }

    const picked = pickRandom(list);
    return { ...picked, totalPool: list.length, source };
}

// 4. XKCD Comic
export async function getXkcdComic(query = '') {
    const clean = String(query || '').trim().toLowerCase();
    let latest = getCached('xkcd:latest');
    if (!latest) {
        latest = await fetchJson('https://xkcd.com/info.0.json');
        setCached('xkcd:latest', latest, 30 * 60 * 1000);
    }

    if (clean === 'latest' || clean === 'terbaru') {
        return latest;
    }

    const numMatch = clean.match(/^\d+$/);
    let targetNum;
    if (numMatch) {
        const requested = Number.parseInt(numMatch[0], 10);
        if (requested < 1 || requested > latest.num || requested === 404) {
            throw new Error(`Nomor komik XKCD tidak valid (tersedia 1–${latest.num}, kecuali 404).`);
        }
        targetNum = requested;
    } else {
        const maxNum = Math.max(1, Number(latest.num) || 3000);
        do {
            targetNum = 1 + Math.floor(Math.random() * maxNum);
        } while (targetNum === 404 && maxNum > 1);
    }

    if (targetNum === latest.num) return latest;
    const comicKey = `xkcd:${targetNum}`;
    const cached = getCached(comicKey);
    if (cached) return cached;
    const data = await fetchJson(`https://xkcd.com/${targetNum}/info.0.json`);
    return setCached(comicKey, data, 24 * 60 * 60 * 1000);
}

// 5. Wikipedia Unusual Articles
const FALLBACK_UNUSUAL_ARTICLES = [
    {
        title: 'Null Island',
        url: 'https://en.wikipedia.org/wiki/Null_Island',
        note: 'Pulau fiktif di titik koordinat 0°N 0°W Teluk Guinea yang sering muncul akibat kesalahan geocoding.'
    },
    {
        title: 'List of animals awarded human credentials',
        url: 'https://en.wikipedia.org/wiki/List_of_animals_awarded_human_credentials',
        note: 'Daftar hewan yang secara resmi pernah mendapat ijazah, pangkat militer, atau gelar akademik.'
    },
    {
        title: 'Year 2038 problem',
        url: 'https://en.wikipedia.org/wiki/Year_2038_problem',
        note: 'Masalah overflow waktu Unix 32-bit pada 19 Januari 2038.'
    }
];

export function parseWikipediaUnusualHtml(html = '') {
    const entries = [];
    const seen = new Set();
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let m;
    while ((m = rowRegex.exec(String(html))) !== null) {
        const rowHtml = m[1];
        const linkMatch = rowHtml.match(/<a[^>]+href="(\/wiki\/[^":#]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!linkMatch) continue;
        const href = linkMatch[1];
        if (href.startsWith('/wiki/Wikipedia:') || href.startsWith('/wiki/File:') || href.startsWith('/wiki/Special:')) continue;
        const title = stripHtml(linkMatch[2]);
        if (!title || title.length < 2 || seen.has(title)) continue;
        const cells = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripHtml(c[1]));
        const note = cells.slice(1).find((txt) => txt.length > 20) || '';
        seen.add(title);
        entries.push({
            title,
            url: `https://en.wikipedia.org${href}`,
            note
        });
    }
    return entries;
}

export async function getRandomUnusualArticle() {
    const cacheKey = 'wiki:unusual';
    let list = getCached(cacheKey);
    let source = 'Wikipedia:Unusual_articles';

    if (!list) {
        try {
            const html = await fetchText('https://en.wikipedia.org/wiki/Wikipedia:Unusual_articles');
            const parsed = parseWikipediaUnusualHtml(html);
            if (parsed.length >= 20) {
                list = setCached(cacheKey, parsed, 12 * 60 * 60 * 1000);
            }
        } catch (_) {}
    }

    if (!list || list.length === 0) {
        list = FALLBACK_UNUSUAL_ARTICLES;
        source = 'Wikipedia:Unusual_articles (fallback)';
    }

    const picked = pickRandom(list);
    let summary = picked.note || '';
    let thumbnail = null;

    try {
        const slug = encodeURIComponent(picked.title.replace(/ /g, '_'));
        const rest = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, { timeoutMs: 8000 });
        if (rest?.extract) summary = rest.extract;
        if (rest?.thumbnail?.source) thumbnail = rest.thumbnail.source;
    } catch (_) {}

    return {
        title: picked.title,
        url: picked.url,
        summary: summary || 'Artikel unik dari koleksi Wikipedia Unusual Articles.',
        thumbnail,
        totalPool: list.length,
        source
    };
}

// 6. FutureMe Public Letters
const FALLBACK_FUTUREME_LETTERS = [
    {
        title: 'Dear Future Me',
        timeframe: '5 tahun ke depan',
        body: 'Semoga kamu masih ingat alasan kenapa dulu memulai semuanya dari nol, dan tidak lupa beristirahat saat lelah.'
    },
    {
        title: 'Catatan untuk Diri Sendiri',
        timeframe: '1 tahun ke depan',
        body: 'Kalau hari ini terasa berat, ingat bahwa setahun lalu kamu juga pernah mengira tidak akan sanggup melewati masalah kemarin.'
    }
];

export function parseFutureMeHtml(html = '') {
    const letters = [];
    const seen = new Set();
    const cardRegex = /<(?:article|div)[^>]*class="[^"]*(?:letter|public-letter|card)[^"]*"[^>]*>([\s\S]{40,2500}?)<\/(?:article|div)>/gi;
    let m;
    while ((m = cardRegex.exec(String(html))) !== null) {
        const block = m[1];
        const paragraphs = [...block.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
            .map((p) => stripHtml(p[1]))
            .filter((t) => t.length >= 30);
        if (!paragraphs.length) continue;
        const body = paragraphs.join('\n\n').slice(0, 900);
        const key = body.slice(0, 80).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const heading = block.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
        const title = heading ? stripHtml(heading[1]) : 'Dear FutureMe';
        const timeMatch = block.match(/(\d+\s+(?:year|years|month|months|tahun|bulan)[^<]{0,25})/i);
        letters.push({
            title: title || 'Dear FutureMe',
            timeframe: timeMatch ? stripHtml(timeMatch[1]) : 'Surat Publik FutureMe',
            body
        });
    }
    return letters;
}

export async function getRandomFutureMeLetter() {
    const cacheKey = 'futureme:public';
    let list = getCached(cacheKey);
    let source = 'futureme.org/letters/public';

    if (!list) {
        try {
            const html = await fetchText('https://www.futureme.org/letters/public');
            const parsed = parseFutureMeHtml(html);
            if (parsed.length >= 3) {
                list = setCached(cacheKey, parsed, 2 * 60 * 60 * 1000);
            }
        } catch (_) {}
    }

    if (!list || list.length === 0) {
        list = FALLBACK_FUTUREME_LETTERS;
        source = 'futureme.org (fallback)';
    }

    return { ...pickRandom(list), source };
}

// 7. Always Judge a Book by Its Cover
const FALLBACK_WEIRD_BOOKS = [
    {
        title: 'How to Survive a Garden Gnome Attack',
        description: 'Panduan serius tentang cara mendeteksi dan menghadapi serangan kurcaci taman di halaman rumah.',
        coverUrl: null
    },
    {
        title: 'Toilet Paper Origami',
        description: 'Seni melipat ujung tisu toilet menjadi bentuk angsa, kipas, dan bunga layaknya hotel bintang lima.',
        coverUrl: null
    },
    {
        title: 'Eating People Is Wrong',
        description: 'Kumpulan esai akademis dengan judul yang sangat meyakinkan tentang etika dan filsafat.',
        coverUrl: null
    }
];

export function parseJudgeBookHtml(html = '') {
    const books = [];
    const seen = new Set();
    const itemRegex = /<(?:div|article|section|li)[^>]*>([\s\S]{30,1800}?)<\/(?:div|article|section|li)>/gi;
    let m;
    while ((m = itemRegex.exec(String(html))) !== null) {
        const block = m[1];
        const titleMatch = block.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
        if (!titleMatch) continue;
        const title = stripHtml(titleMatch[1]);
        if (!title || title.length < 3 || title.length > 140 || seen.has(title)) continue;
        const imgMatch = block.match(/<img[^>]+src="([^"]+)"/i);
        const pMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
        let coverUrl = imgMatch ? decodeHtmlEntities(imgMatch[1]) : null;
        if (coverUrl && coverUrl.startsWith('/')) {
            coverUrl = `https://www.alwaysjudgeabookbyitscover.com${coverUrl}`;
        }
        seen.add(title);
        books.push({
            title,
            description: pMatch ? stripHtml(pMatch[1]) : 'Buku nyata dengan judul paling nyeleneh.',
            coverUrl: coverUrl && /^https?:\/\//i.test(coverUrl) ? coverUrl : null
        });
    }
    return books;
}

export async function getRandomWeirdBook() {
    const cacheKey = 'judgebook:list';
    let list = getCached(cacheKey);
    let source = 'alwaysjudgeabookbyitscover.com';

    if (!list) {
        try {
            const html = await fetchText('https://www.alwaysjudgeabookbyitscover.com/');
            const parsed = parseJudgeBookHtml(html);
            if (parsed.length >= 4) {
                list = setCached(cacheKey, parsed, 12 * 60 * 60 * 1000);
            }
        } catch (_) {}
    }

    if (!list || list.length === 0) {
        list = FALLBACK_WEIRD_BOOKS;
        source = 'alwaysjudgeabookbyitscover.com (fallback)';
    }

    return { ...pickRandom(list), source };
}

// 8. NASA Astronomy Picture of the Day (APOD)
export function parseApodHtml(html = '') {
    const raw = String(html);
    const titleMatch = raw.match(/<center>[\s\S]*?<b>\s*([^<]{3,160}?)\s*<\/b>/i);
    const imgMatch = raw.match(/<img[^>]+src="(image\/[^"]+)"/i);
    const hdMatch = raw.match(/<a[^>]+href="(image\/[^"]+)"/i);
    const expMatch = raw.match(/<b>\s*Explanation:\s*<\/b>([\s\S]*?)<p>\s*<center>/i);

    const title = titleMatch ? stripHtml(titleMatch[1]) : 'Astronomy Picture of the Day';
    const imagePath = hdMatch?.[1] || imgMatch?.[1] || '';
    const url = imagePath ? `https://apod.nasa.gov/apod/${imagePath.replace(/^\/+/, '')}` : '';
    const explanation = expMatch ? stripHtml(expMatch[1]) : '';

    if (!title && !url && !explanation) return null;
    return {
        title,
        url,
        hdurl: url,
        mediaType: url ? 'image' : 'other',
        explanation,
        date: new Date().toISOString().slice(0, 10),
        copyright: 'NASA APOD'
    };
}

export async function getNasaApod(dateQuery = '') {
    const clean = String(dateQuery || '').trim();
    const isDate = /^\d{4}-\d{2}-\d{2}$/.test(clean);
    const cacheKey = isDate ? `apod:${clean}` : 'apod:today';
    const cached = getCached(cacheKey);
    if (cached) return cached;

    const apiKey = process.env.NASA_API_KEY || 'DEMO_KEY';
    try {
        const qs = new URLSearchParams({ api_key: apiKey });
        if (isDate) qs.set('date', clean);
        const data = await fetchJson(`https://api.nasa.gov/planetary/apod?${qs.toString()}`);
        if (data?.title) {
            return setCached(cacheKey, {
                title: data.title,
                date: data.date || '',
                explanation: data.explanation || '',
                url: data.url || '',
                hdurl: data.hdurl || data.url || '',
                mediaType: data.media_type || 'image',
                copyright: data.copyright ? String(data.copyright).trim() : 'Public Domain / NASA',
                source: 'api.nasa.gov/planetary/apod'
            }, 60 * 60 * 1000);
        }
    } catch (_) {}

    const html = await fetchText('https://apod.nasa.gov/apod/astropix.html');
    const parsed = parseApodHtml(html);
    if (!parsed) throw new Error('Gagal mengambil data NASA APOD.');
    return setCached(cacheKey, { ...parsed, source: 'apod.nasa.gov/apod/astropix.html' }, 60 * 60 * 1000);
}
