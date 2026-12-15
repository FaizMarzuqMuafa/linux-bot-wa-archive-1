import path from 'node:path';
import { convertToOpusVn } from '../../../services/channel-sender.js';

const DEFAULT_MAX_STATUS_MB = 100;
const DEFAULT_STATUS_BG = '#111827';
const MAX_STATUS_RECIPIENTS = 1000;

function getMaxStatusMB() {
    const raw = Number(global.statusMaxMB || process.env.UPSTATUS_MAX_MB || DEFAULT_MAX_STATUS_MB);
    return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_STATUS_MB;
}

function normalizeUserJid(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    if (str.endsWith('@g.us') || str.endsWith('@newsletter') || str === 'status@broadcast') return '';
    if (str.endsWith('@lid')) {
        const lidUser = str.split('@')[0].split(':')[0].trim();
        return lidUser ? `${lidUser}@lid` : '';
    }
    if (str.includes('@') && !str.endsWith('@s.whatsapp.net')) return '';
    const digits = str.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    return digits.length >= 6 ? `${digits}@s.whatsapp.net` : '';
}

function resolveKnownPhoneJid(raw) {
    if (raw && typeof raw === 'object') {
        const candidates = [raw.phoneNumber, raw.jid, raw.id, raw.lid];
        for (const cand of candidates) {
            const resolved = resolveKnownPhoneJid(cand);
            if (resolved) return resolved;
        }
        return '';
    }
    const jid = normalizeUserJid(raw);
    if (!jid) return '';
    if (jid.endsWith('@s.whatsapp.net')) {
        const d = jid.split('@')[0].replace(/[^0-9]/g, '');
        return (d.length >= 8 && d.length <= 14 && !d.startsWith('0')) ? `${d}@s.whatsapp.net` : '';
    }
    if (jid.endsWith('@lid')) {
        const lidDigits = jid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        const mapped = lidDigits ? global.lidMap?.[lidDigits] : '';
        if (mapped) {
            const clean = String(mapped).replace(/[^0-9]/g, '');
            if (clean.length >= 8 && clean.length <= 14 && !clean.startsWith('0')) return `${clean}@s.whatsapp.net`;
        }
    }
    return '';
}

function collectStatusJidList(sock, groupMetadata = null, m = null) {
    const set = new Set();
    const addPhone = (val) => {
        if (set.size >= MAX_STATUS_RECIPIENTS) return;
        const jid = resolveKnownPhoneJid(val);
        if (jid && jid.endsWith('@s.whatsapp.net')) set.add(jid);
    };

    // Bot sendiri & pengirim perintah wajib ada di urutan awal
    addPhone(sock?.user?.id);
    addPhone(sock?.user?.lid);
    addPhone(m?.sender);
    addPhone(m?.senderAlt);
    addPhone(global.owner);

    if (Array.isArray(global.owner)) {
        for (const o of global.owner) addPhone(o);
    }

    const contacts = sock?.store?.contacts || global.store?.contacts;
    if (contacts && typeof contacts === 'object') {
        if (contacts instanceof Map) {
            for (const [k, v] of contacts.entries()) {
                addPhone(v);
                addPhone(k);
                if (set.size >= MAX_STATUS_RECIPIENTS) break;
            }
        } else {
            for (const [k, v] of Object.entries(contacts)) {
                addPhone(v);
                addPhone(k);
                if (set.size >= MAX_STATUS_RECIPIENTS) break;
            }
        }
    }

    const chats = sock?.store?.chats || global.store?.chats;
    if (chats && typeof chats === 'object') {
        const entries = chats instanceof Map ? chats.keys() : Object.keys(chats);
        for (const key of entries) {
            addPhone(key);
            if (set.size >= MAX_STATUS_RECIPIENTS) break;
        }
    }

    if (global.db?.users && typeof global.db.users === 'object') {
        for (const key of Object.keys(global.db.users)) {
            addPhone(key);
            if (set.size >= MAX_STATUS_RECIPIENTS) break;
        }
    }

    if (global.lidMap && typeof global.lidMap === 'object') {
        for (const pn of Object.values(global.lidMap)) {
            addPhone(pn);
            if (set.size >= MAX_STATUS_RECIPIENTS) break;
        }
    }

    if (global.phoneToLidMap && typeof global.phoneToLidMap === 'object') {
        for (const pn of Object.keys(global.phoneToLidMap)) {
            addPhone(pn);
            if (set.size >= MAX_STATUS_RECIPIENTS) break;
        }
    }

    if (Array.isArray(groupMetadata?.participants)) {
        for (const p of groupMetadata.participants) {
            addPhone(p);
            if (set.size >= MAX_STATUS_RECIPIENTS) break;
        }
    }

    return Array.from(set);
}

