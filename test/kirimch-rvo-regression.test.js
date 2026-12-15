import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { normalizeMediaMessageForDownload } from '../src/core/media-download.js';

const makeMediaNode = (overrides = {}) => ({
    url: 'https://mmg.whatsapp.net/v/t62.7118-24/test',
    directPath: '/v/t62.7118-24/test',
    mediaKey: Buffer.from('media-key-material'),
    fileSha256: Buffer.from('file-sha'),
    fileLength: 128,
    mimetype: 'image/jpeg',
    ...overrides
});

test('serializer media normalizer opens View-Once V2 wrappers and raw serializer msg nodes', () => {
    const mediaNode = makeMediaNode();
    const rawWebMessage = {
        key: { id: 'vo-wrap-1', remoteJid: '123@s.whatsapp.net' },
        message: {
            ephemeralMessage: {
                message: {
                    viewOnceMessageV2: {
                        message: { imageMessage: mediaNode }
                    }
                }
            }
        }
    };

    const normalizedWrapped = normalizeMediaMessageForDownload(rawWebMessage);
    assert.equal(normalizedWrapped.node, mediaNode);
    assert.equal(normalizedWrapped.mediaType, 'image');
    assert.equal(normalizedWrapped.mediaKeyName, 'imageMessage');

    const normalizedSerializerNode = normalizeMediaMessageForDownload({
        msg: mediaNode,
        type: 'viewOnceMessageV2'
    });
    assert.equal(normalizedSerializerNode.node, mediaNode);
    assert.equal(normalizedSerializerNode.mediaType, 'image');
});

