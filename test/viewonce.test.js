import test from 'node:test';
import assert from 'node:assert/strict';

import vvPlugin from '../src/bot/plugins/tools/tools-vv.js';
import {
    VIEWONCE_TARGET_JID,
    resolveViewOnceTargetJid,
    unwrapVO,
    rememberWAMessage,
    getStoredWAMessage,
    runVV
} from '../src/services/viewonce.js';

test('vv plugin enforces owner permission and declares valid command triples', () => {
    assert.equal(vvPlugin.permissions?.owner, true);
    assert.equal(vvPlugin.commands.length % 3, 0);
    assert.ok(vvPlugin.commands.includes('vv'));
    assert.ok(vvPlugin.commands.includes('rvo'));
    assert.equal(VIEWONCE_TARGET_JID, '6287899151000@s.whatsapp.net');
});

test('unwrapVO unwraps viewOnceMessageV2 and ephemeral viewOnce nodes', () => {
    const wrapped = {
        ephemeralMessage: {
            message: {
                viewOnceMessageV2: {
                    message: {
                        imageMessage: {
                            mimetype: 'image/jpeg',
                            caption: 'rahasia'
                        }
                    }
                }
            }
        }
    };
    const res = unwrapVO(wrapped);
    assert.ok(res);
    assert.equal(res.kind, 'imageMessage');
    assert.equal(res.flagged, true);
    assert.equal(res.node.caption, 'rahasia');
});

test('rememberWAMessage and getStoredWAMessage match across bare JID aliases', () => {
    const id = 'TEST-VO-MSG-1';
    rememberWAMessage({
        key: {
            id,
            remoteJid: '6281234567890:12@s.whatsapp.net',
            remoteJidAlt: '123456789012345@lid'
        },
        message: { conversation: 'halo' }
    });

    const hitByLid = getStoredWAMessage({ id, remoteJid: '123456789012345@lid' });
    assert.deepEqual(hitByLid, { conversation: 'halo' });

    const missWrongChat = getStoredWAMessage({ id, remoteJid: '6289999999999@s.whatsapp.net' });
    assert.equal(missWrongChat, undefined);
});

test('runVV sends usage hint to origin chat when no message is quoted', async () => {
    const sent = [];
    const sock = {
        sendMessage: async (jid, content, opts) => {
            sent.push({ jid, content, opts });
        }
    };
    const msg = {
        key: { remoteJid: '120363000000000000@g.us', id: 'CMD-1' },
        message: { conversation: '.vv' }
    };

    await runVV({ sock, msg, cmdName: 'vv', targetJid: VIEWONCE_TARGET_JID });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].jid, '120363000000000000@g.us');
    assert.match(sent[0].content.text, /balas pesan sekali-lihat/);
});

test('runVV resolves globalThis.__ASTA_BAILEYS__ without undefined downloadMediaMessage', async () => {
    const prev = globalThis.__ASTA_BAILEYS__;
    const sent = [];
    const fakeBuf = Buffer.from('fake-jpeg-bytes');
    globalThis.__ASTA_BAILEYS__ = {
        normalizeMessageContent: (m) => m,
        downloadContentFromMessage: async () => [],
        downloadMediaMessage: async () => fakeBuf
    };
    try {
        const sock = {
            sendMessage: async (jid, content, opts) => {
                sent.push({ jid, content, opts });
            },
            updateMediaMessage: async (m) => m
        };
        const msg = {
            key: { remoteJid: '120363000000000000@g.us', id: 'CMD-2' },
            message: {
                extendedTextMessage: {
                    text: '.vv',
                    contextInfo: {
                        stanzaId: 'VO-ORIG-99',
                        participant: '628111111111@s.whatsapp.net',
                        quotedMessage: {
                            viewOnceMessageV2: {
                                message: {
                                    imageMessage: {
                                        mimetype: 'image/jpeg',
                                        mediaKey: Buffer.from([1, 2, 3]),
                                        directPath: '/v/t62.7118-24/test'
                                    }
                                }
                            }
                        }
                    }
                }
            }
        };

        await runVV({ sock, msg, cmdName: 'vv', targetJid: VIEWONCE_TARGET_JID });
        assert.equal(sent.length, 1);
        assert.equal(sent[0].jid, VIEWONCE_TARGET_JID);
        assert.deepEqual(sent[0].content.image, fakeBuf);
    } finally {
        if (prev === undefined) delete globalThis.__ASTA_BAILEYS__;
        else globalThis.__ASTA_BAILEYS__ = prev;
    }
});

test('resolveViewOnceTargetJid reads global.vvTargetNumber and falls back to global.owner', () => {
    const prevTarget = globalThis.vvTargetNumber;
    const prevOwner = globalThis.owner;
    try {
        globalThis.vvTargetNumber = '081234567890';
        globalThis.owner = '628999999999';
        assert.equal(resolveViewOnceTargetJid(), '6281234567890@s.whatsapp.net');

        globalThis.vvTargetNumber = '';
        assert.equal(resolveViewOnceTargetJid(), '628999999999@s.whatsapp.net');

        globalThis.owner = '';
        assert.equal(resolveViewOnceTargetJid(), VIEWONCE_TARGET_JID);
    } finally {
        globalThis.vvTargetNumber = prevTarget;
        globalThis.owner = prevOwner;
    }
});
