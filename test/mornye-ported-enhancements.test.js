import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cobaltPool from '../src/services/cobalt-pool.js';
import assetManager from '../src/services/asset-manager.js';

test('cobaltPool detects supported services and resolves with cooldown on failing instances', async () => {
    cobaltPool._reset();
    assert.equal(cobaltPool.serviceOf('https://youtu.be/dQw4w9WgXcQ'), 'youtube');
    assert.equal(cobaltPool.serviceOf('https://x.com/user/status/123'), 'twitter');
    assert.equal(cobaltPool.supports('https://example.com/file.zip'), false);

    let postCalls = 0;
    const mockHttp = {
        async get() {
            return {
                data: [
                    { api: 'bad.example', protocol: 'https', online: true, score: 100, services: { youtube: true } },
                    { api: 'good.example', protocol: 'https', online: true, score: 80, services: { youtube: true } }
                ]
            };
        },
        async post(url) {
            postCalls++;
            if (url.includes('bad.example')) {
                return { status: 401, data: { error: { code: 'error.api.auth.jwt.missing' } } };
            }
            return { status: 200, data: { status: 'tunnel', url: 'https://cdn.good.example/video.mp4', filename: 'video.mp4' } };
        }
    };

    const result = await cobaltPool.resolve('https://youtu.be/dQw4w9WgXcQ', { httpClient: mockHttp });
    assert.equal(result.instance, 'good.example');
    assert.equal(result.url, 'https://cdn.good.example/video.mp4');
    assert.equal(postCalls, 2);

    // bad.example should now be on cooldown, so next pick skips it
    const picked = await cobaltPool.pick('youtube', { httpClient: mockHttp });
    assert.deepEqual(picked.map((i) => i.api), ['good.example']);
});

test('assetManager safely resolves local assets, caches buffers, and cleans old tmp files', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'asta-asset-test-'));
    try {
        const assetFile = path.join(tmpRoot, 'sample.txt');
        fs.writeFileSync(assetFile, 'hello-asta', 'utf8');

        assert.equal(assetManager.hasAsset('sample.txt', tmpRoot), true);
        assert.equal(assetManager.hasAsset('../etc/passwd', tmpRoot), false);
        assert.equal(assetManager.getAssetBuffer('sample.txt', tmpRoot).toString('utf8'), 'hello-asta');

        const oldTmp = path.join(tmpRoot, 'old.tmp');
        const newTmp = path.join(tmpRoot, 'new.tmp');
        fs.writeFileSync(oldTmp, 'old');
        fs.writeFileSync(newTmp, 'new');
        const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
        fs.utimesSync(oldTmp, twoHoursAgo, twoHoursAgo);

        const res = assetManager.cleanupTmpDir({ dir: tmpRoot, maxAgeMs: 60 * 60 * 1000 });
        assert.equal(res.removed, 1);
        assert.equal(fs.existsSync(oldTmp), false);
        assert.equal(fs.existsSync(newTmp), true);
    } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
});

import richTools from '../src/services/rich-tools.js';

test('richTools builds self-contained interactive HTML cards with XSS escaping', () => {
    const calc = richTools.buildCalcHtml();
    const pomo = richTools.buildPomodoroHtml();
    const conv = richTools.buildConverterHtml();
    const note = richTools.buildNoteHtml(['<script>alert(1)</script>']);
    const prof = richTools.buildProfileHtml({ name: '<img src=x onerror=alert(1)>', number: '628123', role: 'Owner' });

    for (const html of [calc, pomo, conv, note, prof]) {
        assert.match(html, /^<!DOCTYPE html>/);
        assert.doesNotMatch(html, /inset:/);
    }
    assert.doesNotMatch(note, /<script>alert\(1\)<\/script>/);
    assert.doesNotMatch(prof, /<img src=x/);
});

test('richTools buildCalcHtml uses CSP-safe pure parser without eval/Function', () => {
    const html = richTools.buildCalcHtml();
    assert.equal(/Function\s*\(|\beval\s*\(/.test(html), false);
    assert.equal(richTools.evaluateCalcExpression('2+3*4'), '14');
    assert.equal(richTools.evaluateCalcExpression('(2+3)*4'), '20');
    assert.equal(richTools.evaluateCalcExpression('50%'), '0.5');
    assert.equal(richTools.evaluateCalcExpression('200*15%'), '30');
    assert.equal(richTools.evaluateCalcExpression('-5+12.5'), '7.5');
    assert.equal(richTools.evaluateCalcExpression('10/0'), 'Error');
    assert.equal(richTools.evaluateCalcExpression('1.2.3+1'), 'Error');
});
