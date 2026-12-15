import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildMessageForensics,
    safeJsonStringify,
    toExactNumericString
} from '../src/services/messageForensics.js';
import forensicPlugin from '../src/bot/plugins/owner/owner-forensic.js';

test('owner-forensic plugin declares metadata/q/parser commands and owner permission', () => {
    assert.equal(forensicPlugin.category, 'owner');
    assert.deepEqual(forensicPlugin.commands, ['metadata', 'q', 'parser']);
    assert.equal(forensicPlugin.permissions?.owner, true);
});

test('safeJsonStringify handles circular references, BigInt, Long, Map/Set, and Buffers safely', () => {
    const obj = {
        big: 9007199254740993n,
        longVal: { low: 1734163200, high: 0, unsigned: true },
        smallBuf: Buffer.from([1, 2, 3, 4]),
        largeBuf: Buffer.alloc(128, 0xab),
        mapVal: new Map([['a', 1]]),
        setVal: new Set(['x', 'y'])
    };
    obj.self = obj;

    const json = safeJsonStringify(obj, 2);
    const parsed = JSON.parse(json);

    assert.equal(parsed.big, '9007199254740993');
    assert.equal(parsed.longVal, '1734163200');
    assert.equal(parsed.smallBuf.bytes, 4);
    assert.equal(parsed.smallBuf.hex, '01020304');
    assert.equal(parsed.largeBuf.bytes, 128);
    assert.ok(parsed.largeBuf.hexPreview.endsWith('...'));
    assert.deepEqual(parsed.mapVal, { a: 1 });
    assert.deepEqual(parsed.setVal, ['x', 'y']);
    assert.equal(parsed.self, '[Circular Reference]');
    assert.equal(toExactNumericString({ low: -1, high: -1, unsigned: false }), '-1');
});

test('buildMessageForensics unwraps nested wrappers, extracts media crypto, waveform, and LID mapping', async () => {
    const mockSock = {
        user: { id: '628111111111@s.whatsapp.net' },
        signalRepository: {
            lidMapping: {
                getPNForLID: async (lid) => (lid === '123456789@lid' ? '6281234567890@s.whatsapp.net' : null)
            }
        },
        groupMetadata: async () => ({
            subject: 'Grup Test Forensik',
            owner: '628111111111@s.whatsapp.net',
            addressingMode: 'lid',
            ephemeralDuration: 86400,
            restrict: true,
            announce: false,
            participants: [
                { id: '123456789@lid', admin: 'admin' }
            ]
        })
    };

    const rawMsg = {
        key: {
            remoteJid: '120363000000000000@g.us',
            participant: '123456789@lid',
            id: '3EB0123456789ABCDEF0',
            fromMe: false
        },
        messageTimestamp: { low: 1734163200, high: 0, unsigned: true },
        status: 4,
        pushName: 'Tester',
        message: {
            ephemeralMessage: {
                message: {
                    viewOnceMessageV2: {
                        message: {
                            audioMessage: {
                                mimetype: 'audio/ogg; codecs=opus',
                                seconds: 12,
                                ptt: true,
                                directPath: '/v/t62.7117-24/12345_enc',
                                mediaKey: Buffer.alloc(32, 0x11),
                                fileSha256: Buffer.alloc(32, 0x22),
                                fileEncSha256: Buffer.alloc(32, 0x33),
                                waveform: { type: 'Buffer', data: [10, 50, 100, 20] },
                                contextInfo: {
                                    isForwarded: true,
                                    forwardingScore: 7
                                }
                            }
                        }
                    }
                }
            }
        }
    };

    const report = await buildMessageForensics(mockSock, rawMsg, { includeRawProtobuf: false });

    assert.equal(report.envelopeAndRouting.chatType, 'group');
    assert.equal(report.envelopeAndRouting.resolvedLidOrPn, '6281234567890@s.whatsapp.net');
    assert.match(report.stanzaForensics.forensicSignature, /Baileys/);
    assert.deepEqual(report.protobufStructure.wrapperChain, ['ephemeralMessage', 'viewOnceMessageV2']);
    assert.equal(report.protobufStructure.flags.isViewOnce, true);
    assert.equal(report.protobufStructure.flags.isEphemeral, true);
    assert.equal(report.protobufStructure.coreMessageType, 'audioMessage');
    assert.equal(report.mediaForensics.cdnAndCrypto.cdnFullUrl, 'https://mmg.whatsapp.net/v/t62.7117-24/12345_enc');
    assert.equal(report.mediaForensics.cdnAndCrypto.mediaKey.bytes, 32);
    assert.equal(report.mediaForensics.audioWaveformStats.samples, 4);
    assert.equal(report.mediaForensics.audioWaveformStats.peakAmplitude, 100);
    assert.equal(report.contextForensics.forwarding.isFrequentlyForwarded, true);
    assert.equal(report.groupContext.senderRole, 'admin');
    assert.equal(report.rawWAMessage, undefined);
});

test('buildMessageForensics decodes interactive buttonParamsJson and protects groupMetadata timeout', async () => {
    const hangingSock = {
        groupMetadata: async () => new Promise(() => {})
    };

    const rawMsg = {
        key: {
            remoteJid: '120363000000000001@g.us',
            participant: '628999999999@s.whatsapp.net',
            id: '3A123456789012345678',
            fromMe: false
        },
        messageTimestamp: 1734163200,
        message: {
            interactiveMessage: {
                body: { text: 'Pilih aksi' },
                nativeFlowMessage: {
                    buttons: [
                        {
                            name: 'quick_reply',
                            buttonParamsJson: JSON.stringify({ display_text: 'Gas', id: '.menu' })
                        }
                    ]
                }
            }
        }
    };

    const report = await buildMessageForensics(hangingSock, rawMsg, {
        includeRawProtobuf: false,
        groupTimeoutMs: 50
    });

    assert.equal(report.specialPayloadForensics.kind, 'interactiveNativeFlow');
    assert.deepEqual(report.specialPayloadForensics.buttons[0].params, { display_text: 'Gas', id: '.menu' });
    assert.match(report.groupContext.note, /timeout/i);
});
