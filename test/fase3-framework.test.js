import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockSock, createMockMessage } from './helpers/mock-sock.js';
import { BoundedTTLCache, checkRateLimit, checkCooldown } from '../src/core/cache.js';
import { checkDeclarativePermissions, runCommandPipeline } from '../src/core/middleware.js';
import { registerSession, tryHandleReply, getSession } from '../src/core/interaction.js';
import { sendText, sendAlbum, sendButtons, sendCarousel } from '../src/services/messenger.js';
import { incMessagesIn, incMessagesOut, getMetricsSnapshot } from '../src/core/metrics.js';

test('BoundedTTLCache evicts oldest entry when maxSize exceeded', () => {
    const cache = new BoundedTTLCache({ maxSize: 10, ttlMs: 60_000 });
    for (let i = 0; i < 12; i++) {
        cache.set(`k${i}`, i);
    }
    assert.equal(cache.size, 10);
    assert.equal(cache.get('k0'), undefined);
    assert.equal(cache.get('k11'), 11);
});

test('checkRateLimit blocks after maxHits within window and checkCooldown tracks active window', () => {
    const key = `rl_${Date.now()}`;
    for (let i = 0; i < 3; i++) {
        const res = checkRateLimit(key, { maxHits: 3, windowMs: 5000 });
        assert.equal(res.limited, false);
    }
    const blocked = checkRateLimit(key, { maxHits: 3, windowMs: 5000 });
    assert.equal(blocked.limited, true);
    assert.ok(blocked.retryAfterMs > 0);

    const cdKey = `cd_${Date.now()}`;
    assert.equal(checkCooldown(cdKey, 5000).active, false);
    assert.equal(checkCooldown(cdKey, 5000).active, true);
});

test('checkDeclarativePermissions enforces owner, group, and admin flags', () => {
    const mPrivate = createMockMessage({ isGroup: false });
    assert.equal(checkDeclarativePermissions({ permissions: { owner: true } }, { m: mPrivate, isCreator: false }).allowed, false);
    assert.equal(checkDeclarativePermissions({ permissions: { owner: true } }, { m: mPrivate, isCreator: true }).allowed, true);
    assert.equal(checkDeclarativePermissions({ permissions: { group: true } }, { m: mPrivate, isCreator: true }).allowed, false);

    const mGroupNonAdmin = createMockMessage({ isGroup: true, isAdmin: false, isBotAdmin: false });
    assert.equal(checkDeclarativePermissions({ permissions: { admin: true } }, { m: mGroupNonAdmin, isCreator: false }).allowed, false);
    assert.equal(checkDeclarativePermissions({ permissions: { botAdmin: true } }, { m: mGroupNonAdmin, isCreator: false }).allowed, false);
});

test('runCommandPipeline handles permission denial, error boundary, and successful dispatch', async () => {
    const replies = [];
    const mockPlugins = [
        { commands: ['secret'], permissions: { owner: true } },
        { commands: ['boom'], cooldownMs: 0 },
        { commands: ['okcmd'], cooldownMs: 0 }
    ];
    const pluginLoader = {
        getLoadedPlugins: () => mockPlugins,
        dispatch: async (cmd) => {
            if (cmd === 'boom') throw new Error('boom failure');
            return true;
        }
    };

    const m = createMockMessage();
    const baseCtx = {
        m,
        isCreator: false,
        isMainOwner: false,
        isPrem: false,
        usedPrefix: '.',
        Reply: async (t) => { replies.push(t); }
    };

    const denied = await runCommandPipeline({
        pluginLoader,
        command: 'secret',
        ctx: baseCtx
    });
    assert.equal(denied.blockedBy, 'permission');

    const errored = await runCommandPipeline({
        pluginLoader,
        command: 'boom',
        ctx: baseCtx
    });
    assert.equal(errored.executed, false);
    assert.ok(replies.some((r) => r.includes('Gagal menjalankan') && r.includes('boom failure')));

    const ok = await runCommandPipeline({
        pluginLoader,
        command: 'okcmd',
        ctx: baseCtx
    });
    assert.equal(ok.executed, true);
});