// Baileys menandatangani sender key status dengan LID bot (jika ada), jadi seluruh
// penerima juga harus @lid. Daftar PN/campuran membuat status ditolak atau tidak muncul.
async function toStatusAudience(sock, jids) {
    const meLidRaw = sock?.authState?.creds?.me?.lid || sock?.user?.lid;
    if (!meLidRaw) return jids;

    const bare = (jid) => `${String(jid).split('@')[0].split(':')[0]}@lid`;
    const meLid = bare(meLidRaw);
    const mePn = resolveKnownPhoneJid(sock?.user?.id);
    const set = new Set([meLid]);

    for (const jid of jids) {
        if (jid.endsWith('@lid')) { set.add(bare(jid)); continue; }
        if (jid === mePn) continue;
        const lid = await sock?.signalRepository?.lidMapping?.getLIDForPN?.(jid)?.catch(() => null);
        if (lid) set.add(bare(lid));
    }
    return Array.from(set);
}

// Pengaturan "Privasi Status" akun bot, dibaca langsung dari server WhatsApp.
async function fetchStatusPrivacy(sock) {
    const res = await sock.query({
        tag: 'iq',
        attrs: { to: 's.whatsapp.net', type: 'get', xmlns: 'status' },
        content: [{ tag: 'privacy', attrs: {} }]
    });
    const children = (node, tag) => (Array.isArray(node?.content) ? node.content.filter((c) => c.tag === tag) : []);
    const active = children(children(res, 'privacy')[0], 'list').find((l) => l.attrs.default === 'true');
    if (!active || !['contacts', 'blacklist', 'whitelist'].includes(active.attrs.type)) {
        throw new Error('Pengaturan privasi status tidak terbaca.');
    }
    return { type: active.attrs.type, list: children(active, 'user').map((u) => u.attrs.jid) };
}

// Hanya kontak yang DISIMPAN (punya nama dari buku kontak), diambil ulang dari app state.
async function fetchSavedContacts(sock) {
    const saved = new Map();
    const collect = (list) => {
        for (const c of list) {
            if (c?.id && c.name) saved.set(c.id, c);
        }
    };
    sock.ev.on('contacts.upsert', collect);
    try {
        await sock.authState.keys.set({ 'app-state-sync-version': { critical_unblock_low: null } });
        await sock.resyncAppState(['critical_unblock_low'], false);
        await new Promise((resolve) => setTimeout(resolve, 1500));
    } finally {
        sock.ev.off('contacts.upsert', collect);
    }
    return Array.from(saved.values());
}