test('KIRIMCH newsletter upload uses newsletter endpoint and plaintext mediatype stanza', async (t) => {
    const previousBaileys = globalThis.__ASTA_BAILEYS__;
    const previousFetch = globalThis.fetch;
    const sentNodes = [];
    const uploadRequests = [];
    t.after(() => {
        globalThis.__ASTA_BAILEYS__ = previousBaileys;
        globalThis.fetch = previousFetch;
    });

    globalThis.__ASTA_BAILEYS__ = {
        generateWAMessageFromContent: (_jid, message) => ({ key: { id: 'newsletter-media-test-id' }, message }),
        encodeNewsletterMessage: (message) => Buffer.from(JSON.stringify(message))
    };
    globalThis.fetch = async (url, options) => {
        uploadRequests.push({ url: String(url), options });
        return {
            ok: true,
            status: 200,
            json: async () => ({
                direct_path: '/newsletter/newsletter-image/uploaded-media',
                media_id: 'media-handle-test',
                thumbnail_info: {
                    thumbnail_direct_path: '/newsletter/thumbnail/uploaded-thumb',
                    thumbnail_sha256: Buffer.from('thumb-sha').toString('base64')
                }
            })
        };
    };

    const sock = {
        user: { id: 'bot@s.whatsapp.net' },
        query: async () => ({
            content: [{
                tag: 'media_conn',
                attrs: { auth: 'auth token' },
                content: [{ tag: 'host', attrs: { hostname: 'upload.example.test' } }]
            }]
        }),
        sendNode: async (node) => { sentNodes.push(node); }
    };

    const channelSender = await import('../src/services/channel-sender.js');
    await channelSender.relayNewsletterMedia(sock, '123456789012345@newsletter', {
        image: Buffer.from('image-data'),
        mimetype: 'image/jpeg',
        caption: 'newsletter test'
    }, { label: 'test-image' });

    assert.equal(uploadRequests.length, 1);
    const requestUrl = new URL(uploadRequests[0].url);
    assert.match(requestUrl.pathname, /^\/newsletter\/newsletter-image\//);
    assert.equal(requestUrl.searchParams.get('server_thumb_gen'), '1');
    assert.equal(uploadRequests[0].options.method, 'POST');
    assert.equal(sentNodes.length, 1);
    const stanza = sentNodes[0];
    assert.equal(stanza.attrs.type, 'media');
    assert.equal(stanza.attrs.media_id, 'media-handle-test');
    assert.equal(stanza.content[0].tag, 'plaintext');
    assert.equal(stanza.content[0].attrs.mediatype, 'image');
    const encodedMessage = JSON.parse(stanza.content[0].content.toString());
    assert.equal(encodedMessage.imageMessage.directPath, '/newsletter/newsletter-image/uploaded-media');
    assert.equal(encodedMessage.imageMessage.url, undefined);
    assert.equal(encodedMessage.imageMessage.thumbnailDirectPath, '/newsletter/thumbnail/uploaded-thumb');
    assert.deepEqual(
        Buffer.from(encodedMessage.imageMessage.fileEncSha256.data),
        Buffer.from(encodedMessage.imageMessage.fileSha256.data),
        'raw newsletter hash must populate fileEncSha256 when the upload response omits it'
    );
});


test('KIRIMCH newsletter audio/PTT and video use matching newsletter upload paths and plaintext media classes', async (t) => {
    const previousBaileys = globalThis.__ASTA_BAILEYS__;
    const previousFetch = globalThis.fetch;
    const sentNodes = [];
    const uploadPaths = [];
    t.after(() => {
        globalThis.__ASTA_BAILEYS__ = previousBaileys;
        globalThis.fetch = previousFetch;
    });

    globalThis.__ASTA_BAILEYS__ = {
        generateWAMessageFromContent: (_jid, message) => ({ key: { id: `newsletter-${sentNodes.length}` }, message }),
        encodeNewsletterMessage: (message) => Buffer.from(JSON.stringify(message))
    };
    globalThis.fetch = async (url) => {
        uploadPaths.push(new URL(String(url)).pathname);
        return {
            ok: true,
            status: 200,
            json: async () => ({ direct_path: `/newsletter/upload-${uploadPaths.length}`, media_id: `handle-${uploadPaths.length}` })
        };
    };
    const sock = {
        query: async () => ({
            content: [{ tag: 'media_conn', attrs: { auth: 'auth' }, content: [{ tag: 'host', attrs: { hostname: 'upload.example.test' } }] }]
        }),
        sendNode: async (node) => { sentNodes.push(node); }
    };
    const channelSender = await import('../src/services/channel-sender.js');

    await channelSender.relayNewsletterMedia(sock, '123456789012345@newsletter', {
        audio: Buffer.from('opus-audio'), mimetype: 'audio/ogg; codecs=opus', ptt: true
    }, { mediaTypeOverride: 'ptt', label: 'test-ptt' });
    await channelSender.relayNewsletterMedia(sock, '123456789012345@newsletter', {
        video: Buffer.from('mp4-video'), mimetype: 'video/mp4'
    }, { label: 'test-video' });

    assert.match(uploadPaths[0], /^\/newsletter\/newsletter-audio\//);
    assert.match(uploadPaths[1], /^\/newsletter\/newsletter-video\//);
    assert.equal(sentNodes[0].content[0].attrs.mediatype, 'audio');
    assert.equal(sentNodes[1].content[0].attrs.mediatype, 'video');
    assert.equal(JSON.parse(sentNodes[0].content[0].content.toString()).audioMessage.ptt, true);
});

test('Opus conversion keeps .ogg source and output on distinct files', async (t) => {
    const tempRoot = fs.mkdtempSync(path.join(path.dirname(new URL(import.meta.url).pathname), '.tmp-ffmpeg-test-'));
    const fakeFfmpeg = path.join(tempRoot, 'ffmpeg-fake.mjs');
    const previousFfmpegPath = process.env.FFMPEG_PATH;
    t.after(() => {
        if (previousFfmpegPath === undefined) delete process.env.FFMPEG_PATH;
        else process.env.FFMPEG_PATH = previousFfmpegPath;
        fs.rmSync(tempRoot, { recursive: true, force: true });
    });

    fs.writeFileSync(fakeFfmpeg, `#!/usr/bin/env node\nimport fs from 'node:fs';\nconst args = process.argv.slice(2);\nconst inputIndex = args.indexOf('-i');\nconst input = args[inputIndex + 1];\nconst output = args[args.length - 1];\nif (!input || !output || input === output) process.exit(22);\nif (!fs.existsSync(input)) process.exit(23);\nfs.writeFileSync(output, Buffer.concat([Buffer.from('OggS'), Buffer.alloc(512)]));\n`);
    fs.chmodSync(fakeFfmpeg, 0o755);
    process.env.FFMPEG_PATH = fakeFfmpeg;

    const channelSender = await import('../src/services/channel-sender.js');
    const result = await channelSender.convertToOpusVn(Buffer.from('ogg-source-payload'), 'ogg');
    assert.equal(result.ptt, true);
    assert.equal(result.mimetype, 'audio/ogg; codecs=opus');
    assert.equal(result.buffer.subarray(0, 4).toString(), 'OggS');
});

test('KIRIMCH relayNewsletterMedia uses plaintext upload (not sock.sendMessage) for image/video/document on official Baileys', async (t) => {
    const previousBaileys = globalThis.__ASTA_BAILEYS__;
    const previousFetch = globalThis.fetch;
    const sentNodes = [];
    const nativeCalls = [];
    t.after(() => {
        globalThis.__ASTA_BAILEYS__ = previousBaileys;
        globalThis.fetch = previousFetch;
    });

    globalThis.__ASTA_BAILEYS__ = {
        __isCustomBaileysFork: false,
        generateWAMessageFromContent: (_jid, message) => ({ key: { id: `nl-media-${sentNodes.length}` }, message }),
        encodeNewsletterMessage: (message) => Buffer.from(JSON.stringify(message))
    };
    globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ direct_path: '/newsletter/newsletter-image/raw-ok', media_id: 'handle-raw-1' })
    });

    const sock = {
        user: { id: 'bot@s.whatsapp.net' },
        sendMessage: async (jid, payload) => {
            nativeCalls.push({ jid, payload });
            return { key: { id: 'should-not-be-called' } };
        },
        query: async () => ({
            content: [{ tag: 'media_conn', attrs: { auth: 'auth' }, content: [{ tag: 'host', attrs: { hostname: 'upload.example.test' } }] }]
        }),
        sendNode: async (node) => { sentNodes.push(node); }
    };

    const channelSender = await import('../src/services/channel-sender.js');
    await channelSender.relayNewsletterMedia(sock, '123456789012345@newsletter', {
        image: Buffer.from('raw-image'),
        mimetype: 'image/jpeg',
        caption: 'test'
    }, { label: 'test-image-with-sendMessage' });

    assert.equal(nativeCalls.length, 0, 'sock.sendMessage must not be called for @newsletter media on official Baileys');
    assert.equal(sentNodes.length, 1);
    assert.equal(sentNodes[0].content[0].attrs.mediatype, 'image');
});