test('interaction manager handles multi-step wizard and cancellation', async () => {
    const sock = createMockSock();
    const replies = [];
    const Reply = async (t) => replies.push(t);

    registerSession(sock, 'chat1@s.whatsapp.net', 'user1@s.whatsapp.net', {
        data: { step: 1 },
        handler: async ({ body, data, next, done, Reply: r }) => {
            if (data.step === 1) {
                next({ step: 2, name: body });
                await r(`Step 2 for ${body}`);
                return true;
            }
            done();
            await r(`Done: ${data.name} -> ${body}`);
            return true;
        }
    });

    const m1 = createMockMessage({ chat: 'chat1@s.whatsapp.net', sender: 'user1@s.whatsapp.net', body: 'Alfredo' });
    assert.equal(await tryHandleReply(sock, m1, { Reply }), true);
    assert.equal(replies[0], 'Step 2 for Alfredo');

    const m2 = createMockMessage({ chat: 'chat1@s.whatsapp.net', sender: 'user1@s.whatsapp.net', body: 'Confirm' });
    assert.equal(await tryHandleReply(sock, m2, { Reply }), true);
    assert.equal(replies[1], 'Done: Alfredo -> Confirm');
    assert.equal(getSession(sock, 'chat1@s.whatsapp.net', 'user1@s.whatsapp.net'), undefined);
});

import { buildInteractiveButtons, injectInteractiveNodes, buildVerifiedQuoted } from '../src/core/baileys-helper.js';

test('messenger SDK and baileys-helper build standard baileys v7 payloads', async () => {
    const sock = createMockSock();
    await sendText(sock, '123@g.us', 'Halo semua', { mentionAll: true, ai: true });
    await sendAlbum(sock, '123@g.us', [{ image: Buffer.from('x'), caption: 'img1' }]);
    await sendCarousel(sock, '123@g.us', { text: 'Kartu', cards: [{ caption: 'C1' }] });

    const sent = sock.getSentMessages();
    assert.equal(sent.length, 3);
    assert.equal(sent[0].content.mentionAll, true);
    assert.equal(sent[0].content.ai, true);
    assert.equal(sent[1].content.album.length, 1);
    assert.equal(sent[2].content.cards.length, 1);

    const buttons = buildInteractiveButtons([{ text: 'Ya', id: '.ping' }, { text: 'Web', url: 'https://example.com' }]);
    assert.equal(buttons.length, 2);
    assert.equal(buttons[0].name, 'quick_reply');
    assert.equal(buttons[1].name, 'cta_url');

    const msg = { interactiveMessage: { nativeFlowMessage: { buttons } } };
    const groupNodes = injectInteractiveNodes('123@g.us', msg);
    assert.equal(groupNodes.some((n) => n.tag === 'biz'), true);
    assert.equal(groupNodes.some((n) => n.tag === 'bot'), false);

    const privateNodes = injectInteractiveNodes('6281234567890@s.whatsapp.net', msg);
    assert.equal(privateNodes.some((n) => n.tag === 'biz'), true);
    assert.equal(privateNodes.some((n) => n.tag === 'bot' && n.attrs?.biz_bot === '1'), true);
    const vq = buildVerifiedQuoted('ASTA');
    assert.equal(vq.key.participant, '0@s.whatsapp.net');
    assert.equal(vq.key.remoteJid, 'status@broadcast');
    assert.equal(vq.message.contactMessage.displayName, 'ASTA');
    assert.ok(vq.message.contactMessage.vcard.includes('waid=13135550002'));

});

test('metrics snapshot tracks message counters and memory', () => {
    const before = getMetricsSnapshot();
    incMessagesIn();
    incMessagesOut();
    const after = getMetricsSnapshot();
    assert.equal(after.messagesIn, before.messagesIn + 1);
    assert.equal(after.messagesOut, before.messagesOut + 1);
    assert.ok(after.heapUsedMb > 0);
});

import { markMessageProcessed, setActiveSocket, getActiveSocket, getRuntimeConfig } from '../src/core/runtime-state.js';

test('runtime-state deduplicates processed message IDs and tracks active socket', () => {
    const k = `dedup_${Date.now()}`;
    assert.equal(markMessageProcessed(k, 50), false);
    assert.equal(markMessageProcessed(k, 50), true);

    const mock = createMockSock();
    setActiveSocket(mock);
    assert.equal(getActiveSocket(), mock);
    setActiveSocket(null);

    const cfg = getRuntimeConfig();
    assert.ok(cfg.botName);
    assert.ok(cfg.timezone);
});