// Gagal membaca = batal. Tidak pernah jatuh ke daftar penerima yang lebih luas.
async function resolvePrivacyAudience(sock) {
    const privacy = await fetchStatusPrivacy(sock);
    const names = new Map();
    let jids = privacy.list;

    if (privacy.type !== 'whitelist') {
        const contacts = await fetchSavedContacts(sock);
        if (!contacts.length) throw new Error('Daftar kontak tersimpan tidak terbaca.');

        const excluded = new Set();
        for (const jid of privacy.list) {
            const resolved = await toStatusAudience(sock, [jid]);
            if (resolved.length < 2 && !jid.endsWith('@lid')) {
                throw new Error(`Kontak yang dikecualikan tidak bisa dipetakan: ${jid.split('@')[0]}`);
            }
            excluded.add(resolved[resolved.length - 1]);
        }

        jids = [];
        for (const c of contacts) {
            const jid = c.lid || c.id;
            const key = (await toStatusAudience(sock, [jid])).slice(-1)[0];
            if (excluded.has(key)) continue;
            jids.push(jid);
            names.set(jid, c.name);
        }
    }

    const statusJidList = await toStatusAudience(sock, jids.map(normalizeUserJid).filter(Boolean));
    return { type: privacy.type, statusJidList, labels: jids.map((j) => names.get(j) || j.split('@')[0]) };
}

async function sendStatusWithAckCheck(sock, payload, sendOptions) {
    const acks = new Map();
    let resolveAckWait = null;
    let targetMsgId = '';

    const onAck = (node) => {
        const attrs = node?.attrs || {};
        const id = attrs.id;
        if (!id) return;
        if (attrs.from === 'status@broadcast' || id === targetMsgId) {
            acks.set(id, attrs);
            if (targetMsgId && id === targetMsgId && resolveAckWait) {
                resolveAckWait(attrs);
            }
        }
    };

    const ws = sock?.ws;
    const canListenAck = Boolean(ws && typeof ws.on === 'function');
    if (canListenAck) {
        ws.on('CB:ack,class:message', onAck);
        ws.on('CB:ack', onAck);
    }

    try {
        const sent = await sock.sendMessage('status@broadcast', payload, {
            ...sendOptions,
            throwOnError: true
        });
        if (!sent?.key?.id) {
            throw new Error('Server WhatsApp tidak mengembalikan ID pesan status.');
        }

        targetMsgId = sent.key.id;
        if (canListenAck) {
            let ack = acks.get(targetMsgId);
            if (!ack) {
                ack = await new Promise((resolve) => {
                    const timer = setTimeout(() => resolve(acks.get(targetMsgId) || null), 8000);
                    if (typeof timer.unref === 'function') timer.unref();
                    resolveAckWait = (found) => {
                        clearTimeout(timer);
                        resolve(found);
                    };
                });
            }
            if (ack?.error) {
                const code = String(ack.error);
                if (code === '479') {
                    throw new Error('Server WhatsApp menolak status (ack error=479 / smax-invalid). Akun LID atau daftar penerima statusJidList tidak valid/perlu sinkronisasi ulang.');
                }
                throw new Error(`Server WhatsApp menolak status (ack error=${code}).`);
            }
        }
        return sent;
    } finally {
        if (canListenAck) {
            const remove = typeof ws.off === 'function' ? ws.off.bind(ws) : ws.removeListener?.bind(ws);
            if (remove) {
                remove('CB:ack,class:message', onAck);
                remove('CB:ack', onAck);
            }
        }
    }
}

// Mode diagnosa: catat ack server dan receipt dari perangkat untuk satu kiriman status.
async function sendStatusDebug(sock, payload, sendOptions, report) {
    const events = [];
    const onAck = (node) => events.push(['ack', node?.attrs || {}]);
    const onReceipt = (node) => events.push(['receipt', node?.attrs || {}]);
    sock.ws.on('CB:ack', onAck);
    sock.ws.on('CB:receipt', onReceipt);

    const me = sock.authState?.creds?.me || {};
    const lines = [
        `me.id: ${me.id || '-'}`,
        `me.lid: ${me.lid || '-'}`,
        `platform: ${sock.authState?.creds?.platform || '-'}`
    ];
    let id = '';
    try {
        const audience = await toStatusAudience(sock, sendOptions.statusJidList || []);
        lines.push(`audience: ${audience.join(', ')}`);
        const devices = await sock.getUSyncDevices(audience, false, false);
        lines.push(`devices: ${devices.map((d) => d.jid).join(', ') || 'KOSONG'}`);

        const sent = await sendStatusSmart(sock, payload, sendOptions);
        id = sent.key.id;
        await new Promise((resolve) => setTimeout(resolve, 15000));
    } catch (err) {
        lines.push(`error: ${err?.message || err}`);
    } finally {
        sock.ws.off('CB:ack', onAck);
        sock.ws.off('CB:receipt', onReceipt);
    }

    const mine = events.filter(([, a]) => id && a.id === id);
    for (const [kind, a] of mine) {
        lines.push(`${kind}: from=${a.from || '-'} participant=${a.participant || '-'} type=${a.type || '-'} error=${a.error || '-'}`);
    }
    if (!mine.length) lines.push('tidak ada ack/receipt untuk ID ini');
    console.log('[upstatus debug]\n' + lines.join('\n'));
    return report(`id: ${id || '-'}\n${lines.join('\n')}`);
}

