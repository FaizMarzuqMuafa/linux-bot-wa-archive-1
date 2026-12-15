import fs from 'node:fs';
import { getChannelMetadata, explainChannelError } from './channel-manager.js';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
let _ffmpegInstaller = null;
try { const m = await import('ffmpeg-static'); const p = m.default || m; if (typeof p === 'string' && p) _ffmpegInstaller = { path: p }; } catch {}
if (!_ffmpegInstaller) { try { const m = await import('@ffmpeg-installer/ffmpeg'); _ffmpegInstaller = m.default || m; } catch {} }

const TMP_DIR = path.join(process.cwd(), 'tmp', 'kirimch');
const DRAFT_TTL_MS = 10 * 60 * 1000;
const drafts = (global._kirimChDrafts = global._kirimChDrafts || new Map());

function ensureTmpDir() {
    if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
}

function resolveAudioMimeType(extHint) {
    const ext = String(extHint || '').toLowerCase().replace(/^\./, '');
    const map = {
        mp3: 'audio/mpeg',
        mpga: 'audio/mpeg',
        ogg: 'audio/ogg',
        oga: 'audio/ogg',
        opus: 'audio/ogg',
        m4a: 'audio/mp4',
        mp4: 'audio/mp4',
        aac: 'audio/aac',
        wav: 'audio/wav',
        flac: 'audio/flac',
        webm: 'audio/webm'
    };
    return map[ext] || 'audio/mpeg';
}

function resolveFfmpegBin() {
    if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
    try {
        const ff = _ffmpegInstaller;
        if (ff && ff.path && fs.existsSync(ff.path)) {
            try { fs.chmodSync(ff.path, 0o755); } catch (_) {}
            return ff.path;
        }
    } catch (_) {}
    return 'ffmpeg';
}

function makeDraftKey(sock, chatId, senderNum) {
    const botKey = 'main';
    return `${botKey}_${chatId}_${String(senderNum || '').replace(/[^0-9]/g, '')}`;
}

function pruneExpiredDrafts() {
    const now = Date.now();
    for (const [k, d] of drafts.entries()) {
        if (now > d.expiresAt) {
            if (d.mediaPath) { try { fs.unlinkSync(d.mediaPath); } catch (_) {} }
            drafts.delete(k);
        }
    }
}

function saveDraft(sock, chatId, senderNum, draftData) {
    pruneExpiredDrafts();
    const key = makeDraftKey(sock, chatId, senderNum);
    const prev = drafts.get(key);
    if (prev?.mediaPath && prev.mediaPath !== draftData.mediaPath) {
        try { fs.unlinkSync(prev.mediaPath); } catch (_) {}
    }
    const entry = {
        ...draftData,
        createdAt: Date.now(),
        expiresAt: Date.now() + DRAFT_TTL_MS
    };
    drafts.set(key, entry);
    return entry;
}

function getDraft(sock, chatId, senderNum) {
    pruneExpiredDrafts();
    return drafts.get(makeDraftKey(sock, chatId, senderNum)) || null;
}

function clearDraft(sock, chatId, senderNum) {
    const key = makeDraftKey(sock, chatId, senderNum);
    const prev = drafts.get(key);
    if (prev?.mediaPath) {
        try { fs.unlinkSync(prev.mediaPath); } catch (_) {}
    }
    drafts.delete(key);
}

