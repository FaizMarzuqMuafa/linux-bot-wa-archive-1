const cards = new Map(); // stanzaId -> { map, labels, at }
const TTL = 30 * 60 * 1000;
const MAX = 600;

export function keywords(label) {
    const clean = (s) => String(s || '')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    const paren = (String(label || '').match(/\(([^)]*)\)/) || [])[1];
    const base = clean(String(label || '').replace(/\([^)]*\)/g, ''));
    const out = [];
    if (base) out.push(base, base.split(' ')[0]);
    if (paren && /[a-z]/i.test(paren)) out.push(clean(paren));
    if (base && paren && /[a-z]/i.test(paren)) out.push(`${base} ${clean(paren)}`);
    return [...new Set(out.filter(Boolean))];
}

export function analyze(buttons) {
    const map = {};
    const labels = [];
    let n = 0;

    for (const b of buttons || []) {
        const name = b?.name || '';
        if (name !== 'quick_reply') continue;
        let params;
        try {
            params = typeof b.buttonParamsJson === 'string'
                ? JSON.parse(b.buttonParamsJson)
                : (b.buttonParamsJson || {});
        } catch {
            continue;
        }
        if (!params?.id) continue;
        n += 1;
        const idStr = String(params.id);
        const kws = keywords(params.display_text || '');
        map[String(n)] = idStr;
        labels.push({ n, text: kws[0] || `opsi ${n}`, id: idStr });
        for (const k of kws) {
            if (!(k in map)) map[k] = idStr;
        }
    }
    return { map, labels };
}

export function register(stanzaId, buttons) {
    const { map, labels } = analyze(buttons);
    if (!stanzaId || !labels.length) return labels;
    const now = Date.now();
    for (const [id, v] of cards) {
        if (now - v.at > TTL) cards.delete(id);
    }
    cards.set(stanzaId, { map, labels, at: now });
    while (cards.size > MAX) {
        cards.delete(cards.keys().next().value);
    }
    return labels;
}

function getQuotedId(msg) {
    if (msg?.quoted?.id) return msg.quoted.id;
    const raw = msg?.message;
    const m = raw?.ephemeralMessage?.message || raw?.viewOnceMessage?.message || raw;
    const ctx = m?.extendedTextMessage?.contextInfo || m?.conversation?.contextInfo;
    return ctx?.stanzaId || null;
}

export function resolve(msg, body) {
    const id = getQuotedId(msg);
    if (!id) return null;
    const card = cards.get(id);
    if (!card || Date.now() - card.at > TTL) {
        if (card) cards.delete(id);
        return null;
    }
    const key = String(body || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return key ? (card.map[key] || null) : null;
}

export function hintLine(labels) {
    if (!Array.isArray(labels) || !labels.length) return '';
    return `\n\n◈ _Tombol tidak merespons? Balas pesan ini:_ ${labels.slice(0, 5).map((l) => `*${l.n}* ${l.text}`).join(' • ')}`;
}
