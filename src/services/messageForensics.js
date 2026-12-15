const WRAPPER_KEYS = new Set([
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'editedMessage',
    'groupStatusMentionMessage',
    'botInvokeMessage',
    'lottieStickerMessage',
    'associatedChildMessage'
]);

const STATUS_MAP = {
    0: 'ERROR',
    1: 'PENDING',
    2: 'SERVER_ACK (Centang 1)',
    3: 'DELIVERY_ACK (Centang 2 Abu)',
    4: 'READ (Centang 2 Biru)',
    5: 'PLAYED (Media/VN Diputar)'
};

const PROTOCOL_TYPE_MAP = {
    0: 'REVOKE (Pesan Dihapus)',
    3: 'EPHEMERAL_SETTING',
    4: 'EPHEMERAL_SYNC_RESPONSE',
    5: 'HISTORY_SYNC_NOTIFICATION',
    6: 'APP_STATE_SYNC_KEY_SHARE',
    14: 'MESSAGE_EDIT (Pesan Diedit)',
    17: 'PEER_DATA_OPERATION_REQUEST_RESPONSE'
};

let baileysHelpersPromise = null;

async function getBaileysHelpers() {
    if (globalThis.__ASTA_BAILEYS__) {
        return globalThis.__ASTA_BAILEYS__;
    }
    if (!baileysHelpersPromise) {
        baileysHelpersPromise = import('../core/baileys.js')
            .then((mod) => mod?.baileys || mod)
            .catch(() => null);
    }
    return baileysHelpersPromise;
}

function fallbackGetContentType(content) {
    if (!content || typeof content !== 'object') return undefined;
    const keys = Object.keys(content);
    return keys.find((k) => k !== 'senderKeyDistributionMessage' && k !== 'messageContextInfo') || keys[0];
}

function fallbackGetDevice(id) {
    if (!id || typeof id !== 'string') return 'unknown';
    if (id.startsWith('3A') && id.length === 20) return 'ios';
    if (id.startsWith('3EB0') || id.startsWith('BAE5') || id.startsWith('F1')) return 'web';
    if (/^[0-9A-F]{32}$/i.test(id) || id.startsWith('AC') || id.startsWith('2A')) return 'android';
    return 'unknown';
}

function toBufferSafe(buf) {
    if (!buf) return null;
    if (Buffer.isBuffer(buf)) return buf;
    if (buf instanceof Uint8Array) return Buffer.from(buf);
    if (buf?.type === 'Buffer' && Array.isArray(buf.data)) return Buffer.from(buf.data);
    return null;
}

/**
 * Mengonversi Protobuf Long / BigInt / Number menjadi string angka desimal presisi
 */
export function toExactNumericString(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === 'bigint') return val.toString();
    if (typeof val === 'number') return Number.isFinite(val) ? Math.trunc(val).toString() : null;
    if (typeof val === 'string') return val;

    if (
        typeof val === 'object' &&
        typeof val.low === 'number' &&
        typeof val.high === 'number' &&
        typeof val.unsigned === 'boolean'
    ) {
        const unsignedVal = (BigInt(val.high >>> 0) << 32n) | BigInt(val.low >>> 0);
        const exact =
            !val.unsigned && (val.high & 0x80000000) !== 0
                ? unsignedVal - (1n << 64n)
                : unsignedVal;
        return exact.toString();
    }
    return null;
}

/**
 * Memformat Unix Timestamp (detik atau milidetik) ke UTC & WIB
 */
function formatTimestamp(rawTs) {
    const numStr = toExactNumericString(rawTs);
    if (!numStr) return null;

    const num = Number(numStr);
    if (!Number.isFinite(num) || num <= 0) return null;

    const ms = num > 1e12 ? num : num * 1000;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return null;

    return {
        raw: numStr,
        isoUtc: date.toISOString(),
        wib: date.toLocaleString('id-ID', {
            timeZone: 'Asia/Jakarta',
            dateStyle: 'full',
            timeStyle: 'long'
        })
    };
}

