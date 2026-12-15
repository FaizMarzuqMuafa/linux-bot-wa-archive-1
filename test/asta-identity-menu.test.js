import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import identity, { buildDefaultMessages } from '../src/config/identity.js';

test('identity.js memiliki tagline dan theme Black Clover / Anti-Magic', () => {
    assert.equal(identity.project.name, 'ASTA');
    assert.ok(identity.project.tagline.includes('5-Leaf Grimoire'));
    assert.ok(identity.bot.theme.includes('Black Clover'));

    const msgs = buildDefaultMessages('ASTA', '');
    assert.ok(msgs.wait.includes('ASTA / ANTI-MAGIC PROSES'));
    assert.ok(msgs.owner.includes('Grimoire'));

    const customMsgs = buildDefaultMessages('MyBot', 'CUSTOM');
    assert.ok(customMsgs.wait.startsWith('CUSTOM /'));
});

test('banner.js dan ai-ai.js menerapkan identitas ASTA Black Clover', () => {
    const bannerSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'core', 'banner.js'), 'utf8');
    assert.ok(bannerSrc.includes('#DC2626'));
    assert.ok(bannerSrc.includes('tagline'));

    const aiSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'bot', 'plugins', 'ai', 'ai-ai.js'), 'utf8');
    assert.ok(aiSrc.includes('Black Clover'));
    assert.ok(aiSrc.includes('personaPrompt'));
});

test('menu-registry.js dan menu.html mendukung foto brand menuv2 kiri atas dengan fallback teks', () => {
    const html = fs.readFileSync(path.join(process.cwd(), 'src', 'games', 'richgames', 'menu.html'), 'utf8');
    assert.ok(html.includes('<!--__BRAND_SLOT__-->'));
    assert.ok(html.includes('.brand-photo'));
    assert.ok(html.includes('--yellow: #dc2626'));

    const regSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'services', 'menu-registry.js'), 'utf8');
    assert.ok(regSrc.includes('brandImageDataUri'));
    assert.ok(regSrc.includes('<img class="brand-photo"'));
    assert.ok(regSrc.includes('SYS // MENU DECK 9:16'));
});

test('menu-renderer.js menggunakan aset khusus menuv1..menuv5 dan readmore + centang biru di menuv5', () => {
    const rendererSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'services', 'menu-renderer.js'), 'utf8');
    assert.ok(rendererSrc.includes("['menuv1.mp4', 'menuv1.gif']"));
    assert.ok(rendererSrc.includes("['menuv2.jpg', 'menuv2.png', 'menuv2.jpeg']"));
    assert.ok(rendererSrc.includes("['menuv3.jpg', 'menuv3.jpeg']"));
    assert.ok(rendererSrc.includes("['menuv3.png', 'menuv3.jpg', 'menuv3.jpeg']"));
    assert.ok(rendererSrc.includes("['menuv4.mp4', 'menuv4.gif']"));
    assert.ok(rendererSrc.includes("['menuv5.mp4', 'menuv5.gif']"));
    assert.ok(rendererSrc.includes('makeVerifiedQuoted(botname, m, false)'));
    assert.ok(rendererSrc.includes('String.fromCharCode(8206).repeat(4001)'));
});

test('owner-upstatus.js dan owner-kirimch.js mendukung media utama, GIF, dan dokumen resolusi asli', async () => {
    const mod = await import('../src/bot/plugins/owner/owner-upstatus.js');
    assert.equal(mod.getMaxStatusMB(), 100);
    assert.deepEqual(mod.detectStatusMediaKind({ type: 'documentMessage', mime: 'image/png', msg: { fileName: 'foto.png' } }), {
        kind: 'image',
        mimetype: 'image/png',
        isDocumentOriginal: true
    });
    assert.deepEqual(mod.detectStatusMediaKind({ type: 'documentMessage', mime: 'video/mp4', msg: { fileName: 'vid.mp4' } }), {
        kind: 'video',
        mimetype: 'video/mp4',
        isDocumentOriginal: true
    });
    assert.deepEqual(mod.detectStatusMediaKind({ type: 'audioMessage', mime: 'audio/mpeg', msg: {} }), {
        kind: 'audio',
        mimetype: 'audio/mpeg',
        isDocumentOriginal: false
    });

    const jids = mod.collectStatusJidList({ user: { id: '62811111111:2@s.whatsapp.net' } }, {
        participants: [{ id: '62822222222@s.whatsapp.net' }, { id: '12345@g.us' }]
    });
    assert.ok(jids.includes('62811111111@s.whatsapp.net'));
    assert.ok(jids.includes('62822222222@s.whatsapp.net'));
    assert.ok(!jids.includes('12345@g.us'));
    assert.equal(mod.normalizeUserJid('9988776655@lid'), '9988776655@lid');

    const kcSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'bot', 'plugins', 'owner', 'owner-kirimch.js'), 'utf8');
    assert.ok(kcSrc.includes("mediaKind = isPtv ? 'ptv' : isGif ? 'gif'"));
    const csSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'services', 'channel-sender.js'), 'utf8');
    assert.ok(csSrc.includes("kind === 'gif'"));
});

test('owner-upstatus.js tidak mencampur @lid ke statusJidList dan channel-sender.js punya fallback JSON.parse', async () => {
    const upMod = await import('../src/bot/plugins/owner/owner-upstatus.js');
    global.lidMap = { ...(global.lidMap || {}), "777888999000": "628555666777" };
    const jids = upMod.collectStatusJidList(
        { user: { id: "62811111111:1@s.whatsapp.net", lid: "123123123123@lid" } },
        { participants: [{ id: "777888999000@lid" }, { id: "999999999999@lid" }] }
    );
    assert.ok(jids.includes("62811111111@s.whatsapp.net"));
    assert.ok(jids.includes("628555666777@s.whatsapp.net"));
    assert.ok(!jids.some((j) => j.endsWith("@lid")));

    const chMod = await import('../src/services/channel-sender.js');
    const meta = await chMod.default.resolveChannelMetadata({
        newsletterMetadata: async () => { throw new SyntaxError('Unexpected token \x27\x27, "z12036340"... is not valid JSON'); },
        newsletterFetchAllParticipating: async () => ({
            "120363400000000000@newsletter": {
                id: "120363400000000000@newsletter",
                name: "ASTA Test CH",
                invite: "0029Vb5fse6Fi8xUSdIjI53X",
                role: "ADMIN"
            }
        })
    }, "https://whatsapp.com/channel/0029Vb5fse6Fi8xUSdIjI53X");
    assert.equal(meta.id, "120363400000000000@newsletter");
    assert.equal(meta.name, "ASTA Test CH");
    assert.equal(meta.isConfirmedAdmin, true);
});
