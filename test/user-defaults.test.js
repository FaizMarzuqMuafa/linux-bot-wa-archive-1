import test from 'node:test';
import assert from 'node:assert/strict';
import { initRpgUser } from '../src/services/progression.js';

test('legacy user initializer preserves RPG economy and inventory defaults only', () => {
    const user = {
        exp: 980,
        level: 12,
        role: 'Captain',
        catexp: 5,
        money: 2500,
        diamond: 3
    };

    const initialized = initRpgUser(user);
    assert.equal(initialized, user);
    assert.equal(user.health, 100);
    assert.equal(user.money, 2500);
    assert.equal(user.bank, 0);
    assert.equal(user.potion, 10);
    assert.equal(user.diamond, 3);
    assert.equal(Object.hasOwn(user, 'exp'), false);
    assert.equal(Object.hasOwn(user, 'level'), false);
    assert.equal(Object.hasOwn(user, 'role'), false);
    assert.equal(Object.hasOwn(user, 'catexp'), false);
});

test('initializer remains idempotent and does not overwrite existing inventory', () => {
    const user = { health: 40, money: 700, bank: 300, potion: 2, sword: 1 };
    initRpgUser(user);
    initRpgUser(user);
    assert.equal(user.health, 40);
    assert.equal(user.money, 700);
    assert.equal(user.bank, 300);
    assert.equal(user.potion, 2);
    assert.equal(user.sword, 1);
});
