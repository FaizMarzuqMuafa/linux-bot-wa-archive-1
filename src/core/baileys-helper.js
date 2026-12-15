import * as cardReply from '../services/card-reply.js';
let _baileysMod = null;

async function getBaileys() {
    if (!_baileysMod) {
        _baileysMod = await import('./baileys.js');
    }
    return _baileysMod;
}

function unwrapMessageFallback(raw) {
    if (!raw || typeof raw !== 'object') return raw;
    if (raw.ephemeralMessage?.message) return unwrapMessageFallback(raw.ephemeralMessage.message);
    if (raw.viewOnceMessage?.message) return unwrapMessageFallback(raw.viewOnceMessage.message);
    if (raw.viewOnceMessageV2?.message) return unwrapMessageFallback(raw.viewOnceMessageV2.message);
    if (raw.viewOnceMessageV2Extension?.message) return unwrapMessageFallback(raw.viewOnceMessageV2Extension.message);
    if (raw.documentWithCaptionMessage?.message) return unwrapMessageFallback(raw.documentWithCaptionMessage.message);
    return raw;
}

const NATIVE_FLOW_SPECIALS = new Set([
    'mpm',
    'cta_catalog',
    'send_location',
    'call_permission_request',
    'wa_payment_transaction_details',
    'automated_greeting_message_view_catalog'
]);

function getButtonType(message) {
    if (!message || typeof message !== 'object') return null;
    if (message.listMessage) return 'list';
    if (message.buttonsMessage) return 'buttons';
    if (message.interactiveMessage?.nativeFlowMessage || message.interactiveMessage?.carouselMessage) return 'native_flow';
    return null;
}

function getButtonArgs(message) {
    const nativeFlow = message?.interactiveMessage?.nativeFlowMessage;
    const firstButtonName = nativeFlow?.buttons?.[0]?.name;

    if (nativeFlow && (firstButtonName === 'review_and_pay' || firstButtonName === 'payment_info')) {
        return {
            tag: 'biz',
            attrs: {
                native_flow_name: firstButtonName === 'review_and_pay' ? 'order_details' : firstButtonName
            }
        };
    }

    if (nativeFlow && NATIVE_FLOW_SPECIALS.has(firstButtonName)) {
        return {
            tag: 'biz',
            attrs: {},
            content: [{
                tag: 'interactive',
                attrs: { type: 'native_flow', v: '1' },
                content: [{
                    tag: 'native_flow',
                    attrs: { v: '2', name: firstButtonName }
                }]
            }]
        };
    }

    const carousel = message?.interactiveMessage?.carouselMessage;
    if (nativeFlow || carousel || message?.buttonsMessage) {
        return {
            tag: 'biz',
            attrs: {},
            content: [{
                tag: 'interactive',
                attrs: { type: 'native_flow', v: '1' },
                content: [{
                    tag: 'native_flow',
                    attrs: { v: '9', name: 'mixed' }
                }]
            }]
        };
    }

    if (message?.listMessage) {
        return {
            tag: 'biz',
            attrs: {},
            content: [{
                tag: 'list',
                attrs: { v: '2', type: 'product_list' }
            }]
        };
    }

    return { tag: 'biz', attrs: {} };
}

function injectInteractiveNodes(jid, rawMessage, existingNodes = []) {
    const nodes = Array.isArray(existingNodes) ? [...existingNodes] : [];
    const normalizeMessageContent = _baileysMod?.normalizeMessageContent;
    const normalized = typeof normalizeMessageContent === 'function'
        ? normalizeMessageContent(rawMessage)
        : unwrapMessageFallback(rawMessage);
    const buttonType = getButtonType(normalized);
    if (!buttonType) return nodes;

    const hasBizNode = nodes.some((n) => n?.tag === 'biz');
    if (!hasBizNode) {
        nodes.push(getButtonArgs(normalized));
    }

    const isJidGroup = _baileysMod?.isJidGroup;
    const isJidNewsletter = _baileysMod?.isJidNewsletter;
    const isJidStatusBroadcast = _baileysMod?.isJidStatusBroadcast;

    const isGroup = typeof isJidGroup === 'function' ? isJidGroup(jid) : String(jid || '').endsWith('@g.us');
    const isNewsletter = typeof isJidNewsletter === 'function' ? isJidNewsletter(jid) : String(jid || '').endsWith('@newsletter');
    const isStatus = typeof isJidStatusBroadcast === 'function' ? isJidStatusBroadcast(jid) : jid === 'status@broadcast';

    if (!isGroup && !isNewsletter && !isStatus) {
        const hasBotNode = nodes.some((n) => n?.tag === 'bot');
        if (!hasBotNode) {
            nodes.push({ tag: 'bot', attrs: { biz_bot: '1' } });
        }
    }

    return nodes;
}

