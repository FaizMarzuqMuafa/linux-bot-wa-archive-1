import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeCommand,
    extractLiteralCases,
    detectFeatures,
    extractStaticDependencies,
    inspectPluginDefinition,
    validatePluginSet,
    shouldCommitPluginSnapshot
} from '../src/utils/plugin-inspector.js';

const execute = async () => true;

test('commands are normalized and constrained to safe command tokens', () => {
    assert.equal(normalizeCommand('  PiNg_2  '), 'ping_2');
    assert.equal(normalizeCommand('.ping'), null);
    assert.equal(normalizeCommand('two words'), null);
    assert.equal(normalizeCommand(22), null);
    assert.deepEqual(extractLiteralCases("switch (cmd) { case 'hello': break; case \"BYE\": break; }"), ['hello', 'bye']);
});

test('plugin contract accepts current runtime command metadata and builds stable ID', () => {
    const result = inspectPluginDefinition({ name: 'Example', category: 'tools', commands: ['Ping', 'pong', 'pg'], execute }, {
        source: 'sock.sendMessage(m.chat, { text: "ok" });',
        fileName: 'tools/example.js',
        folder: 'tools'
    });
    assert.equal(result.ok, true);
    assert.equal(result.id, 'tools/example');
    assert.deepEqual(result.commands, ['ping', 'pong', 'pg']);
    assert.equal(result.registrationStatus, 'registered');
    assert.ok(result.features.some((feature) => feature.id === 'message.send'));
});

test('invalid commands and malformed command metadata are rejected', () => {
    const badValue = inspectPluginDefinition({ commands: ['good', '.bad'], execute }, { fileName: 'tools/a.js', folder: 'tools' });
    assert.equal(badValue.ok, false);
    assert.ok(badValue.errors.some((error) => error.includes('Command tidak valid')));

    const wrongType = inspectPluginDefinition({ commands: 'hello', execute }, { fileName: 'tools/b.js', folder: 'tools' });
    assert.equal(wrongType.ok, false);
    assert.ok(wrongType.errors.some((error) => error.includes('commands harus berupa array')));
});

test('plugins without detectable command metadata remain visible but unregistered', () => {
    const result = inspectPluginDefinition({ execute }, { source: 'module.exports = {};', fileName: 'tools/no-command.js', folder: 'tools' });
    assert.equal(result.ok, true);
    assert.equal(result.registered, false);
    assert.equal(result.registrationStatus, 'unregistered');
    assert.equal(result.commands.length, 0);
});

test('declared capabilities override inferred labels and static imports are detected', () => {
    const features = detectFeatures('sock.sendMessage(m.chat, {});', { manifest: { features: ['custom.render'] } });
    assert.deepEqual(features.map((feature) => feature.id).sort(), ['custom.render', 'message.send']);
    assert.equal(features.find((feature) => feature.id === 'custom.render').source, 'declared');
    assert.deepEqual(extractStaticDependencies("const fs = require('fs'); const axios = require('axios');"), ['axios', 'fs']);
});

test('registry set validation detects new command and plugin ID collisions', () => {
    const invalid = validatePluginSet([
        { id: 'tools/a', fileName: 'tools/a.js', name: 'a', commands: ['ping'] },
        { id: 'tools/a', fileName: 'tools/b.js', name: 'b', commands: ['ping'] }
    ]);
    assert.equal(invalid.filter((item) => item.type === 'duplicate-plugin-id').length, 1);
    assert.equal(invalid.filter((item) => item.type === 'duplicate-command').length, 1);

    const allowed = validatePluginSet([
        { id: 'group/open', fileName: 'group/open.js', commands: ['open'] },
        { id: 'game/sample-open', fileName: 'game/sample-open.js', commands: ['open'] }
    ], { allowedDuplicates: new Map([['open', new Set(['group/open.js', 'game/sample-open.js'])]]) });
    assert.deepEqual(allowed, []);
});


test('manifest commands are used when legacy commands array is intentionally empty', () => {
    const result = inspectPluginDefinition({ commands: [], manifest: { commands: ['frommanifest'] }, execute }, {
        source: 'module.exports = {};', fileName: 'tools/manifest-command.js', folder: 'tools'
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.commands, ['frommanifest']);
    assert.equal(result.commandSource, 'manifest');
});

test('a new duplicate plugin ID with an already-used ID is still detected by issue signature', () => {
    const baseline = validatePluginSet([
        { id: 'tools/a', fileName: 'tools/a.js', commands: ['a'] }
    ]);
    const candidate = validatePluginSet([
        { id: 'tools/a', fileName: 'tools/a.js', commands: ['a'] },
        { id: 'tools/a', fileName: 'tools/b.js', commands: ['b'] }
    ]);
    assert.equal(baseline.length, 0);
    assert.equal(candidate.length, 1);
    assert.equal(candidate[0].type, 'duplicate-plugin-id');
});

test('snapshot reload is fail-safe after a previous good snapshot exists', () => {
    assert.equal(shouldCommitPluginSnapshot(false, [{ error: 'first boot issue' }]), true);
    assert.equal(shouldCommitPluginSnapshot(true, [{ error: 'bad plugin' }]), false);
    assert.equal(shouldCommitPluginSnapshot(true, []), true);
});
