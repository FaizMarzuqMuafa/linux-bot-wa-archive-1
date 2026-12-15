import { fileURLToPath as __esm_fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { extractDeclaredCommands, chunkCommands, NAMES_PER_ACTION } from '../src/utils/command-aliases.js';

const ROOT = path.resolve(path.dirname(__esm_fileURLToPath(import.meta.url)), '..');
const PLUGINS = path.join(ROOT, 'src', 'bot', 'plugins');

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!entry.name.startsWith('_')) walk(full, out);
        } else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.startsWith('_')) {
            out.push(full);
        }
    }
    return out;
}

function readDeclarations() {
    return walk(PLUGINS).map((file) => {
        const source = fs.readFileSync(file, 'utf8');
        return {
            rel: path.relative(PLUGINS, file).split(path.sep).join('/'),
            source,
            decl: extractDeclaredCommands(source)
        };
    });
}

// The feature files ARE the source of truth: the standardized triples are declared in `commands`
// itself, so the tests read them back verbatim instead of re-deriving them from a planner.
function collectActions() {
    const actions = [];
    for (const { rel, decl } of readDeclarations()) {
        if (decl.kind === 'none') continue;
        for (const action of chunkCommands(decl.commands)) actions.push({ file: rel, ...action });
    }
    return actions;
}

function actionKey(action) {
    return action.file + '#' + action.canonical;
}

test('every feature file declares whole triples (a multiple of three names)', () => {
    for (const { rel, decl } of readDeclarations()) {
        if (decl.kind === 'none') continue;
        assert.equal(decl.commands.length % NAMES_PER_ACTION, 0, `${rel} must declare whole ${NAMES_PER_ACTION}-name triples`);
    }
});

test('no feature file keeps a legacy commandAliases block', () => {
    for (const { rel, source } of readDeclarations()) {
        assert.ok(!/\bcommandAliases\s*:/.test(source), `${rel} must not keep a legacy commandAliases block`);
    }
});

test('every logical action declares exactly three unique, well-formed names', () => {
    const actions = collectActions();
    assert.ok(actions.length > 0, 'expected at least one logical action');
    for (const action of actions) {
        assert.equal(action.names.length, NAMES_PER_ACTION, `action ${actionKey(action)} must declare three names`);
        assert.equal(new Set(action.names).size, NAMES_PER_ACTION, `action ${actionKey(action)} names must be unique`);
        assert.equal(action.names[0], action.canonical, `action ${actionKey(action)} must list the canonical first`);
        for (const name of action.names) {
            assert.match(name, /^[a-z0-9][a-z0-9_-]{0,63}$/, `name ${name} must be lowercase and space-free`);
        }
    }
});

test('registered names are globally unique across all logical actions', () => {
    const actions = collectActions();
    const owners = new Map();
    for (const action of actions) {
        for (const name of action.names) {
            if (!owners.has(name)) owners.set(name, new Set());
            owners.get(name).add(actionKey(action));
        }
    }
    const collisions = [...owners]
        .filter(([, set]) => set.size > 1)
        .map(([name, set]) => `${name} -> ${[...set].join(', ')}`);
    assert.deepEqual(collisions, [], 'a name must not be shared by two logical actions');
});
