async function sendText(sock, jid, text, { quoted, mentions, mentionAll = false, externalAdReply, ai = false } = {}) {
    const payload = { text: String(text ?? '') };
    if (Array.isArray(mentions) && mentions.length > 0) payload.mentions = mentions;
    if (mentionAll) payload.mentionAll = true;
    if (externalAdReply && typeof externalAdReply === 'object') payload.externalAdReply = externalAdReply;
    if (ai) payload.ai = true;
    return sock.sendMessage(jid, payload, quoted ? { quoted } : undefined);
}

async function sendMedia(sock, jid, { type = 'image', source, caption = '', mimetype, fileName, ptt = false, gifPlayback = false, ptv = false, spoiler = false, viewOnce = false, viewOnceV2 = false, groupStatus = false, mentions, quoted } = {}) {
    const mediaValue = Buffer.isBuffer(source) ? source : (typeof source === 'string' ? { url: source } : source);
    const payload = { [type]: mediaValue };
    if (caption) payload.caption = caption;
    if (mimetype) payload.mimetype = mimetype;
    if (fileName) payload.fileName = fileName;
    if (type === 'audio' && ptt) payload.ptt = true;
    if (type === 'video' && gifPlayback) payload.gifPlayback = true;
    if (type === 'video' && ptv) payload.ptv = true;
    if (spoiler) payload.spoiler = true;
    if (viewOnce) payload.viewOnce = true;
    if (viewOnceV2) payload.viewOnceV2 = true;
    if (groupStatus) payload.groupStatus = true;
    if (Array.isArray(mentions) && mentions.length > 0) payload.mentions = mentions;
    return sock.sendMessage(jid, payload, quoted ? { quoted } : undefined);
}

async function sendAlbum(sock, jid, items = [], { quoted } = {}) {
    const album = (Array.isArray(items) ? items : []).map((item) => {
        const entry = {};
        if (item.image) entry.image = Buffer.isBuffer(item.image) ? item.image : (typeof item.image === 'string' ? { url: item.image } : item.image);
        if (item.video) entry.video = Buffer.isBuffer(item.video) ? item.video : (typeof item.video === 'string' ? { url: item.video } : item.video);
        if (item.caption) entry.caption = item.caption;
        return entry;
    }).filter((e) => e.image || e.video);
    if (!album.length) return null;
    return sock.sendMessage(jid, { album }, quoted ? { quoted } : undefined);
}

async function sendButtons(sock, jid, { text = '', caption = '', footer = '', title = '', image, video, buttons = [], nativeFlow = [], sections = [], quoted } = {}) {
    const { sendInteractiveMessage } = await import('../core/baileys-helper.js');
    const allButtons = [];
    if (Array.isArray(nativeFlow) && nativeFlow.length > 0) allButtons.push(...nativeFlow);
    if (Array.isArray(buttons) && buttons.length > 0) allButtons.push(...buttons);
    if (Array.isArray(sections) && sections.length > 0 && allButtons.length === 0) {
        allButtons.push({ text: 'Pilih Menu', sections });
    }
    const content = {
        text: text || caption || '',
        caption: caption || text || '',
        footer,
        title,
        interactiveButtons: allButtons
    };
    if (image) content.image = Buffer.isBuffer(image) ? image : (typeof image === 'string' ? { url: image } : image);
    if (video) content.video = Buffer.isBuffer(video) ? video : (typeof video === 'string' ? { url: video } : video);
    return sendInteractiveMessage(sock, jid, content, quoted ? { quoted } : {});
}

async function sendCarousel(sock, jid, { text = '', footer = '', cards = [], quoted } = {}) {
    return sock.sendMessage(jid, { text, footer, cards }, quoted ? { quoted } : undefined);
}

async function sendNewsletter(sock, newsletterJid, content, options = {}) {
    return sock.sendMessage(newsletterJid, content, options);
}

export {
    sendText,
    sendMedia,
    sendAlbum,
    sendButtons,
    sendCarousel,
    sendNewsletter
};

export default {
    sendText,
    sendMedia,
    sendAlbum,
    sendButtons,
    sendCarousel,
    sendNewsletter
};
