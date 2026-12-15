import test from 'node:test';
import assert from 'node:assert/strict';
import {
    parseTwoEmojis,
    emojiToCodepointHex,
    buildGstaticCandidateUrls
} from '../src/services/emojimix.js';

test('parseTwoEmojis memisahkan emoji dengan +, |, spasi, maupun berdempetan termasuk variation selector', () => {
    assert.deepEqual(parseTwoEmojis('😎+😂'), { emoji1: '😎', emoji2: '😂' });
    assert.deepEqual(parseTwoEmojis('🥺|👉'), { emoji1: '🥺', emoji2: '👉' });
    assert.deepEqual(parseTwoEmojis('🔥 😀'), { emoji1: '🔥', emoji2: '😀' });
    assert.deepEqual(parseTwoEmojis('❤️🔥'), { emoji1: '❤️', emoji2: '🔥' });
});

test('emojiToCodepointHex dan buildGstaticCandidateUrls menghasilkan URL Emoji Kitchen yang valid', () => {
    assert.equal(emojiToCodepointHex('❤️', { stripFe0f: true }), 'u2764');
    assert.equal(emojiToCodepointHex('❤️', { stripFe0f: false }), 'u2764-ufe0f');
    assert.equal(emojiToCodepointHex('😎'), 'u1f60e');

    const urls = buildGstaticCandidateUrls('😎', '😂');
    assert.ok(urls.length > 0);
    assert.ok(urls.some((u) => u.endsWith('/u1f60e/u1f60e_u1f602.png')));
    assert.ok(urls.some((u) => u.endsWith('/u1f602/u1f602_u1f60e.png')));
});