function formatBytes(bytesInput) {
    const numStr = toExactNumericString(bytesInput);
    if (!numStr) return null;
    const bytes = Number(numStr);
    if (!Number.isFinite(bytes) || bytes < 0) return null;
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]} (${numStr} bytes)`;
}

function formatBufferSummary(buf, fullThreshold = 64) {
    const buffer = toBufferSafe(buf);
    if (!buffer) return null;

    if (buffer.length <= fullThreshold) {
        return {
            bytes: buffer.length,
            base64: buffer.toString('base64'),
            hex: buffer.toString('hex')
        };
    }

    return {
        bytes: buffer.length,
        hexPreview: `${buffer.subarray(0, 16).toString('hex')}...`,
        base64Preview: `${buffer.subarray(0, 24).toString('base64')}...`
    };
}

/**
 * Serializer JSON anti-crash (menangani Circular Reference, BigInt, Long, Map/Set, dan Buffer)
 */
export function safeJsonStringify(data, space = 2) {
    const seen = new WeakSet();

    return JSON.stringify(
        data,
        (key, value) => {
            if (typeof value === 'bigint') {
                return value.toString();
            }

            if (value && typeof value === 'object') {
                if (
                    typeof value.low === 'number' &&
                    typeof value.high === 'number' &&
                    typeof value.unsigned === 'boolean' &&
                    Object.keys(value).length <= 4
                ) {
                    return toExactNumericString(value);
                }

                if (
                    Buffer.isBuffer(value) ||
                    value instanceof Uint8Array ||
                    (value.type === 'Buffer' && Array.isArray(value.data))
                ) {
                    return formatBufferSummary(value, 64);
                }

                if (value instanceof Map) {
                    return Object.fromEntries(value.entries());
                }

                if (value instanceof Set) {
                    return Array.from(value.values());
                }

                if (seen.has(value)) {
                    return '[Circular Reference]';
                }
                seen.add(value);
            }

            return value;
        },
        space
    );
}

/**
 * Analisis mendalam Stanza ID untuk mendeteksi OS dan jenis klien pengirim
 */
function analyzeStanzaId(id, getDeviceFn = fallbackGetDevice) {
    if (!id || typeof id !== 'string') {
        return { id: null, baileysDevice: 'unknown', forensicSignature: 'Tidak tersedia' };
    }

    let baileysDevice = 'unknown';
    try {
        baileysDevice = getDeviceFn(id);
    } catch {
        baileysDevice = fallbackGetDevice(id);
    }

    let forensicSignature = 'Klien Tidak Dikenal / Kustom';
    if (id.startsWith('wamid.')) {
        forensicSignature = 'Meta Cloud API (Official WhatsApp Business API)';
    } else if (id.startsWith('3EB0')) {
        forensicSignature = `Baileys / WhatsApp Web / Multi-Device Bot (len: ${id.length})`;
    } else if (id.startsWith('3A') && id.length === 20) {
        forensicSignature = 'iOS Native Client (iPhone / iPad)';
    } else if (id.startsWith('BAE5') || id.startsWith('F1')) {
        forensicSignature = 'WhatsApp Desktop / Electron / Mac Catalyst';
    } else if (/^[0-9A-F]{32}$/i.test(id) || id.startsWith('AC') || id.startsWith('2A')) {
        forensicSignature = `Android Native Client (len: ${id.length})`;
    } else if (id.startsWith('true_') || id.startsWith('false_')) {
        forensicSignature = 'Serialized Store Message Key';
    }

    return {
        id,
        length: id.length,
        baileysDevice,
        forensicSignature
    };
}

/**
 * Membongkar seluruh pembungkus Protobuf (ephemeral, viewOnce, edited, dll)
 */
function unwrapMessageLayers(rawMessageContent, getContentTypeFn = fallbackGetContentType) {
    const wrapperChain = [];
    const wrapperContexts = [];
    let current = rawMessageContent;
    let depth = 0;

    while (current && typeof current === 'object' && depth < 10) {
        const currentType = getContentTypeFn(current);
        if (!currentType) break;

        if (WRAPPER_KEYS.has(currentType)) {
            wrapperChain.push(currentType);
            const wrapperObj = current[currentType];
            if (wrapperObj?.contextInfo) {
                wrapperContexts.push(wrapperObj.contextInfo);
            }

            if (wrapperObj?.message) {
                current = wrapperObj.message;
            } else {
                break;
            }
            depth += 1;
        } else {
            break;
        }
    }

    const coreType = current ? getContentTypeFn(current) || Object.keys(current)[0] || 'unknown' : 'empty';
    const coreContent = current && coreType !== 'empty' ? current[coreType] : null;
    const contextInfo = coreContent?.contextInfo
        || current?.messageContextInfo
        || wrapperContexts[wrapperContexts.length - 1]
        || null;

    return {
        wrapperChain,
        isWrapped: wrapperChain.length > 0,
        isViewOnce: wrapperChain.some((w) => w.toLowerCase().includes('viewonce')),
        isEphemeral: wrapperChain.includes('ephemeralMessage'),
        isEditedWrapper: wrapperChain.includes('editedMessage'),
        coreType,
        coreContent,
        contextInfo
    };
}

/**
 * Ekstraksi detail kriptografi & CDN untuk pesan media
 */
function extractMediaForensics(coreType, content) {
    const mediaTypes = new Set([
        'imageMessage',
        'videoMessage',
        'audioMessage',
        'documentMessage',
        'stickerMessage'
    ]);

    if (!mediaTypes.has(coreType) || !content || typeof content !== 'object') {
        return null;
    }

    const cdnFullUrl = content.directPath
        ? `https://mmg.whatsapp.net${content.directPath}`
        : null;

    const mediaInfo = {
        mediaCategory: coreType,
        mimetype: content.mimetype || null,
        fileName: content.fileName || null,
        caption: content.caption || null,
        fileSize: formatBytes(content.fileLength),
        dimensions:
            content.width && content.height
                ? { width: content.width, height: content.height }
                : null,
        durationSeconds: content.seconds ?? null,
        flags: {
            isVoiceNotePTT: Boolean(content.ptt),
            isGifPlayback: Boolean(content.gifPlayback),
            isAnimatedSticker: Boolean(content.isAnimated),
            isAiSticker: Boolean(content.isAiSticker),
            isAvatarSticker: Boolean(content.isAvatar),
            isLottieSticker: Boolean(content.isLottie)
        },
        cdnAndCrypto: {
            directPath: content.directPath || null,
            cdnFullUrl,
            url: content.url || null,
            mediaKeyTimestamp: formatTimestamp(content.mediaKeyTimestamp),
            mediaKey: formatBufferSummary(content.mediaKey, 64),
            fileSha256: formatBufferSummary(content.fileSha256, 64),
            fileEncSha256: formatBufferSummary(content.fileEncSha256, 64),
            jpegThumbnail: formatBufferSummary(content.jpegThumbnail, 32)
        }
    };

    const waveBuf = toBufferSafe(content.waveform);
    if (waveBuf) {
        let maxAmp = 0;
        let sumAmp = 0;
        for (const byte of waveBuf) {
            if (byte > maxAmp) maxAmp = byte;
            sumAmp += byte;
        }
        mediaInfo.audioWaveformStats = {
            samples: waveBuf.length,
            peakAmplitude: maxAmp,
            averageAmplitude: waveBuf.length ? Number((sumAmp / waveBuf.length).toFixed(2)) : 0
        };
    }

    return mediaInfo;
}