function buildInteractiveButtons(buttons = []) {
    return (Array.isArray(buttons) ? buttons : []).map((b, i) => {
        if (!b || typeof b !== 'object') return b;
        if (b.name && b.buttonParamsJson) return b;

        const label = b.text || b.displayText || b.buttonText?.displayText || `Button ${i + 1}`;
        if (Array.isArray(b.sections) && b.sections.length > 0) {
            return {
                name: 'single_select',
                buttonParamsJson: JSON.stringify({
                    title: label,
                    sections: b.sections
                })
            };
        }
        if (b.url) {
            return {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                    display_text: label,
                    url: b.url,
                    merchant_url: b.url
                })
            };
        }
        if (b.copy) {
            return {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({
                    display_text: label,
                    copy_code: b.copy
                })
            };
        }
        if (b.call) {
            return {
                name: 'cta_call',
                buttonParamsJson: JSON.stringify({
                    display_text: label,
                    phone_number: b.call
                })
            };
        }
        const id = b.id || b.buttonId || `quick_${i + 1}`;
        return {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({
                display_text: label,
                id
            })
        };
    });
}

async function sendInteractiveMessage(sock, jid, content = {}, options = {}) {
    if (!sock) throw new Error('Socket is required for sendInteractiveMessage');

    const {
        generateWAMessageFromContent,
        generateMessageIDV2,
        prepareWAMessageMedia,
        proto
    } = await getBaileys();

    const rawButtons = content.interactiveButtons || content.nativeFlow || content.buttons || [];
    const normalizedButtons = buildInteractiveButtons(rawButtons);

    let headerObj = { title: content.title || content.subtitle || '', hasMediaAttachment: false };
    if (content.image || content.video) {
        const mediaInput = content.image ? { image: content.image } : { video: content.video };
        const media = await prepareWAMessageMedia(mediaInput, { upload: sock.waUploadToServer });
        if (media?.imageMessage) {
            headerObj = {
                title: content.title || '',
                hasMediaAttachment: true,
                imageMessage: media.imageMessage
            };
        } else if (media?.videoMessage) {
            headerObj = {
                title: content.title || '',
                hasMediaAttachment: true,
                videoMessage: media.videoMessage
            };
        }
    }

    const interactivePayload = {
        ...(Array.isArray(content.mentions) && content.mentions.length
            ? { contextInfo: { mentionedJid: content.mentions } }
            : {}),
        body: proto.Message.InteractiveMessage.Body.create({
            text: String(content.caption || content.text || '')
        }),
        footer: proto.Message.InteractiveMessage.Footer.create({
            text: String(content.footer || '')
        }),
        header: proto.Message.InteractiveMessage.Header.create(headerObj),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
            buttons: normalizedButtons
        })
    };

    const userJid = sock.authState?.creds?.me?.id || sock.user?.id;
    const msgId = typeof generateMessageIDV2 === 'function' ? generateMessageIDV2(userJid) : undefined;
    const fullMsg = generateWAMessageFromContent(
        jid,
        { interactiveMessage: proto.Message.InteractiveMessage.create(interactivePayload) },
        {
            userJid,
            ...(msgId ? { messageId: msgId } : {}),
            ...(options.quoted ? { quoted: options.quoted } : {})
        }
    );

    const additionalNodes = injectInteractiveNodes(jid, fullMsg.message, options.additionalNodes);
    await sock.relayMessage(jid, fullMsg.message, {
        messageId: fullMsg.key.id,
        additionalNodes
    });
    try { cardReply.register(fullMsg.key.id, normalizedButtons); } catch {}

    return fullMsg;
}




