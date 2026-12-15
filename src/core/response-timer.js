// Menambahkan "Selesai dalam MM menit SS detik" ke respon akhir sebuah command (sekali per command).
import { AsyncLocalStorage } from 'node:async_hooks';

const als = new AsyncLocalStorage();
const received = new Map();

function markReceived(id) {
    if (!id) return;
    received.set(id, Date.now());
    if (received.size > 2000) received.delete(received.keys().next().value);
}

function formatDuration(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const p = (n) => String(n).padStart(2, '0');
    return `Selesai dalam ${p(Math.floor(s / 60))} menit ${p(s % 60)} detik`;
}

function normalizeJid(jid) {
    const s = String(jid || '');
    const phone = s.endsWith('@lid') && global.lidMap?.[s.split('@')[0].split(':')[0]];
    return phone ? `${phone}@s.whatsapp.net` : s;
}

function unwrap(msg) {
    let m = msg;
    for (let i = 0; i < 4 && m; i++) {
        const inner = m.ephemeralMessage?.message || m.documentWithCaptionMessage?.message;
        if (!inner) break;
        m = inner;
    }
    return m || {};
}

// Dipanggil oleh transport setiap kali sebuah pesan benar-benar terkirim.
function recordOutgoing(jid, key, message, content) {
    const store = als.getStore();
    if (!store || store.done || normalizeJid(jid) !== normalizeJid(store.chat)) return;
    const msg = unwrap(message);
    if (content?.react || content?.delete || msg.reactionMessage) return;
    const editId = content?.edit?.id || msg.protocolMessage?.key?.id;
    if (editId) {
        const old = store.sent.get(editId);
        const text = content?.text ?? content?.caption;
        if (old && typeof text === 'string') old.editedText = text;
        return;
    }
    if (msg.protocolMessage || !key?.id) return;
    store.sent.set(key.id, { key, msg, editedText: store.sent.get(key.id)?.editedText });
}

function describe(rec) {
    const { msg, editedText } = rec;
    if (msg.conversation !== undefined || msg.extendedTextMessage) {
        return { type: 'text', text: editedText ?? msg.conversation ?? msg.extendedTextMessage.text ?? '' };
    }
    for (const field of ['imageMessage', 'videoMessage', 'documentMessage']) {
        if (msg[field] && !msg[field].viewOnce) {
            return { type: 'media', field, text: editedText ?? msg[field].caption ?? '' };
        }
    }
    if (msg.stickerMessage || msg.audioMessage || msg.ptvMessage) return { type: 'silent', text: '' };
    return { type: 'other', text: '' };
}

function isLoading(text) {
    const t = String(text || '').trim();
    if (!t) return false;
    if (t === String(global.mess?.wait || '').trim()) return true;
    return t.length < 200 && /^(⏳|⌛|🔎|[_*\s]*(sedang|mohon tunggu|tunggu sebentar|memproses))/i.test(t);
}

function pickTarget(records) {
    const list = records.map((r) => ({ ...r, ...describe(r) })).filter((r) => !isLoading(r.text));
    if (!list.length) return { action: 'none' };
    const last = (fn) => [...list].reverse().find(fn);
    const target = last((r) => (r.type === 'text' || r.type === 'media') && r.text)
        // dokumen tanpa caption tidak ditambahi caption
        || last((r) => r.type === 'media' && r.field !== 'documentMessage');
    if (target) return { action: 'edit', target };
    if (list.length === 1 && list[0].type === 'silent') return { action: 'none' };
    return { action: 'followup' };
}

async function applyFooter(sock, jid, records, footer) {
    const { action, target } = pickTarget(records);
    if (action === 'none') return action;
    if (action === 'edit') {
        const text = target.text ? `${target.text}\n\n${footer}` : footer;
        try {
            if (target.type === 'text') {
                const mentions = target.msg.extendedTextMessage?.contextInfo?.mentionedJid || [];
                const sent = await sock.sendMessage(jid, { text, mentions, edit: target.key }, { throwOnError: true });
                if (!sent) throw new Error('edit ditolak');
            } else {
                // Media: ubah caption saja lewat MESSAGE_EDIT, tanpa unggah ulang.
                await sock.relayMessage(jid, {
                    protocolMessage: {
                        key: target.key,
                        type: 14,
                        editedMessage: { [target.field]: { ...target.msg[target.field], caption: text } },
                        timestampMs: Date.now()
                    }
                }, { additionalAttributes: { edit: '1' } });
            }
            return action;
        } catch (_) {}
    }
    await sock.sendMessage(jid, { text: footer });
    return 'followup';
}

async function withResponseTimer({ sock, chat, msgId }, task) {
    if (!sock?.sendMessage || !chat || chat.endsWith('@newsletter') || chat === 'status@broadcast') return task();
    const store = { chat, sent: new Map(), done: false };
    const start = received.get(msgId) || Date.now();
    const result = await als.run(store, task);
    store.done = true;
    if (result?.blockedBy !== 'rate-limit' && result?.blockedBy !== 'spam-signal') {
        await applyFooter(sock, chat, [...store.sent.values()], formatDuration(Date.now() - start)).catch(() => {});
    }
    return result;
}

export { markReceived, formatDuration, recordOutgoing, pickTarget, withResponseTimer };
