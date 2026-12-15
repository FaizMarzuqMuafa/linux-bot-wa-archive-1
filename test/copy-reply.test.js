import test from 'node:test';
import assert from 'node:assert/strict';
import { replyWithCopy } from '../src/utils/copy-reply.js';
import chinfo from '../src/bot/plugins/channel/channel-chinfo.js';

test('cekch mengirim tombol salin berisi ID saluran', async () => {
    let sent;
    const sock = {
        sendMessage: async (_, content) => { sent = content; },
        newsletterMetadata: async () => ({ id: '120363000000000009@newsletter', thread_metadata: { name: { text: 'X' } } })
    };
    await chinfo.execute({ sock, m: { chat: 'a@s.whatsapp.net' }, args: ['120363000000000009@newsletter'], usedPrefix: '.', Reply: async () => {} });
    assert.equal(JSON.parse(sent.interactiveButtons[0].buttonParamsJson).copy_code, '120363000000000009@newsletter');
});

test('tombol gagal: tetap kirim teks', async () => {
    let out;
    const ctx = { sock: { sendMessage: async () => { throw new Error('x'); } }, m: {}, Reply: async (t) => { out = t; } };
    await replyWithCopy(ctx, 'halo', [{ value: '1@g.us' }]);
    assert.equal(out, 'halo');
});