async function sendStatusSmart(sock, payload, sendOptions) {
    const statusJidList = await toStatusAudience(sock, sendOptions.statusJidList || []);
    const sent = await sendStatusWithAckCheck(sock, payload, { ...sendOptions, statusJidList });
    sent._usedAudienceCount = statusJidList.length;
    return sent;
}

function detectStatusMediaKind(src, fallbackMime = '') {
    const srcType = String(src?.type || '').toLowerCase();
    const mime = String(src?.mime || fallbackMime || '').toLowerCase();
    const fileName = String(src?.msg?.fileName || '').toLowerCase();
    const ext = path.extname(fileName);

    if (srcType.includes('audio') || /^audio\//i.test(mime) || ['.mp3', '.ogg', '.oga', '.opus', '.m4a', '.wav', '.aac', '.flac'].includes(ext)) {
        return { kind: 'audio', mimetype: mime || 'audio/mpeg', isDocumentOriginal: srcType.includes('document') };
    }
    if (srcType.includes('video') || /^video\//i.test(mime) || ['.mp4', '.mov', '.mkv', '.webm', '.avi', '.3gp'].includes(ext)) {
        return { kind: 'video', mimetype: mime || 'video/mp4', isDocumentOriginal: srcType.includes('document') };
    }
    if (srcType.includes('image') || /^image\//i.test(mime) || ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) {
        return { kind: 'image', mimetype: mime || 'image/jpeg', isDocumentOriginal: srcType.includes('document') };
    }
    return null;
}

// Laporan upload dengan tombol, supaya ID tidak perlu disalin manual.
async function replyWithStatusButtons({ sock, m, Reply }, report, id, pfx) {
    try {
        return await sock.sendMessage(m.chat, {
            text: report,
            footer: 'Status hilang otomatis dalam 24 jam',
            interactiveButtons: [
                {
                    name: 'cta_copy',
                    buttonParamsJson: JSON.stringify({ display_text: '📋 Salin ID', copy_code: id })
                }
            ]
        }, { quoted: m });
    } catch (_) {
        return Reply(report);
    }
}

function formatMB(bytes) {
    return `${(Number(bytes || 0) / (1024 * 1024)).toFixed(2)} MB`;
}

export {
    getMaxStatusMB,
    normalizeUserJid,
    resolveKnownPhoneJid,
    collectStatusJidList,
    detectStatusMediaKind
};