function extractChannelTarget(text) {
    const raw = String(text || '');
    const urlMatch = raw.match(/https?:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
    if (urlMatch) {
        return { raw: urlMatch[0], type: 'invite', value: urlMatch[1] };
    }
    const jidMatch = raw.match(/(\d{10,30}@newsletter)/i);
    if (jidMatch) {
        return { raw: jidMatch[1], type: 'jid', value: jidMatch[1] };
    }
    return null;
}

async function resolveChannelMetadata(sock, targetInput) {
    const parsed = typeof targetInput === 'string' ? extractChannelTarget(targetInput) : targetInput;
    if (!parsed) throw new Error('Link saluran WhatsApp tidak valid! Contoh: https://whatsapp.com/channel/0029Vb...');

    const ref = parsed.type === 'invite'
        ? { type: 'invite', code: parsed.value }
        : { type: 'jid', jid: parsed.value };
    let meta;
    try {
        meta = await getChannelMetadata(sock, ref);
    } catch (err) {
        if (ref.type !== 'jid') throw new Error(`Gagal mengambil info Saluran WhatsApp: ${explainChannelError(err)}`);
        meta = { id: ref.jid };
    }

    const roleRaw = String(meta.role || '').toUpperCase();
    const isConfirmedNotAdmin = roleRaw === 'SUBSCRIBER' || roleRaw === 'GUEST';
    const isConfirmedAdmin = roleRaw === 'ADMIN' || roleRaw === 'OWNER';

    return {
        id: meta.id,
        name: meta.name && meta.name !== '-' ? meta.name : 'Saluran WhatsApp',
        subscribers: Number(meta.subs || 0),
        role: roleRaw || 'UNKNOWN',
        isConfirmedAdmin,
        isConfirmedNotAdmin
    };
}

function parseOggOpusDurationSec(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 28) return 0;
    let offset = 0;
    let maxGranule = 0n;
    while (offset + 27 <= buf.length) {
        if (buf[offset] !== 0x4f || buf[offset + 1] !== 0x67 || buf[offset + 2] !== 0x67 || buf[offset + 3] !== 0x53) {
            break;
        }
        const granule = buf.readBigInt64LE(offset + 6);
        if (granule > 0n && granule > maxGranule) maxGranule = granule;
        const segCount = buf[offset + 26];
        if (offset + 27 + segCount > buf.length) break;
        let bodyLen = 0;
        for (let i = 0; i < segCount; i += 1) bodyLen += buf[offset + 27 + i];
        offset += 27 + segCount + bodyLen;
    }
    return maxGranule > 0n ? Number(maxGranule) / 48000 : 0;
}

