import test from 'node:test';
import assert from 'node:assert/strict';
import plugin from '../src/bot/plugins/group/group-cekidgc.js';

async function run(args, m, sock = {}) {
    let out;
    await plugin.execute({ sock, m, args, usedPrefix: '.', Reply: async (t) => { out = t; } });
    return out;
}

test('cekidgc di dalam grup dan lewat link', async () => {
    assert.match(await run([], { isGroup: true, chat: '1203@g.us' }), /1203@g\.us/);
    const sock = { groupGetInviteInfo: async () => ({ id: '999@g.us', subject: 'Tes' }) };
    assert.match(await run(['https://chat.whatsapp.com/AbCdEfGhIjKl'], {}, sock), /999@g\.us/);
    assert.match(await run([], {}), /Ketik di dalam grup/);
});
