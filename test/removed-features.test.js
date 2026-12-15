import { fileURLToPath as __esm_fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(__esm_fileURLToPath(import.meta.url)), '..');
const exists = (relative) => fs.existsSync(path.join(root, relative));

test('Cloner/Jadibot handlers are completely removed', () => {
    assert.equal(exists('src/bot/handlers/jadibot.js'), false);
    assert.equal(exists('src/handlers/jadibot.js'), false);
});

test('Cloner, roleplay, sound and level-up notification plugins are absent', () => {
    for (const relative of [
        'src/bot/plugins/cloner',
        'src/bot/plugins/menu/menu-cloner.js',
        'src/bot/plugins/group/levelupnotif.js',
        'src/bot/plugins/roleplay/roleplay.js',
        'src/bot/plugins/fun/sound.js',
        'src/bot/plugins/menu/menu-roleplay.js'
    ]) assert.equal(exists(relative), false, relative);
});

test('command dispatcher no longer awards automatic XP or exposes clone manager', () => {
    const source = fs.readFileSync(path.join(root, 'src/bot/handlers/command.js'), 'utf8');
    for (const token of ['HITORI_RPG', 'grantCommandExp', 'initRpgUser', 'cekcloner']) {
        assert.equal(source.includes(token), false, token);
    }
});

test('removed features are absent from generated menu content and routing', () => {
    const menuSource = fs.readFileSync(path.join(root, 'src/bot/handlers/menu.js'), 'utf8');
    const menuRoute = fs.readFileSync(path.join(root, 'src/bot/plugins/menu/menu-menu.js'), 'utf8');
    const renderer = fs.readFileSync(path.join(root, 'src/services/menu-renderer.js'), 'utf8');
    for (const source of [menuSource, menuRoute, renderer]) {
        assert.equal(/menuroleplay|menu-roleplay|global\.menuroleplay/i.test(source), false);
    }
    assert.equal(menuSource.includes('sound1 - sound200'), false);
});
