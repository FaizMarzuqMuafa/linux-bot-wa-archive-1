import test from 'node:test';
import assert from 'node:assert/strict';
import { JsSpamGuard, createSpamGuard } from '../src/core/native-bridge.js';
import { pickTarget, formatDuration, recordOutgoing, withResponseTimer } from '../src/core/response-timer.js';

const rec = (msg) => ({ key: { id: 'x' }, msg });
const sticker = rec({ stickerMessage: {} });

for (const [name, make] of [['js', () => new JsSpamGuard(8, 10000, 70)], ['aktif', () => createSpamGuard(8, 10000, 70)]]) {
    test(`spam guard ${name}`, () => {
        const g = make();
        const spam = 'a'.repeat(30);
        const actions = Array.from({ length: 5 }, (_, i) => g.check('u', spam, 1000 + i).action);
        assert.deepEqual(actions, ['allow', 'allow', 'allow', 'allow', 'spam']);
        for (let i = 0; i < 3; i++) g.check('u', '.menu', 2000);
        assert.equal(g.check('u', '.menu', 2000).action, 'rate-limit');
        assert.equal(g.check('u', '.menu', 20000).action, 'allow');
    });
}

test('aturan penempatan keterangan waktu', () => {
    assert.equal(formatDuration(63000), 'Selesai dalam 01 menit 03 detik');
    assert.equal(pickTarget([sticker]).action, 'none');
    assert.equal(pickTarget([rec({ conversation: '⏳ Sedang memproses' }), sticker]).action, 'none');
    assert.equal(pickTarget([rec({ conversation: 'hasil' }), sticker]).action, 'edit');
    assert.equal(pickTarget([rec({ imageMessage: {} })]).action, 'edit');
    assert.equal(pickTarget([sticker, sticker]).action, 'followup');
});

test('respon teks diedit sekali', async () => {
    const calls = [];
    const sock = { sendMessage: async (jid, c) => { calls.push(c); return true; } };
    await withResponseTimer({ sock, chat: 'c', msgId: '1' }, async () => {
        recordOutgoing('c', { id: 'a' }, { conversation: 'halo' });
        recordOutgoing('lain', { id: 'b' }, { conversation: 'ke saluran' });
    });
    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /^halo\n\nSelesai dalam/);
    assert.equal(calls[0].edit.id, 'a');
});