/**
 * Ekstraksi payload khusus (Interactive/Buttons, Poll, Protocol/Delete/Edit, Location, Contact)
 */
function extractSpecialPayloadForensics(coreType, content, getContentTypeFn) {
    if (!content || typeof content !== 'object') return null;

    if (coreType === 'interactiveMessage' || content.nativeFlowMessage) {
        const nf = content.nativeFlowMessage || content;
        const parsedButtons = (nf.buttons || []).map((btn) => {
            let parsedParams = btn.buttonParamsJson;
            if (typeof btn.buttonParamsJson === 'string') {
                try {
                    parsedParams = JSON.parse(btn.buttonParamsJson);
                } catch {
                    parsedParams = btn.buttonParamsJson;
                }
            }
            return {
                name: btn.name || null,
                params: parsedParams
            };
        });

        return {
            kind: 'interactiveNativeFlow',
            headerTitle: content.header?.title || null,
            bodyText: content.body?.text || null,
            footerText: content.footer?.text || null,
            messageParamsJson: nf.messageParamsJson || null,
            buttons: parsedButtons
        };
    }

    if (coreType === 'protocolMessage') {
        const protoTypeNum = content.type;
        const editedInner = content.editedMessage
            ? unwrapMessageLayers(content.editedMessage, getContentTypeFn)
            : null;

        return {
            kind: 'protocolEvent',
            protocolTypeCode: protoTypeNum,
            protocolTypeLabel: PROTOCOL_TYPE_MAP[protoTypeNum] || `UNKNOWN_PROTOCOL_${protoTypeNum}`,
            targetMessageKey: content.key || null,
            editTimestamp: formatTimestamp(content.timestampMs),
            editedPayload: editedInner
                ? {
                    coreType: editedInner.coreType,
                    content: editedInner.coreContent
                }
                : null
        };
    }

    if (coreType.startsWith('pollCreationMessage')) {
        return {
            kind: 'pollCreation',
            question: content.name || null,
            selectableOptionsCount: content.selectableOptionsCount ?? null,
            options: (content.options || []).map((o) => o.optionName),
            encKey: formatBufferSummary(content.encKey, 64)
        };
    }

    if (coreType === 'pollUpdateMessage') {
        return {
            kind: 'pollUpdate',
            pollCreationMessageKey: content.pollCreationMessageKey || null,
            senderTimestamp: formatTimestamp(content.senderTimestampMs),
            encryptedVote: formatBufferSummary(content.vote?.encPayload, 64)
        };
    }

    if (coreType === 'locationMessage' || coreType === 'liveLocationMessage') {
        return {
            kind: coreType,
            latitude: content.degreesLatitude ?? null,
            longitude: content.degreesLongitude ?? null,
            accuracyMeters: content.accuracyInMeters ?? null,
            speedMps: content.speedInMps ?? null,
            name: content.name || null,
            address: content.address || null,
            googleMapsUrl:
                content.degreesLatitude && content.degreesLongitude
                    ? `https://maps.google.com/?q=${content.degreesLatitude},${content.degreesLongitude}`
                    : null
        };
    }

    if (coreType === 'contactMessage' || coreType === 'contactsArrayMessage') {
        const list = content.contacts ? content.contacts : [content];
        return {
            kind: 'vcardContact',
            totalContacts: list.length,
            contacts: list.map((c) => ({
                displayName: c.displayName || null,
                vcard: c.vcard || null
            }))
        };
    }

    return null;
}

