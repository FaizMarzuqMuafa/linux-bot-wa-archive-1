import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { SidecarSupervisor } from '../src/core/sidecar-supervisor.js';
import {
    sha256Hex,
    scoreSpamSignal,
    createMessageDeduper,
    getNativeBridgeInfo
} from '../src/core/native-bridge.js';
import { getMediaBridgeStatus } from '../src/services/media-bridge.js';
import { getAiBridgeStatus } from '../src/services/ai-bridge.js';

test('native-bridge sha256Hex, scoreSpamSignal, and MessageDeduper work deterministically', () => {
    const hash = sha256Hex('asta');
    assert.equal(hash.length, 64);
    assert.equal(sha256Hex('asta'), hash);

    assert.equal(scoreSpamSignal('halo kak', 1), 0);
    assert.ok(scoreSpamSignal('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 6) >= 70);
    assert.ok(scoreSpamSignal('https://a.com https://b.com https://c.com', 5) >= 60);

    const deduper = createMessageDeduper(100, 60000);
    assert.equal(deduper.checkAndMark('msg-1', 1000), false);
    assert.equal(deduper.checkAndMark('msg-1', 2000), true);
    assert.equal(deduper.checkAndMark('msg-1', 70000), false);

    const info = getNativeBridgeInfo();
    assert.ok(info.source === 'js-fallback' || info.source.startsWith('rust-napi:'));
});

test('SidecarSupervisor starts, checks health, sleeps on idle, and stops cleanly', async () => {
    const server = http.createServer((req, res) => {
        if (req.url === '/health') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'ok' }));
            return;
        }
        res.writeHead(404);
        res.end();
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
        const sup = new SidecarSupervisor();
        const svc = sup.register('mock-worker', {
            command: process.execPath,
            args: ['-e', 'setInterval(() => {}, 1000)'],
            httpUrl: `http://127.0.0.1:${port}`,
            healthPath: '/health',
            idleTimeoutMs: 120,
            autoRestart: false
        });

        const started = await svc.start();
        assert.equal(started, true);
        assert.equal(svc.isReady(), true);

        await new Promise((r) => setTimeout(r, 250));
        assert.equal(svc.status, 'sleeping');
        assert.equal(svc.isReady(), false);

        await sup.stopAll('shutdown');
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});

test('media-bridge and ai-bridge expose valid status metadata', () => {
    const media = getMediaBridgeStatus();
    assert.equal(typeof media.binaryPresent, 'boolean');
    assert.ok(media.service && media.service.name === 'go-media');

    const ai = getAiBridgeStatus();
    assert.equal(ai.appPresent, true);
    assert.ok(ai.idleSleepMs >= 1000);
});

test('Python AI Worker app.py compiles cleanly with python3 py_compile', () => {
    execFileSync('python3', ['-m', 'py_compile', 'engines/python-ai/app.py'], { stdio: 'pipe' });
});