export default {
    name: 'upstatus',
    category: 'owner',
    commands: ['upstatus', 'uploadstatus', 'upstts'],
    permissions: { owner: true },

    async execute(ctx) {
        const { sock, m, text, mime, isCreator, Reply, prefixMgr, usedPrefix, groupMetadata } = ctx;
        const pfx = prefixMgr ? prefixMgr.getDisplayPrefix(global.db?.settings) : (usedPrefix || '.');

        if (!isCreator) return Reply(global.mess.owner);

        const maxMB = getMaxStatusMB();
        const maxBytes = maxMB * 1024 * 1024;
        const isDebug = /^debug\b/i.test(String(text || '').trim());
        const rawText = String(text || '').trim().replace(/^debug\b\s*/i, '');
        const lowerTokens = rawText.toLowerCase().split(/\s+/).filter(Boolean);
        const forceGif = lowerTokens.includes('gif');

        const src = (m.quoted && (m.quoted.isMedia || /image|video|audio|document|ptv/i.test(String(m.quoted.type || m.quoted.mime || ''))))
            ? m.quoted
            : (m.isMedia ? m : null);

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        // .upstatus hapus <ID...> (atau reply laporan "STATUS TERUNGGAH") = tarik status.
        if (/^hapus\b/i.test(rawText)) {
            const ids = [...new Set(`${rawText} ${m.quoted?.text || m.quoted?.body || ''}`.match(/\b3EB0[0-9A-F]{10,}\b/gi) || [])];
            if (!ids.length) return Reply(`Ketik \`${pfx}upstatus hapus <ID>\` atau reply laporan status dengan \`${pfx}upstatus hapus\`.`);

            // Penarikan dikirim seluas mungkin, karena uji coba lama memakai daftar penerima yang lebar.
            const wide = collectStatusJidList(sock, groupMetadata, m);
            const current = await resolvePrivacyAudience(sock).then((r) => r.statusJidList).catch(() => []);
            const statusJidList = [...new Set([...current, ...(await toStatusAudience(sock, wide))])];

            const results = [];
            for (const id of ids) {
                try {
                    await sock.sendMessage('status@broadcast', {
                        delete: { remoteJid: 'status@broadcast', fromMe: true, id: id.toUpperCase() }
                    }, { statusJidList });
                    results.push(`${id}: perintah hapus terkirim`);
                } catch (err) {
                    results.push(`${id}: gagal (${err?.message || err})`);
                }
            }
            return Reply(results.join('\n'));
        }

        let audience;
        try {
            audience = await resolvePrivacyAudience(sock);
        } catch (err) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Status dibatalkan, privasi tidak bisa dipastikan: ${err?.message || err}`);
        }
        const { statusJidList } = audience;

        // .upstatus cek = hanya lihat siapa penerimanya, tidak mengunggah apa pun.
        if (/^cek$/i.test(rawText)) {
            const mode = { contacts: 'Kontak saya', blacklist: 'Kontak saya kecuali...', whitelist: 'Hanya bagikan dengan...' }[audience.type];
            return Reply(
                `*Privasi status:* ${mode}\n*Penerima:* ${audience.labels.length} kontak\n\n` +
                audience.labels.slice(0, 100).join('\n') +
                (audience.labels.length > 100 ? `\n...dan ${audience.labels.length - 100} lainnya` : '')
            );
        }

        // Status Teks jika tidak ada media
        if (!src) {
            const statusText = rawText || m.quoted?.text || m.quoted?.body || '';
            if (!statusText) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(
                    `\`📢 UPLOAD STATUS WHATSAPP\`\n\n` +
                    `> ◦ *Foto / Video (Resolusi Asli):* Kirim media atau Dokumen, lalu reply \`${pfx}upstatus [caption]\`\n` +
                    `> ◦ *Audio / VN:* Reply audio/VN lalu ketik \`${pfx}upstatus\`\n` +
                    `> ◦ *Teks:* \`${pfx}upstatus <isi status>\`\n` +
                    `> ◦ *Batas Ukuran:* Maksimal \`${maxMB} MB\``
                );
            }
            if (isDebug) {
                return sendStatusDebug(sock, { text: statusText }, {
                    statusJidList,
                    broadcast: true,
                    backgroundColor: DEFAULT_STATUS_BG,
                    font: 1
                }, Reply);
            }
            try {
                const sent = await sendStatusSmart(sock, {
                    text: statusText,
                    backgroundColor: DEFAULT_STATUS_BG,
                    font: 1
                }, {
                    statusJidList,
                    broadcast: true,
                    backgroundColor: DEFAULT_STATUS_BG,
                    font: 1
                });
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
                return replyWithStatusButtons(ctx,
                    `\`✅ STATUS TEKS TERUNGGAH\`\n` +
                    `> ◦ *ID Pesan :* \`${sent.key.id}\`\n` +
                    `> ◦ *Target Penerima :* ${sent._usedAudienceCount ?? statusJidList.length} kontak\n` +
                    `> ◦ *Isi :* ${statusText.slice(0, 120)}`,
                    sent.key.id, pfx
                );
            } catch (err) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Gagal upload status teks: ${err?.message || err}`);
            }
        }

        const detected = detectStatusMediaKind(src, mime);
        if (!detected) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply('❌ Tipe file tidak didukung untuk Status WhatsApp. Gunakan foto, video, atau audio (termasuk format dokumen).');
        }

        const declaredLength = Number(src?.msg?.fileLength?.low ?? src?.msg?.fileLength ?? 0);
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Ukuran file terlalu besar (${formatMB(declaredLength)}). Batas maksimal upload status saat ini adalah ${maxMB} MB.`);
        }

        let mediaBuf;
        try {
            mediaBuf = typeof src.download === 'function' ? await src.download() : await sock.downloadMediaMessage(src);
            if (!Buffer.isBuffer(mediaBuf) || mediaBuf.length === 0) throw new Error('Media kosong.');
        } catch (dlErr) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengunduh media: ${dlErr?.message || dlErr}`);
        }

        if (mediaBuf.length > maxBytes) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Ukuran file (${formatMB(mediaBuf.length)}) melebihi batas maksimal ${maxMB} MB.`);
        }

        const caption = rawText.replace(/^(gif|vn|ptt)\b/i, '').trim() || (src !== m ? (src.msg?.caption || '') : '');
        let payload;
        const sendOptions = {
            statusJidList,
            broadcast: true
        };

        if (detected.kind === 'image') {
            payload = {
                image: mediaBuf,
                mimetype: detected.mimetype,
                ...(caption ? { caption } : {})
            };
        } else if (detected.kind === 'video') {
            const isGif = forceGif || Boolean(src?.msg?.gifPlayback);
            payload = {
                video: mediaBuf,
                mimetype: detected.mimetype,
                ...(isGif ? { gifPlayback: true } : {}),
                ...(caption ? { caption } : {})
            };
        } else {
            // WhatsApp Status hanya merender Voice Status (OGG Opus + ptt:true + backgroundColor + waveform)
            const extHint = path.extname(String(src?.msg?.fileName || '')).replace(/^\./, '') || 'mp3';
            const converted = await convertToOpusVn(mediaBuf, extHint);
            if (!converted.ptt) {
                await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
                return Reply(`❌ Gagal konversi audio ke voice status: ${converted.conversionError}`);
            }

            payload = {
                audio: converted.buffer,
                mimetype: converted.mimetype,
                ptt: true,
                seconds: converted.seconds,
                waveform: converted.waveform
            };
            sendOptions.backgroundColor = DEFAULT_STATUS_BG;
        }

        try {
            await Reply(`⏳ Mengunggah *${detected.kind.toUpperCase()}* (${formatMB(mediaBuf.length)}) ke Status WhatsApp...`);
            const sent = await sendStatusSmart(sock, payload, sendOptions);
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            return replyWithStatusButtons(ctx,
                `\`✅ STATUS TERUNGGAH\`\n` +
                `> ◦ *ID Pesan :* \`${sent.key.id}\`\n` +
                `> ◦ *Tipe :* ${detected.kind.toUpperCase()}${detected.isDocumentOriginal ? ' (Dokumen / Resolusi Asli)' : ''}\n` +
                `> ◦ *Ukuran :* ${formatMB(mediaBuf.length)}\n` +
                `> ◦ *Target Penerima :* ${sent._usedAudienceCount ?? statusJidList.length} kontak` +
                (caption ? `\n> ◦ *Caption :* ${caption.slice(0, 120)}` : ''),
                sent.key.id, pfx
            );
        } catch (err) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal upload status ${detected.kind}: ${err?.message || err}`);
        }
    }
};
