import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('MENU_DEFS folders in menu-registry.js all exist in src/bot/plugins and have no phantom categories', () => {
    const pluginRoot = path.resolve('src/bot/plugins');
    const regSrc = fs.readFileSync(path.resolve('src/services/menu-registry.js'), 'utf8');
    const folderMatches = [...regSrc.matchAll(/folder:\s*['"]([a-z0-9_-]+)['"]/g)].map((m) => m[1]);
    assert.ok(folderMatches.length >= 15, 'Expected curated folder definitions');
    for (const folder of new Set(folderMatches)) {
        assert.equal(
            fs.existsSync(path.join(pluginRoot, folder)),
            true,
            `Missing folder in src/bot/plugins: ${folder}`
        );
    }
    for (const dead of ['clan', 'audio', 'primbon', 'broadcast']) {
        assert.equal(regSrc.includes(`folder: '${dead}'`), false, `Phantom folder still present: ${dead}`);
    }
    assert.equal(regSrc.includes('getCommandBadges'), true);
    assert.equal(regSrc.includes('getCategoryDetails'), true);
});

test('menu.html uses rigid 9:16 dark black-white-yellow tactical layout and preserves template tokens', () => {
    const html = fs.readFileSync(path.resolve('src/games/richgames/menu.html'), 'utf8');
    assert.equal(html.includes('aspect-ratio: 9 / 16'), true);
    assert.equal(html.includes('#dc2626'), true);
    assert.equal(html.includes('#07080a'), true);
    assert.equal(html.includes('/*__MENU_DATA__*/'), true);
    assert.equal(html.includes('%BOTNAME%'), true);
    assert.equal(html.includes('%PREFIX%'), true);
    assert.equal(html.includes('%TOTAL%'), true);
    assert.ok(Buffer.byteLength(html, 'utf8') < 150 * 1024);
});

test('menu-renderer defaults to Interactive Deck (style 1), keeps Rich 9:16 as style 2, and supports category commands + setmenu', () => {
    const rendererSrc = fs.readFileSync(path.resolve('src/services/menu-renderer.js'), 'utf8');
    assert.equal(rendererSrc.includes("key: 'interactive'"), true);
    assert.equal(rendererSrc.includes("key: 'rich'"), true);
    assert.equal(rendererSrc.includes('if (styleId === 2)'), true);
    assert.equal(rendererSrc.includes('buildMainDeckCaption'), true);
    assert.equal(rendererSrc.includes('buildCategoryDeckCaption'), true);
    assert.equal(rendererSrc.includes('buildLocationThumbQuoted'), true);
    assert.equal(rendererSrc.includes('limited_time_offer'), true);
    assert.equal(rendererSrc.includes('cardReply.register'), true);
    assert.equal(rendererSrc.includes("key: 'wide-gif'"), true);
    assert.equal(rendererSrc.includes('if (styleId === 5)'), true);
    for (const dup of ['dual-select', 'offer-card', 'loc-card']) {
        assert.equal(rendererSrc.includes(dup), false, `Duplicate style still present: ${dup}`);
    }

    assert.equal(fs.existsSync(path.resolve('src/bot/plugins/menu/menu-categories.js')), true);
    assert.equal(fs.existsSync(path.resolve('src/bot/plugins/setup/setup-setmenu.js')), true);
});

test('Style 5 wide-gif is inside sendStyledMenu (not dead code in safeSendMessage) and setup commands persist cleanly', () => {
    const rendererSrc = fs.readFileSync(path.resolve('src/services/menu-renderer.js'), 'utf8');
    const safeStart = rendererSrc.indexOf('async function safeSendMessage(');
    const sendStart = rendererSrc.indexOf('async function sendStyledMenu(');
    const style5Idx = rendererSrc.indexOf('if (styleId === 5)');
    assert.ok(safeStart !== -1 && sendStart !== -1 && style5Idx !== -1);
    assert.ok(style5Idx > sendStart, 'Style 5 handler must live inside sendStyledMenu, not safeSendMessage');
    assert.equal(rendererSrc.includes('quoted: verifiedQuoted'), true);
    assert.equal(rendererSrc.includes('gifPlayback: true'), true);

    const setmenuSrc = fs.readFileSync(path.resolve('src/bot/plugins/setup/setup-setmenu.js'), 'utf8');
    assert.equal(setmenuSrc.includes('saveDb'), false, 'setmenu.js must not call non-existent botCtx.saveDb');
    assert.equal(setmenuSrc.includes('saveSettingsNow') || setmenuSrc.includes('database.write'), true);

    const setimgSrc = fs.readFileSync(path.resolve('src/bot/plugins/setup/setup-setimage.js'), 'utf8');
    assert.equal(setimgSrc.includes('saveMainLocalMenuVideo'), true);
});
