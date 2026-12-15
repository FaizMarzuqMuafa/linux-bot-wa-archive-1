import test from 'node:test';
import assert from 'node:assert/strict';
import { JsSpamGuard, createSpamGuard } from '../src/core/native-bridge.js';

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

