#!/usr/bin/env node

import assert from 'node:assert/strict';
import makeWASocket, * as baileys from '../src/core/baileys.js';

const requiredExports = [
    'useMultiFileAuthState',
    'useSqliteAuthState',
    'DisconnectReason',
    'fetchLatestBaileysVersion',
    'generateMessageID',
    'delay',
    'Browsers',
    'jidNormalizedUser',
    'proto',
    'getBinaryNodeChildren',
    'getBinaryNodeChild',
    'generateWAMessageContent',
    'generateForwardMessageContent',
    'prepareWAMessageMedia',
    'areJidsSameUser',
    'extractMessageContent',
    'downloadContentFromMessage',
    'generateWAMessageFromContent',
    'encodeNewsletterMessage',
    'jidDecode',
    'generateWAMessage',
    'toBuffer',
    'getContentType',
    'getDevice'
];

assert.equal(typeof makeWASocket, 'function', 'Baileys adapter default export must be the socket factory.');
assert.equal(baileys.baileys.__isCustomBaileysFork, false, 'Official WhiskeySockets/Baileys must disable __isCustomBaileysFork flag.');

for (const name of requiredExports) {
    assert.ok(name in baileys, 'Missing baileys export: ' + name);
    assert.notEqual(baileys[name], undefined, 'baileys export is undefined: ' + name);
}

assert.equal(typeof baileys.Browsers.ubuntu, 'function', 'Browsers.ubuntu preset must be available.');
assert.equal(typeof baileys.proto.WebMessageInfo.create, 'function', 'WebMessageInfo.create must be available.');
assert.equal(typeof baileys.proto.Message.AlbumMessage, 'function', 'proto.Message.AlbumMessage must be available.');
assert.equal(typeof baileys.useMultiFileAuthState, 'function', 'useMultiFileAuthState must be available.');
assert.equal(typeof baileys.useSqliteAuthState, 'function', 'useSqliteAuthState must be available.');

console.log('Baileys (WhiskeySockets/Baileys) ESM adapter smoke check: PASS');
console.log('Verified ' + (requiredExports.length + 1) + ' named/default API exports.');