function parseFfmpegDurationSec(stderr) {
    const m = String(stderr || '').match(/Duration:\s*(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
    if (!m) return 0;
    const base = (Number(m[1]) * 3600) + (Number(m[2]) * 60) + Number(m[3]);
    const frac = m[4] ? Number(`0.${m[4]}`) : 0;
    return base + frac;
}

function buildFallbackWaveform() {
    const out = Buffer.alloc(64);
    for (let i = 0; i < 64; i += 1) {
        out[i] = Math.round(25 + 45 * Math.abs(Math.sin(i * 0.35)));
    }
    return out;
}

async function computeAudioWaveform(filePath, ffBin = resolveFfmpegBin()) {
    const fallback = buildFallbackWaveform();
    try {
        const pcm = await new Promise((resolve, reject) => {
            execFile(
                ffBin,
                ['-v', 'error', '-i', filePath, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'],
                { timeout: 30000, maxBuffer: 16 * 1024 * 1024, encoding: 'buffer' },
                (err, stdout) => (err ? reject(err) : resolve(stdout))
            );
        });
        if (!Buffer.isBuffer(pcm)) return fallback;
        const sampleCount = Math.floor(pcm.length / 2);
        if (sampleCount < 64) return fallback;
        const bars = 64;
        const blockSize = Math.max(1, Math.floor(sampleCount / bars));
        const raw = new Float64Array(bars);
        let peak = 0;
        for (let b = 0; b < bars; b += 1) {
            const start = b * blockSize;
            const end = Math.min(sampleCount, start + blockSize);
            let sum = 0;
            for (let s = start; s < end; s += 1) {
                sum += Math.abs(pcm.readInt16LE(s * 2));
            }
            const avg = sum / Math.max(1, end - start);
            raw[b] = avg;
            if (avg > peak) peak = avg;
        }
        if (peak <= 0) return fallback;
        const out = Buffer.alloc(bars);
        for (let b = 0; b < bars; b += 1) {
            out[b] = Math.min(100, Math.max(5, Math.round((raw[b] / peak) * 100)));
        }
        return out;
    } catch (_) {
        return fallback;
    }
}

async function convertToOpusVn(inputBuffer, extHint = 'mp3') {
    if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
        throw new TypeError('Data audio kosong atau bukan Buffer.');
    }

    ensureTmpDir();
    const id = `chvn_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const safeExt = String(extHint || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
    // Isolated directory + different basenames prevent FFmpeg from receiving the
    // same path for input and output (notably when the source itself is .ogg).
    const workDir = fs.mkdtempSync(path.join(TMP_DIR, `${id}_`));
    const inPath = path.join(workDir, `source.${safeExt}`);
    const outPath = path.join(workDir, 'voice-note-output.ogg');
    fs.writeFileSync(inPath, inputBuffer);

    let stderrSeconds = 0;
    let conversionError = null;
    try {
        const ff = resolveFfmpegBin();
        await new Promise((resolve, reject) => {
            execFile(
                ff,
                [
                    '-y', '-i', inPath,
                    '-map', '0:a:0',
                    '-vn',
                    '-c:a', 'libopus',
                    '-ac', '1',
                    '-ar', '48000',
                    '-b:a', '48k',
                    '-application', 'voip',
                    '-avoid_negative_ts', 'make_zero',
                    '-map_metadata', '-1',
                    '-f', 'ogg',
                    outPath
                ],
                { timeout: 60000, maxBuffer: 2 * 1024 * 1024 },
                (err, _stdout, stderr) => {
                    stderrSeconds = parseFfmpegDurationSec(stderr);
                    return err ? reject(err) : resolve();
                }
            );
        });
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
            const outBuf = fs.readFileSync(outPath);
            const oggSec = parseOggOpusDurationSec(outBuf);
            const seconds = Math.max(1, Math.round(oggSec || stderrSeconds || 1));
            const waveform = await computeAudioWaveform(outPath, ff);
            return { buffer: outBuf, mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds, waveform };
        }
        conversionError = 'FFmpeg selesai tetapi berkas Opus tidak terbentuk atau terlalu kecil.';
    } catch (err) {
        conversionError = err?.message || String(err);
        console.warn('[ChannelSender] Gagal konversi ke Opus VN (fallback ke audio biasa):', conversionError);
    } finally {
        try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
    }
    const fallbackSec = stderrSeconds > 0 ? Math.max(1, Math.round(stderrSeconds)) : undefined;
    return { buffer: inputBuffer, mimetype: resolveAudioMimeType(safeExt), ptt: false, seconds: fallbackSec, conversionError };
}

const NEWSLETTER_MEDIA_PATH = {
    image: '/newsletter/newsletter-image',
    sticker: '/newsletter/newsletter-image',
    video: '/newsletter/newsletter-video',
    ptv: '/newsletter/newsletter-video',
    audio: '/newsletter/newsletter-audio',
    ptt: '/newsletter/newsletter-audio',
    gif: '/newsletter/newsletter-video',
    document: '/newsletter/newsletter-document'
};

function findNodeChild(node, tag) {
    if (!node || !Array.isArray(node.content)) return null;
    return node.content.find((c) => c && c.tag === tag) || null;
}

function findNodeChildren(node, tag) {
    if (!node || !Array.isArray(node.content)) return [];
    return node.content.filter((c) => c && c.tag === tag);
}

async function getNewsletterMediaConn(sock) {
    const res = await sock.query({
        tag: 'iq',
        attrs: { type: 'set', xmlns: 'w:m', to: 's.whatsapp.net' },
        content: [{ tag: 'media_conn', attrs: {} }]
    });
    const mediaConnNode = findNodeChild(res, 'media_conn');
    if (!mediaConnNode?.attrs?.auth) {
        throw new Error('Gagal mendapatkan media_conn auth untuk upload newsletter.');
    }
    const hosts = findNodeChildren(mediaConnNode, 'host')
        .map((h) => h?.attrs?.hostname)
        .filter(Boolean);
    if (hosts.length === 0) {
        throw new Error('Daftar host media_conn kosong.');
    }
    return { auth: mediaConnNode.attrs.auth, hosts };
}

function decodeOptionalHash(value) {
    if (!value) return null;
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === 'string') {
        try {
            const decoded = Buffer.from(value, 'base64');
            return decoded.length ? decoded : null;
        } catch (_) { return null; }
    }
    return null;
}

async function uploadNewsletterPlaintext(sock, buffer, mediaType) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Buffer media newsletter kosong.');
    const mediaPath = NEWSLETTER_MEDIA_PATH[mediaType] || '/newsletter/newsletter-document';
    const fileSha256 = crypto.createHash('sha256').update(buffer).digest();
    const token = encodeURIComponent(
        fileSha256.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    );
    const { auth, hosts } = await getNewsletterMediaConn(sock);
    let lastErr = null;
    for (const hostname of hosts) {
        const query = new URLSearchParams({ auth, token, server_thumb_gen: '1' });
        const url = `https://${hostname}${mediaPath}/${token}?${query.toString()}`;
        try {
            const resp = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/octet-stream',
                    'Origin': 'https://web.whatsapp.com'
                },
                body: buffer,
                signal: AbortSignal.timeout(45000)
            });
            const data = await resp.json().catch(() => null);
            const responseUrl = data?.url || '';
            let directPath = data?.direct_path || data?.directPath || '';
            if (!directPath && responseUrl) {
                try { directPath = new URL(responseUrl).pathname; } catch (_) {}
            }
            if (resp.ok && data && directPath) {
                const thumb = data.thumbnail_info || data.thumbnailInfo || {};
                return {
                    directPath,
                    handle: data.handle || data.media_id || data.mediaId || data.media_handle || data.mediaHandle || null,
                    fileSha256,
                    fileEncSha256: decodeOptionalHash(data.file_enc_sha256 || data.fileEncSha256),
                    fileLength: buffer.length,
                    thumbnailDirectPath: thumb.thumbnail_direct_path || thumb.thumbnailDirectPath || data.thumbnail_direct_path || data.thumbnailDirectPath || '',
                    thumbnailSha256: decodeOptionalHash(thumb.thumbnail_sha256 || thumb.thumbnailSha256 || data.thumbnail_sha256 || data.thumbnailSha256),
                    thumbnailEncSha256: decodeOptionalHash(thumb.thumbnail_enc_sha256 || thumb.thumbnailEncSha256 || data.thumbnail_enc_sha256 || data.thumbnailEncSha256)
                };
            }
            lastErr = new Error(`HTTP ${resp.status}: ${JSON.stringify(data)}`);
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error('Upload media newsletter gagal di semua host.');
}

