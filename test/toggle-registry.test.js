import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BOT_TOGGLE_ITEMS,
    GROUP_TOGGLE_ITEMS,
    parseToggleTargets,
    applyToggleBatch
} from '../src/services/toggle-registry.js';

test('parseToggleTargets mendukung multi-angka, rentang, preset blok, dan alias tanpa duplikat', () => {
    const r1 = parseToggleTargets('1, 2, 3, 2');
    assert.deepEqual(r1.items.map((i) => i.num), [1, 2, 3]);
    assert.deepEqual(r1.unknown, []);

    const r2 = parseToggleTargets('4, 10, 2, 13-15');
    assert.deepEqual(r2.items.map((i) => i.num), [4, 10, 2, 13, 14, 15]);

    const r3 = parseToggleTargets('allbot');
    assert.equal(r3.items.length, BOT_TOGGLE_ITEMS.length);

    const r4 = parseToggleTargets('allgrup');
    assert.equal(r4.items.length, GROUP_TOGGLE_ITEMS.length);

    const r5 = parseToggleTargets('welcome, 999');
    assert.deepEqual(r5.items.map((i) => i.key), ['welcome']);
    assert.deepEqual(r5.unknown, ['999']);
});

test('applyToggleBatch memisahkan izin blok Bot (Owner) dan blok Grup (Admin/Owner)', () => {
    global.db = { settings: {}, groups: {} };
    const chatId = '123456@g.us';

    // Admin grup (bukan owner) mencoba menyalakan blok Bot (1) dan blok Grup (13=welcome, 15=antilink)
    const adminRes = applyToggleBatch({
        rawText: '1, 13, 15',
        enabled: true,
        isCreator: false,
        isGroup: true,
        isAdmin: true,
        chatId
    });
    assert.deepEqual(adminRes.updated.map((i) => i.num), [13, 15]);
    assert.equal(adminRes.denied.length, 1);
    assert.equal(adminRes.denied[0].item.num, 1);
    assert.equal(global.db.groups[chatId].welcome, true);
    assert.equal(global.db.groups[chatId].antilink, true);
    assert.notEqual(global.db.settings.autoread, true);

    // Owner di Private Chat mencoba blok Bot (1, 4) dan blok Grup (13)
    const ownerPcRes = applyToggleBatch({
        rawText: '1, 4, 13',
        enabled: true,
        isCreator: true,
        isGroup: false,
        isAdmin: false,
        chatId: '628111@s.whatsapp.net'
    });
    assert.deepEqual(ownerPcRes.updated.map((i) => i.num), [1, 4]);
    assert.equal(ownerPcRes.denied.length, 1);
    assert.equal(ownerPcRes.denied[0].item.num, 13);
    assert.equal(global.db.settings.autoread, true);
    assert.equal(global.db.settings.antidelete, true);
});
