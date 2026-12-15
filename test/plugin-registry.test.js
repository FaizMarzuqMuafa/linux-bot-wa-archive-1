import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPluginRegistry } from '../src/utils/plugin-registry.js';

test('registry counts plugins, categories, commands and disabled aliases', () => {
    const result = buildPluginRegistry([
        { name: 'alpha', category: 'tools', fileName: 'tools/a.js', commands: ['Ping', 'ping', 'help'] },
        { name: 'beta', category: 'group', fileName: 'group/b.js', commands: ['ping', 'kick'] }
    ], ['kick']);
    assert.equal(result.totalPlugins, 2);
    assert.equal(result.totalCategories, 2);
    assert.equal(result.totalCommands, 3);
    assert.equal(result.conflicts.length, 1);
    assert.equal(result.conflicts[0].command, 'ping');
    assert.equal(result.plugins.find((plugin) => plugin.name === 'beta').enabled, true);
    assert.deepEqual(result.plugins.find((plugin) => plugin.name === 'beta').disabledCommands, ['kick']);
    const fullyDisabled = buildPluginRegistry([{ name: 'off', category: 'tools', commands: ['offcmd'] }], ['offcmd']);
    assert.equal(fullyDisabled.plugins[0].enabled, false);
});

test('registry handles empty and malformed input safely', () => {
    const result = buildPluginRegistry(null, null);
    assert.equal(result.totalPlugins, 0);
    assert.equal(result.totalCommands, 0);
    assert.deepEqual(result.conflicts, []);
});


test('registry distinguishes partial, disabled, degraded, and unregistered plugins', () => {
    const result = buildPluginRegistry([
        { id: 'tools/partial', name: 'partial', category: 'tools', commands: ['a', 'b'] },
        { id: 'tools/off', name: 'off', category: 'tools', commands: ['c'] },
        { id: 'tools/degraded', name: 'degraded', category: 'tools', commands: ['d'], dependencies: { missingRequired: ['sharp'] } },
        { id: 'tools/empty', name: 'empty', category: 'tools', commands: [], registrationStatus: 'unregistered' }
    ], ['b', 'c']);
    const byName = Object.fromEntries(result.plugins.map((plugin) => [plugin.name, plugin]));
    assert.equal(byName.partial.status, 'partial');
    assert.equal(byName.off.status, 'disabled');
    assert.equal(byName.degraded.status, 'degraded');
    assert.equal(byName.empty.status, 'unregistered');
    assert.equal(byName.empty.enabled, false);
    assert.equal(byName.empty.ready, false);
    assert.equal(result.registeredPlugins, 3);
    assert.equal(result.unregisteredPlugins, 1);
    assert.equal(result.statusCounts.partial, 1);
    assert.equal(result.statusCounts.disabled, 1);
    assert.equal(result.statusCounts.degraded, 1);
    assert.equal(result.statusCounts.unregistered, 1);
});

test('registry aggregates declared and inferred feature signals separately', () => {
    const result = buildPluginRegistry([
        { name: 'alpha', category: 'tools', commands: ['a'], features: [{ id: 'message.send', label: 'Send', source: 'declared' }] },
        { name: 'beta', category: 'tools', commands: ['b'], features: [{ id: 'message.send', label: 'Send', source: 'inferred' }] }
    ]);
    assert.equal(result.featureCount, 1);
    assert.equal(result.features[0].pluginCount, 2);
    assert.equal(result.features[0].declaredCount, 1);
    assert.equal(result.features[0].inferredCount, 1);
});
