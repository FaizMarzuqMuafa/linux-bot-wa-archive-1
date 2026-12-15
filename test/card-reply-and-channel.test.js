import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import * as cardReply from '../src/services/card-reply.js';
import * as chMgr from '../src/services/channel-manager.js';
import { extractDeclaredCommands } from '../src/utils/command-aliases.js';
import chinfoPlugin from '../src/bot/plugins/channel/channel-chinfo.js';
import chfollowPlugin from '../src/bot/plugins/channel/channel-chfollow.js';
import chmutePlugin from '../src/bot/plugins/channel/channel-chmute.js';
import reactchPlugin from '../src/bot/plugins/channel/channel-reactch.js';

test('cardReply registers quick_reply buttons and resolves numeric/keyword replies', () => {
    const btns = [
        {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({ display_text: '▸ Putar (Audio)', id: '.ytmp3 https://youtu.be/abc' })
        },
        {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({ display_text: 'Unduh Video', id: '.ytmp4 https://youtu.be/abc' })
        }
    ];
    const labels = cardReply.register('CARD-MSG-1', btns);
    assert.equal(labels.length, 2);

    const mockMsg = { quoted: { id: 'CARD-MSG-1' } };
    assert.equal(cardReply.resolve(mockMsg, '1'), '.ytmp3 https://youtu.be/abc');
    assert.equal(cardReply.resolve(mockMsg, 'audio'), '.ytmp3 https://youtu.be/abc');
    assert.equal(cardReply.resolve(mockMsg, '2'), '.ytmp4 https://youtu.be/abc');
    assert.equal(cardReply.resolve(mockMsg, 'tidakada'), null);
});

test('channel-manager parses invite links, message links, and newsletter JIDs', () => {
    assert.deepEqual(
        chMgr.parseChannelRef('https://whatsapp.com/channel/0029VaAbCdEfGhIj/456'),
        { type: 'invite', code: '0029VaAbCdEfGhIj', serverId: '456' }
    );
    assert.deepEqual(
        chMgr.parseChannelRef('120363123456789012@newsletter'),
        { type: 'jid', jid: '120363123456789012@newsletter', serverId: null }
    );
    assert.equal(chMgr.parseChannelRef('bukan-link'), null);
});

test('channel plugins and richpaint follow 3-name command contract and permissions', () => {
    for (const p of [chinfoPlugin, chfollowPlugin, chmutePlugin, reactchPlugin]) {
        assert.equal(p.commands.length % 3, 0, `${p.name} must have multiple of 3 commands`);
    }
    const richpaintSrc = fs.readFileSync(
        path.resolve('src/bot/plugins/richgame/richgame-richpaint.js'),
        'utf8'
    );
    const decl = extractDeclaredCommands(richpaintSrc);
    assert.equal(decl.kind, 'literal');
    assert.equal(decl.commands.length % 3, 0);
    assert.ok(decl.commands.includes('richpaint'));

    assert.equal(chfollowPlugin.permissions?.owner, true);
    assert.equal(chmutePlugin.permissions?.owner, true);
    assert.equal(reactchPlugin.permissions?.owner, true);
});

test('colortest.html and dam.html have valid non-duplicate DOM IDs', () => {
    const ct = fs.readFileSync(path.resolve('src/games/richgames/colortest.html'), 'utf8');
    assert.ok(ct.includes('id="word"'));
    assert.ok(!ct.includes('id="wb"'));

    const dam = fs.readFileSync(path.resolve('src/games/richgames/dam.html'), 'utf8');
    assert.equal((dam.match(/\bid="cw"/g) || []).length, 1);
    assert.equal((dam.match(/\bid="cb"/g) || []).length, 1);
});

