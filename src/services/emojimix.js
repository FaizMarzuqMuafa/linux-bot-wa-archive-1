const EMOJI_KITCHEN_DATES = [
    '20260128',
    '20250501',
    '20250115',
    '20240905',
    '20240530',
    '20240206',
    '20231113',
    '20230803',
    '20230418',
    '20230301',
    '20230127',
    '20221101',
    '20220823',
    '20220815',
    '20220614',
    '20220506',
    '20220406',
    '20220203',
    '20220110',
    '20211115',
    '20210831',
    '20210521',
    '20210218',
    '20201001'
];

const graphemeSegmenter = typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter('en', { granularity: 'grapheme' })
    : null;

function splitGraphemes(text) {
    const str = String(text || '').trim();
    if (!str) return [];
    if (graphemeSegmenter) {
        return Array.from(graphemeSegmenter.segment(str), (s) => s.segment);
    }
    return Array.from(str);
}

function isEmojiGrapheme(seg) {
    return /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u.test(seg);
}

function parseTwoEmojis(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return { emoji1: null, emoji2: null };

    for (const sep of ['+', '|']) {
        if (trimmed.includes(sep)) {
            const parts = trimmed.split(sep).map((s) => s.trim()).filter(Boolean);
            if (parts.length >= 2) {
                return { emoji1: parts[0], emoji2: parts[1] };
            }
        }
    }

    if (/\s+/.test(trimmed)) {
        const parts = trimmed.split(/\s+/).map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
            return { emoji1: parts[0], emoji2: parts[1] };
        }
    }

    const emojis = splitGraphemes(trimmed).filter(isEmojiGrapheme);
    if (emojis.length >= 2) {
        return { emoji1: emojis[0], emoji2: emojis[1] };
    }

    return { emoji1: null, emoji2: null };
}

function emojiToCodepointHex(emoji, { stripFe0f = true } = {}) {
    const codepoints = [];
    for (const ch of String(emoji || '').trim()) {
        const cp = ch.codePointAt(0);
        if (!cp) continue;
        if (stripFe0f && cp === 0xfe0f) continue;
        codepoints.push('u' + cp.toString(16).toLowerCase());
    }
    return codepoints.join('-');
}

function buildGstaticCandidateUrls(emoji1, emoji2) {
    const variants1 = [...new Set([
        emojiToCodepointHex(emoji1, { stripFe0f: true }),
        emojiToCodepointHex(emoji1, { stripFe0f: false })
    ].filter(Boolean))];
    const variants2 = [...new Set([
        emojiToCodepointHex(emoji2, { stripFe0f: true }),
        emojiToCodepointHex(emoji2, { stripFe0f: false })
    ].filter(Boolean))];

    const urls = [];
    const seen = new Set();
    for (const date of EMOJI_KITCHEN_DATES) {
        for (const a of variants1) {
            for (const b of variants2) {
                for (const [left, right] of [[a, b], [b, a]]) {
                    const url = `https://www.gstatic.com/android/keyboard/emojikitchen/${date}/${left}/${left}_${right}.png`;
                    if (!seen.has(url)) {
                        seen.add(url);
                        urls.push(url);
                    }
                }
            }
        }
    }
    return urls;
}

async function lookupViaEmojiMixer(emoji1, emoji2) {
    try {
        const mod = await import('emoji-mixer');
        const getEmojiMixUrl = mod.default ?? mod.getEmojiMixUrl ?? mod;
        if (typeof getEmojiMixUrl !== 'function') return null;
        const url = getEmojiMixUrl(emoji1, emoji2) || getEmojiMixUrl(emoji2, emoji1);
        return typeof url === 'string' && url.startsWith('http') ? url : null;
    } catch (_) {
        return null;
    }
}

async function probeFirstValidUrl(urls, axiosClient, batchSize = 16) {
    for (let i = 0; i < urls.length; i += batchSize) {
        const batch = urls.slice(i, i + batchSize);
        try {
            const found = await Promise.any(
                batch.map(async (url) => {
                    const res = await axiosClient.head(url, { timeout: 4500 });
                    if (res && res.status >= 200 && res.status < 300) return url;
                    throw new Error('Not found');
                })
            );
            if (found) return found;
        } catch (_) {}
    }
    return null;
}

async function resolveEmojiMixImage(emoji1, emoji2, axiosClient) {
    let targetUrl = await lookupViaEmojiMixer(emoji1, emoji2);
    let source = 'emoji-mixer';

    if (!targetUrl) {
        const candidates = buildGstaticCandidateUrls(emoji1, emoji2);
        targetUrl = await probeFirstValidUrl(candidates, axiosClient);
        source = 'gstatic-probe';
    }

    if (!targetUrl) {
        throw new Error(`Kombinasi ${emoji1} + ${emoji2} tidak tersedia di Google Emoji Kitchen.`);
    }

    const res = await axiosClient.get(targetUrl, {
        responseType: 'arraybuffer',
        timeout: 20000
    });
    const buffer = Buffer.from(res.data);
    if (!buffer || buffer.length < 100) {
        throw new Error('File PNG Emoji Kitchen kosong atau rusak.');
    }
    return { buffer, url: targetUrl, source };
}

export {
    EMOJI_KITCHEN_DATES,
    parseTwoEmojis,
    emojiToCodepointHex,
    buildGstaticCandidateUrls,
    lookupViaEmojiMixer,
    resolveEmojiMixImage
};

export default {
    EMOJI_KITCHEN_DATES,
    parseTwoEmojis,
    emojiToCodepointHex,
    buildGstaticCandidateUrls,
    lookupViaEmojiMixer,
    resolveEmojiMixImage
};