function resolveNewsletterPlaintextMediaType(kind) {
    // The plaintext stanza expects the media class, not Baileys' presentation
    // subtype (ptt/gif/sticker).
    if (kind === 'audio') return 'audio';
    if (kind === 'video' || kind === 'ptv') return 'video';
    if (kind === 'image' || kind === 'sticker') return 'image';
    return 'document';
}

async function relayNewsletterMedia(sock, chId, mediaInput, { contextInfo = null, mediaTypeOverride = undefined, label = 'media' } = {}) {
    const baileysMod = globalThis.__ASTA_BAILEYS__ || await import('../core/baileys.js');
    const useNativeNewsletterSend = typeof sock?.sendMessage === 'function'
        // Semua media saluran (audio, image, video, gif, ptv, sticker, document) wajib
        // memakai uploadNewsletterPlaintext + stanza plaintext pada Baileys resmi agar tidak terenkripsi E2E.
        && (Boolean(baileysMod?.__isCustomBaileysFork) || typeof baileysMod?.encodeNewsletterMessage !== 'function');

    if (useNativeNewsletterSend) {
        const nativePayload = contextInfo ? { ...mediaInput, contextInfo } : { ...mediaInput };
        const sent = await sock.sendMessage(chId, nativePayload);
        if (!sent) {
            throw new Error('Gagal mengirim media ke Saluran. Pastikan nomor bot sudah dijadikan Admin di saluran tersebut!');
        }
        console.log(`[ChannelSender] ${label} terkirim via native Baileys sendMessage ke ${chId} (id=${sent?.key?.id || '-'})`);
        return sent;
    }

    const isRealSocket = typeof sock?.query === 'function' && (typeof sock?.sendNode === 'function' || typeof sock?.relayMessage === 'function');
    if (isRealSocket) {
        const generateWAMessageFromContent = baileysMod.generateWAMessageFromContent;
        const encodeNewsletterMessage = baileysMod.encodeNewsletterMessage;
        if (typeof sock.sendNode !== 'function' || typeof encodeNewsletterMessage !== 'function') {
            throw new Error('Socket Baileys tidak menyediakan sendNode/encodeNewsletterMessage yang diperlukan untuk stanza media newsletter plaintext. Pengiriman dihentikan agar tidak melaporkan sukses palsu.');
        }
        if (typeof generateWAMessageFromContent !== 'function') {
            throw new Error('Baileys tidak menyediakan generateWAMessageFromContent untuk media newsletter.');
        }

        let kind = 'document';
        let buffer = null;
        if (Buffer.isBuffer(mediaInput?.audio)) { kind = 'audio'; buffer = mediaInput.audio; }
        else if (Buffer.isBuffer(mediaInput?.image)) { kind = 'image'; buffer = mediaInput.image; }
        else if (Buffer.isBuffer(mediaInput?.video)) { kind = mediaInput.ptv ? 'ptv' : 'video'; buffer = mediaInput.video; }
        else if (Buffer.isBuffer(mediaInput?.sticker)) { kind = 'sticker'; buffer = mediaInput.sticker; }
        else if (Buffer.isBuffer(mediaInput?.document)) { kind = 'document'; buffer = mediaInput.document; }
        if (!buffer || buffer.length === 0) throw new Error('Payload media newsletter kosong atau tidak didukung.');

        const uploadType = mediaTypeOverride || kind;
        const up = await uploadNewsletterPlaintext(sock, buffer, uploadType);
        const baseMedia = {
            directPath: up.directPath,
            fileSha256: up.fileSha256,
            fileLength: up.fileLength,
            // Newsletter media is uploaded raw (not E2E encrypted); upstream's newsletter proto
            // still carries fileEncSha256 with the same bytes as fileSha256.
            fileEncSha256: up.fileEncSha256 || up.fileSha256,
            ...(up.thumbnailDirectPath ? { thumbnailDirectPath: up.thumbnailDirectPath } : {}),
            ...(up.thumbnailSha256 ? { thumbnailSha256: up.thumbnailSha256 } : {}),
            ...(up.thumbnailEncSha256 ? { thumbnailEncSha256: up.thumbnailEncSha256 } : {}),
            ...(contextInfo ? { contextInfo } : {})
        };

        let messageContent;
        if (kind === 'audio') {
            const waveformBuf = Buffer.isBuffer(mediaInput.waveform)
                ? mediaInput.waveform
                : (mediaInput.waveform instanceof Uint8Array ? Buffer.from(mediaInput.waveform) : null);
            const durSec = Number(mediaInput.seconds);
            messageContent = { audioMessage: {
                ...baseMedia,
                mimetype: mediaInput.mimetype || (mediaInput.ptt ? 'audio/ogg; codecs=opus' : 'audio/mpeg'),
                ptt: Boolean(mediaInput.ptt),
                ...(Number.isFinite(durSec) && durSec > 0 ? { seconds: Math.max(1, Math.round(durSec)) } : {}),
                ...(waveformBuf && waveformBuf.length > 0 ? { waveform: waveformBuf } : {})
            } };
        } else if (kind === 'image') {
            messageContent = { imageMessage: {
                ...baseMedia,
                mimetype: mediaInput.mimetype || 'image/jpeg',
                ...(mediaInput.caption ? { caption: mediaInput.caption } : {})
            } };
        } else if (kind === 'ptv') {
            messageContent = { ptvMessage: { ...baseMedia, mimetype: mediaInput.mimetype || 'video/mp4' } };
        } else if (kind === 'video') {
            messageContent = { videoMessage: {
                ...baseMedia,
                mimetype: mediaInput.mimetype || 'video/mp4',
                ...(mediaInput.gifPlayback ? { gifPlayback: true } : {}),
                ...(mediaInput.caption ? { caption: mediaInput.caption } : {})
            } };
        } else if (kind === 'sticker') {
            messageContent = { stickerMessage: { ...baseMedia, mimetype: mediaInput.mimetype || 'image/webp' } };
        } else {
            messageContent = { documentMessage: {
                ...baseMedia,
                mimetype: mediaInput.mimetype || 'application/octet-stream',
                fileName: mediaInput.fileName || 'file',
                ...(mediaInput.caption ? { caption: mediaInput.caption } : {})
            } };
        }

        const waMsg = generateWAMessageFromContent(chId, messageContent, { userJid: sock.user?.id });
        const nlMediaType = resolveNewsletterPlaintextMediaType(kind);
        const bytes = encodeNewsletterMessage(waMsg.message);
        if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) {
            throw new Error('encodeNewsletterMessage tidak menghasilkan byte protobuf yang valid.');
        }
        const stanza = {
            tag: 'message',
            attrs: {
                id: waMsg.key.id,
                to: chId,
                type: 'media',
                ...(up.handle ? { media_id: String(up.handle) } : {})
            },
            content: [{ tag: 'plaintext', attrs: { mediatype: nlMediaType }, content: Buffer.from(bytes) }]
        };
        await sock.sendNode(stanza);
        console.log(`[ChannelSender] ${label} terkirim via newsletter plaintext ke ${chId} (id=${waMsg.key.id}, mediatype=${nlMediaType}, handle=${up.handle || 'not-returned'})`);
        return waMsg;
    }

    const fallbackPayload = contextInfo ? { ...mediaInput, contextInfo } : { ...mediaInput };
    const sent = await sock.sendMessage(chId, fallbackPayload, { newsletter: true, throwOnError: true });
    if (!sent) {
        throw new Error('Gagal mengirim media ke Saluran. Pastikan nomor bot sudah dijadikan Admin di saluran tersebut!');
    }
    console.log(`[ChannelSender] ${label} terkirim via sendMessage ke ${chId} (id=${sent?.key?.id || '-'})`);
    return sent;
}

