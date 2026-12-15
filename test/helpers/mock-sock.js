function createMockSock({ userId = '6287899151000@s.whatsapp.net', lid = '30456384864450@lid' } = {}) {
    const sent = [];
    const sock = {
        user: { id: userId, lid },
        decodeJid: (jid) => jid,
        sendMessage: async (jid, content, options = {}) => {
            const record = { jid, content, options };
            sent.push(record);
            return { key: { id: `MOCK_OUT_${sent.length}`, remoteJid: jid }, message: content };
        },
        groupMetadata: async (jid) => ({ id: jid, subject: 'Mock Group', participants: [] }),
        getSentMessages: () => sent
    };
    return sock;
}

function createMockMessage({
    chat = '6281234567890@s.whatsapp.net',
    sender = '6281234567890@s.whatsapp.net',
    body = '',
    isGroup = false,
    isAdmin = false,
    isBotAdmin = false,
    fromMe = false
} = {}) {
    const replies = [];
    const m = {
        key: { id: `MOCK_IN_${Date.now()}`, remoteJid: chat, fromMe },
        chat,
        sender,
        body,
        isGroup,
        isAdmin,
        isBotAdmin,
        isBaileys: false,
        fromMe,
        pushName: 'Tester',
        type: 'conversation',
        message: { conversation: body },
        reply: async (text) => {
            replies.push(text);
            return { key: { id: `MOCK_REPLY_${replies.length}` } };
        },
        getReplies: () => replies
    };
    return m;
}

export { createMockSock, createMockMessage };
