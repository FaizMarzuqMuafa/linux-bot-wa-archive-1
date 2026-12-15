import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, getDisplayPrefix } from '../src/core/prefix.js';
import { checkDeclarativePermissions } from '../src/core/middleware.js';

const validCmds = new Set(['menu', 'ping', 'backup']);

test('multi prefix mode rejects unprefixed normal chat messages', () => {
    const res = parseCommand('menu', validCmds, { prefixMode: 'multi', prefix: '.' }, false, false);
    assert.equal(res.isCmd, false);
    assert.equal(res.command, '');
});

test('multi prefix mode accepts prefixed commands and button replies without prefix', () => {
    const prefixed = parseCommand('.menu halo', validCmds, { prefixMode: 'multi', prefix: '.' }, false, false);
    assert.equal(prefixed.isCmd, true);
    assert.equal(prefixed.command, 'menu');
    assert.equal(prefixed.usedPrefix, '.');

    const btn = parseCommand('menu', validCmds, { prefixMode: 'multi', prefix: '.' }, false, true);
    assert.equal(btn.isCmd, true);
    assert.equal(btn.command, 'menu');
    assert.equal(btn.usedPrefix, '.');
});

test('noprefix mode still accepts unprefixed commands', () => {
    const res = parseCommand('ping', validCmds, { prefixMode: 'noprefix' }, false, false);
    assert.equal(res.isCmd, true);
    assert.equal(res.command, 'ping');
});

test('getDisplayPrefix returns active prefix for multi/single and empty for noprefix', () => {
    assert.equal(getDisplayPrefix({ prefixMode: 'multi', prefix: '.' }), '.');
    assert.equal(getDisplayPrefix({ prefixMode: 'single', prefix: '!' }), '!');
    assert.equal(getDisplayPrefix({ prefixMode: 'noprefix', prefix: '.' }), '');
});

test('checkDeclarativePermissions enforces mainOwner separately from owner/isCreator', () => {
    const plugin = { permissions: { mainOwner: true } };
    const denied = checkDeclarativePermissions(plugin, { isCreator: true, isMainOwner: false, m: {} });
    assert.equal(denied.allowed, false);

    const allowed = checkDeclarativePermissions(plugin, { isCreator: true, isMainOwner: true, m: {} });
    assert.equal(allowed.allowed, true);
});