/**
 * Ekstraksi ContextInfo (Forwarding score, Ephemeral timer, Quoted, ExternalAdReply)
 */
function extractContextForensics(unwrapped, getContentTypeFn, getDeviceFn) {
    const ctx = unwrapped?.contextInfo || unwrapped?.coreContent?.contextInfo || null;
    if (!ctx) return null;

    const forwardingScore = ctx.forwardingScore ?? 0;
    let quotedSummary = null;

    if (ctx.quotedMessage) {
        const unwrappedQuoted = unwrapMessageLayers(ctx.quotedMessage, getContentTypeFn);
        quotedSummary = {
            stanzaId: ctx.stanzaId || null,
            stanzaAnalysis: ctx.stanzaId ? analyzeStanzaId(ctx.stanzaId, getDeviceFn) : null,
            participant: ctx.participant || null,
            remoteJid: ctx.remoteJid || null,
            wrapperChain: unwrappedQuoted.wrapperChain,
            coreType: unwrappedQuoted.coreType,
            previewText:
                unwrappedQuoted.coreContent?.text ||
                unwrappedQuoted.coreContent?.caption ||
                (typeof unwrappedQuoted.coreContent === 'string' ? unwrappedQuoted.coreContent : null)
        };
    }

    return {
        forwarding: {
            isForwarded: Boolean(ctx.isForwarded),
            forwardingScore,
            isFrequentlyForwarded: forwardingScore >= 5
        },
        ephemeral: {
            expirationSeconds: ctx.expiration ?? null,
            settingTimestamp: formatTimestamp(ctx.ephemeralSettingTimestamp),
            disappearingMode: ctx.disappearingMode || null
        },
        mentions: {
            mentionedJid: ctx.mentionedJid || [],
            groupMentions: ctx.groupMentions || []
        },
        quoted: quotedSummary,
        adAndConversionTracking:
            ctx.externalAdReply || ctx.entryPointConversionSource
                ? {
                    externalAdReply: ctx.externalAdReply || null,
                    entryPointConversionSource: ctx.entryPointConversionSource || null,
                    entryPointConversionApp: ctx.entryPointConversionApp || null,
                    entryPointConversionDelaySeconds: ctx.entryPointConversionDelaySeconds ?? null
                }
                : null
    };
}