async function sendCarouselMessage(sock, jid, content = {}, options = {}) {
    if (!sock) throw new Error('Socket is required for sendCarouselMessage');

    const {
        generateWAMessageFromContent,
        generateMessageIDV2,
        prepareWAMessageMedia,
        proto
    } = await getBaileys();

    const rawCards = Array.isArray(content)
        ? content
        : (Array.isArray(content.cards) ? content.cards : (Array.isArray(content.carousel) ? content.carousel : []));

    if (!rawCards.length) return null;

    if (rawCards.length === 1) {
        const single = rawCards[0];
        const payload = single.video
            ? { video: single.video, caption: single.caption || single.body || content.text || content.caption || '' }
            : { image: single.image, caption: single.caption || single.body || content.text || content.caption || '' };
        return sock.sendMessage(jid, payload, options);
    }

    const userJid = sock.authState?.creds?.me?.id || sock.user?.id;
    const builtCards = [];

    for (let i = 0; i < rawCards.length; i++) {
        const card = rawCards[i] || {};
        let headerObj = {
            title: String(card.title || card.header || ''),
            hasMediaAttachment: false
        };

        if (card.image || card.video) {
            const mediaInput = card.image ? { image: card.image } : { video: card.video };
            const media = await prepareWAMessageMedia(mediaInput, { upload: sock.waUploadToServer });
            if (media?.imageMessage) {
                headerObj = {
                    title: String(card.title || card.header || ''),
                    hasMediaAttachment: true,
                    imageMessage: media.imageMessage
                };
            } else if (media?.videoMessage) {
                headerObj = {
                    title: String(card.title || card.header || ''),
                    hasMediaAttachment: true,
                    videoMessage: media.videoMessage
                };
            }
        }

        const cardButtons = buildInteractiveButtons(
            Array.isArray(card.buttons) && card.buttons.length
                ? card.buttons
                : (card.url ? [{ name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: 'Buka Media', url: card.url }) }] : [])
        );

        builtCards.push(
            proto.Message.InteractiveMessage.create({
                header: proto.Message.InteractiveMessage.Header.create(headerObj),
                body: proto.Message.InteractiveMessage.Body.create({
                    text: String(card.body || card.caption || '')
                }),
                footer: proto.Message.InteractiveMessage.Footer.create({
                    text: String(card.footer || '')
                }),
                nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                    buttons: cardButtons
                })
            })
        );
    }

    const interactivePayload = {
        ...(Array.isArray(content.mentions) && content.mentions.length
            ? { contextInfo: { mentionedJid: content.mentions } }
            : {}),
        body: proto.Message.InteractiveMessage.Body.create({
            text: String(content.body || content.caption || content.text || '')
        }),
        footer: proto.Message.InteractiveMessage.Footer.create({
            text: String(content.footer || '')
        }),
        header: proto.Message.InteractiveMessage.Header.create({
            title: String(content.title || ''),
            hasMediaAttachment: false
        }),
        carouselMessage: proto.Message.InteractiveMessage.CarouselMessage.create({
            cards: builtCards,
            messageVersion: 1
        })
    };

    const msgId = typeof generateMessageIDV2 === 'function' ? generateMessageIDV2(userJid) : undefined;
    const fullMsg = generateWAMessageFromContent(
        jid,
        { interactiveMessage: proto.Message.InteractiveMessage.create(interactivePayload) },
        {
            userJid,
            ...(msgId ? { messageId: msgId } : {}),
            ...(options.quoted ? { quoted: options.quoted } : {})
        }
    );

    const additionalNodes = injectInteractiveNodes(jid, fullMsg.message, options.additionalNodes);
    await sock.relayMessage(jid, fullMsg.message, {
        messageId: fullMsg.key.id,
        additionalNodes
    });

    return fullMsg;
}

async function sendAlbumMessage(sock, jid, items = [], options = {}) {
    if (!sock) throw new Error('Socket is required for sendAlbumMessage');
    if (!Array.isArray(items) || items.length === 0) return null;

    const { delay } = await getBaileys();

    if (items.length === 1) {
        return sock.sendMessage(jid, items[0], options);
    }

    const expectedImageCount = items.filter((it) => it && it.image).length;
    const expectedVideoCount = items.filter((it) => it && it.video).length;

    // Gunakan API album bawaan baileys v7.1+ (album + association MEDIA_ALBUM)
    const albumMsg = await sock.sendMessage(
        jid,
        {
            album: {
                expectedImageCount,
                expectedVideoCount
            }
        },
        options
    );

    if (!albumMsg?.key?.id) {
        let lastSent = null;
        for (let i = 0; i < items.length; i++) {
            lastSent = await sock.sendMessage(jid, items[i], i === 0 ? options : {});
            if (i < items.length - 1 && typeof delay === 'function') await delay(150);
        }
        return lastSent;
    }

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item || typeof item !== 'object') continue;
        await sock.sendMessage(jid, {
            ...item,
            association: {
                type: 'MEDIA_ALBUM',
                parent: albumMsg.key
            }
        });
        if (i < items.length - 1 && typeof delay === 'function') await delay(150);
    }

    return albumMsg;
}

function buildVerifiedQuoted(botname = 'ASTA') {
    const safeName = String(botname || 'ASTA').replace(/[\r\n:;]/g, ' ').trim() || 'ASTA';
    const stanzaId = `LCY${Date.now().toString(36).toUpperCase()}`;
    return {
        key: {
            id: stanzaId,
            fromMe: false,
            participant: '0@s.whatsapp.net',
            remoteJid: 'status@broadcast'
        },
        message: {
            contactMessage: {
                displayName: safeName,
                vcard: `BEGIN:VCARD\nVERSION:3.0\nN:XL;${safeName},;;;\nFN:${safeName}\nitem1.TEL;waid=13135550002:+1 (313) 555-0002\nitem1.X-ABLabel:Ponsel\nEND:VCARD`
            }
        }
    };
}

export {
    getButtonType,
    getButtonArgs,
    injectInteractiveNodes,
    buildInteractiveButtons,
    sendInteractiveMessage,
    sendCarouselMessage,
    sendAlbumMessage,
    buildVerifiedQuoted
};

export default {
    getButtonType,
    getButtonArgs,
    injectInteractiveNodes,
    buildInteractiveButtons,
    sendInteractiveMessage,
    sendCarouselMessage,
    sendAlbumMessage,
    buildVerifiedQuoted
};