test('all 37 richgames HTML files have doctype, viewport, unique IDs, and no dead canvas CSS', () => {
    const dir = path.resolve('src/games/richgames');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort();
    assert.equal(files.length, 37);

    for (const f of files) {
        const txt = fs.readFileSync(path.join(dir, f), 'utf8');
        assert.match(txt, /<!doctype\s+html>/i, `${f} missing <!doctype html>`);
        assert.match(txt, /<meta\s+name=["']viewport["']/i, `${f} missing viewport meta`);
        const ids = [...txt.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
        assert.equal(new Set(ids).size, ids.length, `${f} has duplicate IDs`);
        if (/\bcanvas\s*\{/.test(txt)) {
            assert.match(txt, /<canvas\b/i, `${f} has dead canvas CSS without <canvas>`);
        }
    }
});

test('channel-manager resolves JID via fallback when newsletterMetadata throws non-JSON parse error', async () => {
    const jidRef = chMgr.parseChannelRef('120363181234567890@newsletter/456');
    assert.deepEqual(jidRef, { type: 'jid', jid: '120363181234567890@newsletter', serverId: '456' });

    const reacted = [];
    const sock = {
        newsletterMetadata: async () => {
            throw new SyntaxError('Unexpected token \x1a, "z12036318"... is not valid JSON');
        },
        newsletterFetchAllParticipating: async () => ([
            { id: '120363181234567890@newsletter', invite: '0029VaTestCode', name: 'Test CH' }
        ]),
        newsletterReactMessage: async (jid, serverId, emoji) => {
            reacted.push({ jid, serverId, emoji });
        }
    };

    const ref = chMgr.parseChannelRef('https://whatsapp.com/channel/0029VaTestCode/789');
    const res = await chMgr.reactChannelMessage(sock, ref, '🔥');
    assert.equal(res.jid, '120363181234567890@newsletter');
    assert.equal(res.serverId, '789');
    assert.equal(reacted.length, 1);
    assert.match(chMgr.explainChannelError(new SyntaxError('Unexpected token "", "z12036318"... is not valid JSON')), /non-JSON/i);
});

test('getChannelMetadata (.cekch) recovers JID from non-JSON error and fetches jid metadata', async () => {
    const sock = {
        newsletterMetadata: async (mode, key) => {
            if (mode === 'invite') {
                throw new SyntaxError('Unexpected token \x1a, "z120363181234567890"... is not valid JSON');
            }
            if (mode === 'jid' && key === '120363181234567890@newsletter') {
                return {
                    id: '120363181234567890@newsletter',
                    thread_metadata: {
                        name: { text: 'Channel Publik ASTA' },
                        subscribers_count: 420
                    }
                };
            }
            return null;
        }
    };
    const ref = chMgr.parseChannelRef('https://whatsapp.com/channel/0029VaPublicOnly');
    const md = await chMgr.getChannelMetadata(sock, ref);
    assert.equal(md.id, '120363181234567890@newsletter');
    assert.equal(md.name, 'Channel Publik ASTA');
    assert.equal(md.subs, 420);
});

test('getChannelMetadata falls back to raw w:mex query when newsletterMetadata fails JSON.parse', async () => {
    const sock = {
        generateMessageTag: () => 'tag-1',
        newsletterMetadata: async () => {
            throw new SyntaxError('Unexpected token \x1a, "z12036318"... is not valid JSON');
        },
        query: async (stanza) => {
            if (stanza?.attrs?.xmlns === 'w:mex') {
                return {
                    tag: 'iq',
                    content: [{
                        tag: 'result',
                        content: Buffer.from('\x01z' + JSON.stringify({
                            data: {
                                xwa2_newsletter_metadata: {
                                    id: '120363189988776655@newsletter',
                                    thread_metadata: {
                                        name: { text: 'ASTA Official MEX' },
                                        subscribers_count: 9001
                                    }
                                }
                            }
                        }), 'utf8')
                    }]
                };
            }
            return null;
        }
    };

    const ref = chMgr.parseChannelRef('https://whatsapp.com/channel/0029VaMexFallback');
    const md = await chMgr.getChannelMetadata(sock, ref);
    assert.equal(md.id, '120363189988776655@newsletter');
    assert.equal(md.name, 'ASTA Official MEX');
    assert.equal(md.subs, 9001);
});