async function sendAudioToChannel(sock, chId, audioBuffer, {
    mode = 'biasa', // 'biasa' | 'forward'
    customChName = '',
    asFileMp3 = false,
    extHint = 'mp3',
    contextInfo: extraContextInfo = null
} = {}) {
    let payloadBuf = audioBuffer;
    let mimetype = resolveAudioMimeType(extHint);
    let ptt = false;
    let seconds;
    let waveform = null;
    let conversionError = null;

    if (!asFileMp3) {
        const conv = await convertToOpusVn(audioBuffer, extHint);
        payloadBuf = conv.buffer;
        mimetype = conv.mimetype;
        ptt = conv.ptt;
        seconds = conv.seconds;
        waveform = conv.waveform || null;
        conversionError = conv.conversionError || null;
    }

    const mediaInput = {
        audio: payloadBuf,
        mimetype,
        ptt,
        ...(seconds ? { seconds } : {}),
        ...(waveform ? { waveform } : {})
    };

    let contextInfo = null;
    if (mode === 'forward') {
        const displayChName = String(customChName || 'Saluran WhatsApp').trim().slice(0, 80);
        contextInfo = {
            ...(extraContextInfo && typeof extraContextInfo === 'object' ? extraContextInfo : {}),
            isForwarded: true,
            forwardingScore: 9999,
            forwardedNewsletterMessageInfo: {
                newsletterJid: chId,
                newsletterName: displayChName,
                serverMessageId: 1
            }
        };
    }

    if (!contextInfo && extraContextInfo && typeof extraContextInfo === 'object') contextInfo = extraContextInfo;

    const sent = await relayNewsletterMedia(sock, chId, mediaInput, {
        contextInfo,
        mediaTypeOverride: ptt ? 'ptt' : 'audio',
        label: `audio(ptt=${ptt}, mime=${mimetype})`
    });
    return { sent, ptt, mimetype, seconds: seconds || 0, hasWaveform: Boolean(waveform && waveform.length > 0), conversionError };
}

