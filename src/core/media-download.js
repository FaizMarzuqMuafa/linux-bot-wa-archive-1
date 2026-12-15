const MEDIA_MESSAGE_TYPES = Object.freeze({
    imageMessage: 'image',
    videoMessage: 'video',
    ptvMessage: 'video',
    audioMessage: 'audio',
    documentMessage: 'document',
    stickerMessage: 'sticker',
    lottieStickerMessage: 'sticker'
});

const MESSAGE_WRAPPERS = Object.freeze([
    'deviceSentMessage',
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'spoilerMessage',
    'documentWithCaptionMessage',
    'editedMessage',
    'groupStatusMessage',
    'groupStatusMessageV2',
    'associatedChildMessage',
    'botInvokeMessage',
    'groupMentionedMessage',
    'lottieStickerMessage'
]);

function normalizeMediaType(value) {
    const type = String(value || '').toLowerCase().replace(/message$/i, '');
    if (type === 'ptv' || type === 'ptvmessage') return 'video';
    if (['image', 'video', 'audio', 'document', 'sticker'].includes(type)) return type;
    return '';
}

function inferMediaType(node, explicitType = '') {
    const explicit = normalizeMediaType(explicitType);
    if (explicit) return explicit;

    const mime = String(node?.mimetype || '').toLowerCase();
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    if (node?.fileName || mime) return 'document';
    return '';
}

function isMediaNode(value) {
    return Boolean(
        value && typeof value === 'object' &&
        (value.mediaKey || value.directPath || value.url) &&
        (value.mimetype || value.fileName || value.fileLength !== undefined || value.mediaKey)
    );
}

/**
 * Accepts a raw WebMessageInfo, a Baileys message content object, or the
 * serializer's { message, msg, type } wrapper and returns the actual media
 * node required by downloadContentFromMessage().
 */
function normalizeMediaMessageForDownload(input) {
    if (!input || typeof input !== 'object') return null;

    const preferredRoot = input.message && typeof input.message === 'object'
        ? input.message
        : input.msg && typeof input.msg === 'object'
            ? input.msg
            : input;
    const explicitType = input.mediaKeyName || input.mediaType || input.type || '';
    const queue = [{ value: preferredRoot, depth: 0 }];
    const seen = new Set();

    while (queue.length) {
        const { value, depth } = queue.shift();
        if (!value || typeof value !== 'object' || seen.has(value) || depth > 10) continue;
        seen.add(value);

        for (const [messageKey, mediaType] of Object.entries(MEDIA_MESSAGE_TYPES)) {
            const node = value[messageKey];
            if (node && typeof node === 'object') {
                return {
                    node,
                    mediaType,
                    mediaKeyName: messageKey,
                    wrapperType: depth > 0 ? 'wrapped' : ''
                };
            }
        }

        if (isMediaNode(value)) {
            const mediaType = inferMediaType(value, explicitType);
            if (mediaType) {
                return {
                    node: value,
                    mediaType,
                    mediaKeyName: `${mediaType}Message`,
                    wrapperType: depth > 0 ? 'wrapped' : ''
                };
            }
        }

        for (const wrapperKey of MESSAGE_WRAPPERS) {
            const wrapper = value[wrapperKey];
            if (wrapper && typeof wrapper === 'object' && wrapper.message && typeof wrapper.message === 'object') {
                queue.push({ value: wrapper.message, depth: depth + 1 });
            }
        }

        if (value.protocolMessage?.editedMessage && typeof value.protocolMessage.editedMessage === 'object') {
            queue.push({ value: value.protocolMessage.editedMessage, depth: depth + 1 });
        }
    }

    // Serializer's m.quoted.msg can already be the media proto node, while
    // m.quoted.type still names a wrapper such as viewOnceMessageV2.
    const directNode = input.msg && typeof input.msg === 'object'
        ? input.msg
        : (input.message && typeof input.message === 'object' && isMediaNode(input.message) ? input.message : null);
    if (directNode && isMediaNode(directNode)) {
        const mediaType = inferMediaType(directNode, explicitType);
        if (mediaType) {
            return {
                node: directNode,
                mediaType,
                mediaKeyName: `${mediaType}Message`,
                wrapperType: 'serializer-node'
            };
        }
    }

    return null;
}

export {
    MEDIA_MESSAGE_TYPES,
    normalizeMediaType,
    normalizeMediaMessageForDownload
};

export default normalizeMediaMessageForDownload;
