import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import * as messageCapture from '../src/services/message-capture.js';
import * as channelSender from '../src/services/channel-sender.js';

test('messageCapture captures upsert, update, history, and resolves LID/PN cross-lookup', () => {
    messageCapture.clearCapturedMessages();
    global.lidMap = global.lidMap || {};
    global.phoneToLidMap = global.phoneToLidMap || {};
    global.lidMap['998877665544332'] = '628111222333';
    global.phoneToLidMap['628111222333'] = '998877665544332';

    const upserted = messageCapture.captureUpsert({}, {
        type: 'notify',
        messages: [
            {
                key: { id: 'cap-msg-1', remoteJid: '998877665544332@lid', fromMe: false },
                pushName: 'Budi',
                messageTimestamp: 1700000000,
                message: { conversation: 'Halo dari LID' }
            }
        ]
    });
    assert.equal(upserted, 1);

    const byPn = messageCapture.getCapturedRawMessage('628111222333@s.whatsapp.net', 'cap-msg-1');
    assert.equal(byPn?.message?.conversation, 'Halo dari LID');

    const updated = messageCapture.captureUpdates({}, [
        {
            key: { id: 'cap-msg-1', remoteJid: '998877665544332@lid' },
            update: { status: 3 }
        }
    ]);
    assert.equal(updated, 1);

    const hist = messageCapture.captureHistorySet({}, {
        syncType: 'INITIAL_BOOTSTRAP',
        messages: [
            {
                key: { id: 'cap-hist-1', remoteJid: '120363000000000@g.us', participant: '628123456789@s.whatsapp.net' },
                message: { extendedTextMessage: { text: 'Pesan riwayat' } }
            }
        ]
    });
    assert.equal(hist, 1);

    const recent = messageCapture.getRecentCapturedMessages({ query: 'Halo' });
    assert.equal(recent.length, 1);
    assert.equal(recent[0].status, 3);

    const stats = messageCapture.getCaptureStats();
    assert.equal(stats.rawCached >= 2, true);
    assert.equal(stats.totalUpserts >= 1, true);
    assert.equal(stats.totalHistory >= 1, true);
    messageCapture.clearCapturedMessages();
});

test('bot.js connection hardening includes cacheable key store, cachedGroupMetadata, and messageCapture hooks', () => {
    const botSrc = fs.readFileSync(path.join(process.cwd(), 'src/core/bot.js'), 'utf8');
    assert.equal(botSrc.includes('makeCacheableSignalKeyStore'), true);
    assert.equal(botSrc.includes('cachedGroupMetadata'), true);
    assert.equal(botSrc.includes('getConnectionHealth'), true);
    assert.equal(botSrc.includes('messageCapture.captureUpsert'), true);
    assert.equal(botSrc.includes('messageCapture.captureUpdates'), true);
    assert.equal(botSrc.includes('messageCapture.captureHistorySet'), true);
});

test('KIRIMCH relayNewsletterMedia encodes audioMessage with seconds and 64-byte waveform', async (t) => {
    const previousBaileys = globalThis.__ASTA_BAILEYS__;
    const previousFetch = globalThis.fetch;
    const sentNodes = [];
    t.after(() => {
        globalThis.__ASTA_BAILEYS__ = previousBaileys;
        globalThis.fetch = previousFetch;
    });

    globalThis.__ASTA_BAILEYS__ = {
        generateWAMessageFromContent: (_jid, message) => ({ key: { id: 'nl-audio-wf-1' }, message }),
        encodeNewsletterMessage: (message) => Buffer.from(JSON.stringify(message))
    };
    globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ direct_path: '/newsletter/newsletter-audio/test-1', media_id: 'handle-audio-1' })
    });

    const sock = {
        user: { id: 'bot@s.whatsapp.net' },
        query: async () => ({
            content: [{ tag: 'media_conn', attrs: { auth: 'auth' }, content: [{ tag: 'host', attrs: { hostname: 'upload.example.test' } }] }]
        }),
        sendNode: async (node) => { sentNodes.push(node); }
    };

    const waveform = Buffer.alloc(64, 50);
    await channelSender.relayNewsletterMedia(sock, '123456789012345@newsletter', {
        audio: Buffer.from('OggS-opus-audio'),
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
        seconds: 12,
        waveform
    }, { mediaTypeOverride: 'ptt', label: 'test-ptt-waveform' });

    assert.equal(sentNodes.length, 1);
    const encoded = JSON.parse(sentNodes[0].content[0].content.toString());
    assert.equal(encoded.audioMessage.ptt, true);
    assert.equal(encoded.audioMessage.seconds, 12);
    assert.equal(encoded.audioMessage.mimetype, 'audio/ogg; codecs=opus');
    assert.equal(encoded.audioMessage.waveform.data.length, 64);
});

test('KIRIMCH relayNewsletterMedia uses native Baileys sendMessage when __isCustomBaileysFork is active', async (t) => {
    const previousBaileys = globalThis.__ASTA_BAILEYS__;
    t.after(() => {
        globalThis.__ASTA_BAILEYS__ = previousBaileys;
    });

    globalThis.__ASTA_BAILEYS__ = {
        __isCustomBaileysFork: true,
        __baileysSource: 'custom-baileys-fork'
    };

    const calls = [];
    const sock = {
        sendMessage: async (jid, payload) => {
            calls.push({ jid, payload });
            return { key: { id: 'native-nl-1' } };
        }
    };

    const waveform = Buffer.alloc(64, 42);
    const res = await channelSender.relayNewsletterMedia(sock, '123456789012345@newsletter', {
        audio: Buffer.from('OggS-opus-audio'),
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
        seconds: 9,
        waveform
    }, {
        contextInfo: { isForwarded: true },
        label: 'test-native-baileys'
    });

    assert.equal(res.key.id, 'native-nl-1');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].jid, '123456789012345@newsletter');
    assert.equal(calls[0].payload.ptt, true);
    assert.equal(calls[0].payload.seconds, 9);
    assert.equal(calls[0].payload.waveform.length, 64);
    assert.equal(calls[0].payload.contextInfo.isForwarded, true);
});