async function sendMediaOrTextToChannel(sock, chId, {
    kind, // 'image' | 'video' | 'gif' | 'ptv' | 'sticker' | 'document' | 'text'
    buffer = null,
    caption = '',
    mimetype = '',
    fileName = '',
    gifPlayback = false
} = {}) {
    if (kind === 'text') {
        const sent = await sock.sendMessage(chId, { text: caption }, { newsletter: true, throwOnError: true });
        if (!sent) {
            throw new Error('Gagal mengirim pesan ke Saluran. Pastikan nomor bot sudah dijadikan Admin di saluran tersebut!');
        }
        console.log(`[ChannelSender] text terkirim ke ${chId} (id=${sent?.key?.id || '-'})`);
        return sent;
    }

    let payload = null;
    if (kind === 'image') {
        payload = { image: buffer, ...(caption ? { caption } : {}) };
    } else if (kind === 'ptv') {
        payload = { video: buffer, ptv: true, mimetype: 'video/mp4' };
    } else if (kind === 'gif') {
        payload = { video: buffer, gifPlayback: true, mimetype: mimetype || 'video/mp4', ...(caption ? { caption } : {}) };
    } else if (kind === 'video') {
        payload = { video: buffer, ...(gifPlayback ? { gifPlayback: true } : {}), mimetype: mimetype || 'video/mp4', ...(caption ? { caption } : {}) };
    } else if (kind === 'sticker') {
        payload = { sticker: buffer };
    } else if (kind === 'document') {
        payload = {
            document: buffer,
            mimetype: mimetype || 'application/octet-stream',
            fileName: fileName || 'file',
            ...(caption ? { caption } : {})
        };
    } else {
        throw new Error('Tipe media tidak didukung untuk dikirim ke saluran.');
    }

    return relayNewsletterMedia(sock, chId, payload, { label: kind });
}

export {
    TMP_DIR,
    ensureTmpDir,
    saveDraft,
    getDraft,
    clearDraft,
    extractChannelTarget,
    resolveChannelMetadata,
    convertToOpusVn,
    computeAudioWaveform,
    parseOggOpusDurationSec,
    relayNewsletterMedia,
    sendAudioToChannel,
    sendMediaOrTextToChannel
};

export default {
    TMP_DIR,
    ensureTmpDir,
    saveDraft,
    getDraft,
    clearDraft,
    extractChannelTarget,
    resolveChannelMetadata,
    convertToOpusVn,
    computeAudioWaveform,
    parseOggOpusDurationSec,
    relayNewsletterMedia,
    sendAudioToChannel,
    sendMediaOrTextToChannel
};
