const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', bull: '•' };

function decode(text) {
    return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code) => {
        if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all;
        const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return n <= 0x10ffff ? String.fromCodePoint(n) : all;
    });
}

function metaTag(html, property) {
    const tag = html.match(new RegExp(`<meta[^>]*property=["']${property}["'][^>]*>`, 'i'))?.[0];
    return decode(tag?.match(/content=(["'])([\s\S]*?)\1/i)?.[2] || '').trim();
}

export function parseChannelPage(html) {
    const name = metaTag(html, 'og:title');
    const info = metaTag(html, 'og:description').match(/^Channel\s*•\s*([\d.,]+\s*[KMB]?)\s+followers?(?:\s*•\s*([\s\S]*))?$/i);
    if (!name || !info) return null;
    return { name, subsText: info[1].trim(), desc: (info[2] || '').trim() };
}

export async function fetchChannelPage(inviteCode, timeoutMs = 2500) {
    const res = await fetch(`https://whatsapp.com/channel/${encodeURIComponent(inviteCode)}?lang=en`, {
        headers: { 'user-agent': 'WhatsApp/2.23', 'accept-language': 'en' },
        signal: AbortSignal.timeout(timeoutMs)
    });
    return res.ok ? parseChannelPage(await res.text()) : null;
}