/**
 * Fungsi Utama: Membangun laporan forensik lengkap dari sebuah objek WAMessage
 */
export async function buildMessageForensics(sock, rawMsg, options = {}) {
    const { includeRawProtobuf = true, groupTimeoutMs = 2500 } = options;
    const baileys = await getBaileysHelpers();
    const getContentTypeFn = typeof baileys?.getContentType === 'function' ? baileys.getContentType : fallbackGetContentType;
    const getDeviceFn = typeof baileys?.getDevice === 'function' ? baileys.getDevice : fallbackGetDevice;

    const key = rawMsg?.key || {};
    const remoteJid = key.remoteJid || '';
    const isGroup = remoteJid.endsWith('@g.us');
    const isNewsletter = remoteJid.endsWith('@newsletter');
    const isStatusBroadcast = remoteJid === 'status@broadcast';

    const senderJid = isGroup || isStatusBroadcast
        ? key.participant || key.participantPn || rawMsg?.participant || ''
        : key.fromMe
            ? sock?.user?.id || ''
            : remoteJid;

    let resolvedLidOrPn = null;
    try {
        const lidMapper = sock?.signalRepository?.lidMapping;
        if (lidMapper && senderJid) {
            if (senderJid.endsWith('@lid') && typeof lidMapper.getPNForLID === 'function') {
                resolvedLidOrPn = await lidMapper.getPNForLID(senderJid);
            } else if (
                senderJid.endsWith('@s.whatsapp.net') &&
                typeof lidMapper.getLIDForPN === 'function'
            ) {
                resolvedLidOrPn = await lidMapper.getLIDForPN(senderJid);
            }
        }
    } catch {
        resolvedLidOrPn = null;
    }

    const messageContainer = rawMsg?.message || {};
    const unwrapped = unwrapMessageLayers(messageContainer, getContentTypeFn);

    const tsInfo = formatTimestamp(rawMsg?.messageTimestamp);
    const nowMs = Date.now();
    const sentMs = tsInfo
        ? (Number(tsInfo.raw) > 1e12 ? Number(tsInfo.raw) : Number(tsInfo.raw) * 1000)
        : null;

    let groupContext = null;
    if (isGroup && typeof sock?.groupMetadata === 'function') {
        let timer = null;
        try {
            const meta = await Promise.race([
                sock.groupMetadata(remoteJid),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error('timeout')), groupTimeoutMs);
                })
            ]);
            const senderParticipant = meta?.participants?.find(
                (p) => p.id === senderJid || p.lid === senderJid || p.jid === senderJid
            );
            groupContext = {
                subject: meta?.subject || null,
                owner: meta?.owner || null,
                addressingMode: meta?.addressingMode || null,
                ephemeralDuration: meta?.ephemeralDuration ?? null,
                isLockedSettings: Boolean(meta?.restrict),
                isAnnounceOnly: Boolean(meta?.announce),
                totalMembers: meta?.participants?.length ?? 0,
                senderRole: senderParticipant?.admin || 'member'
            };
        } catch {
            groupContext = { note: 'Metadata grup tidak tersedia atau timeout' };
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    const report = {
        _forensicMeta: {
            inspectedAtUtc: new Date(nowMs).toISOString(),
            inspectedAtWib: new Date(nowMs).toLocaleString('id-ID', {
                timeZone: 'Asia/Jakarta',
                dateStyle: 'full',
                timeStyle: 'long'
            }),
            deltaFromMessageSentMs: sentMs ? nowMs - sentMs : null
        },
        envelopeAndRouting: {
            chatType: isGroup
                ? 'group'
                : isNewsletter
                    ? 'channel/newsletter'
                    : isStatusBroadcast
                        ? 'status/story'
                        : 'private',
            remoteJid,
            remoteJidAlt: key.remoteJidAlt || null,
            senderJid,
            participantRaw: key.participant || null,
            participantPn: key.participantPn || null,
            participantAlt: key.participantAlt || null,
            resolvedLidOrPn,
            addressingMode: key.addressingMode || null,
            fromMe: Boolean(key.fromMe),
            isBroadcast: Boolean(rawMsg?.broadcast),
            pushName: rawMsg?.pushName || null,
            verifiedBizName: rawMsg?.verifiedBizName || null,
            bizPrivacyStatus: rawMsg?.bizPrivacyStatus ?? null
        },
        stanzaForensics: analyzeStanzaId(key.id, getDeviceFn),
        temporalAndReceipts: {
            messageTimestamp: tsInfo,
            statusCode: rawMsg?.status ?? null,
            statusLabel: STATUS_MAP[rawMsg?.status] || null,
            userReceipts: Array.isArray(rawMsg?.userReceipt)
                ? rawMsg.userReceipt.map((r) => ({
                    userJid: r.userJid,
                    receiptTimestamp: formatTimestamp(r.receiptTimestamp),
                    readTimestamp: formatTimestamp(r.readTimestamp),
                    playedTimestamp: formatTimestamp(r.playedTimestamp)
                }))
                : []
        },
        protobufStructure: {
            topLevelKeys: Object.keys(messageContainer),
            wrapperChain: unwrapped.wrapperChain,
            flags: {
                isWrapped: unwrapped.isWrapped,
                isViewOnce: unwrapped.isViewOnce,
                isEphemeral: unwrapped.isEphemeral,
                isEditedWrapper: unwrapped.isEditedWrapper
            },
            coreMessageType: unwrapped.coreType
        },
        contextForensics: extractContextForensics(unwrapped, getContentTypeFn, getDeviceFn),
        mediaForensics: extractMediaForensics(unwrapped.coreType, unwrapped.coreContent),
        specialPayloadForensics: extractSpecialPayloadForensics(
            unwrapped.coreType,
            unwrapped.coreContent,
            getContentTypeFn
        ),
        systemStubForensics:
            rawMsg?.messageStubType !== undefined
                ? {
                    messageStubType: rawMsg.messageStubType,
                    messageStubParameters: rawMsg.messageStubParameters || []
                }
                : null,
        groupContext
    };

    if (includeRawProtobuf) {
        report.rawWAMessage = rawMsg;
    }

    return report;
}

export default {
    toExactNumericString,
    safeJsonStringify,
    buildMessageForensics
};
