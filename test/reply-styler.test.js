import test from 'node:test';
import assert from 'node:assert/strict';
import replyStyler from '../src/services/reply-styler.js';
import setreply from '../src/bot/plugins/setup/setup-setreply.js';
import { createMockSock } from './helpers/mock-sock.js';

test('reply-styler exposes only 2 requested styles and builds Document Greeting (style 2) payload cleanly', async () => {
    assert.equal(replyStyler.REPLY_STYLES.length, 2);
    assert.equal(replyStyler.resolveReplyStyleInput('1'), 1);
    assert.equal(replyStyler.resolveReplyStyleInput('2'), 2);
    assert.equal(replyStyler.resolveReplyStyleInput('doc'), 2);
    assert.equal(replyStyler.resolveReplyStyleInput('3'), null);
    assert.equal(replyStyler.resolveReplyStyleInput('plain'), null);

    const mockMsg = { chat: '628123@s.whatsapp.net', text: '.totalfitur', key: { id: 'm1' } };

    // Style 1: Meta AI Verified
    const s1 = await replyStyler.buildStyledReplyPayload('Halo', { m: mockMsg, settings: { replyStyle: 1 } });
    assert.equal(s1.payload.text, 'Halo');
    assert.equal(s1.quoted.key.participant, '0@s.whatsapp.net');
    assert.ok(s1.quoted.message.contactMessage.vcard.includes('13135550002'));

    // Style 2: Document Greeting + Verified (matching screenshot style)
    const s2 = await replyStyler.buildStyledReplyPayload('Total Fitur Bot : 420', { m: mockMsg, settings: { replyStyle: 2 } });
    assert.equal(s2.payload.mimetype, 'image/png');
    assert.equal(s2.payload.fileLength, 102400);
    assert.equal(s2.payload.caption, 'Total Fitur Bot : 420');
    assert.ok(['Selamat Pagi', 'Selamat Siang', 'Selamat Sore', 'Selamat Malam'].includes(s2.payload.fileName));
    assert.ok(Buffer.isBuffer(s2.payload.document));
    assert.equal(s2.quoted.key.participant, '0@s.whatsapp.net');
    assert.equal(s2.quoted.message.conversation, '.totalfitur');

    // makeReplyThumbBuffer rejects oversized raw buffers when sharp/canvas absent, accepts small <=45KB buffers
    const smallBuf = Buffer.alloc(1024, 1);
    const resizedSmall = await replyStyler.makeReplyThumbBuffer(smallBuf);
    assert.ok(Buffer.isBuffer(resizedSmall));
});

test('setreply plugin persists replyStyle into global.db.settings', async () => {
    const prevStyle = global.db?.settings?.replyStyle;
    try {
        const sock = createMockSock();
        const replies = [];
        const ctx = {
            sock,
            m: { chat: '6287899151000@s.whatsapp.net', key: { id: 'k1' } },
            isCreator: true,
            isMainOwner: true,
            usedPrefix: '.',
            text: '2',
            Reply: async (txt) => { replies.push(txt); return txt; }
        };

        await setreply.execute(ctx);
        assert.equal(global.db.settings.replyStyle, 2);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].includes('Document Greeting'), true);
    } finally {
        if (global.db?.settings) {
            if (prevStyle === undefined) delete global.db.settings.replyStyle;
            else global.db.settings.replyStyle = prevStyle;
        }
    }
});
