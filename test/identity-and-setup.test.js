import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import astaIdentity, { createDefaultIdentity, buildDefaultMessages, resolveMessageHeader } from '../src/config/identity.js';
import * as botCtx from '../src/core/context.js';
import setauthor from '../src/bot/plugins/setup/setup-setauthor.js';
import setemail from '../src/bot/plugins/setup/setup-setemail.js';
import setchannel from '../src/bot/plugins/setup/setup-setchannel.js';
import setheader from '../src/bot/plugins/setup/setup-setheader.js';
import { createMockSock } from './helpers/mock-sock.js';

test('ASTA v2.0.0 brand refactoring and foundation cleanliness are consistent', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
    assert.equal(pkg.name, 'asta');
    assert.equal(pkg.version, '2.1.1');
    assert.equal(fs.existsSync(path.join(process.cwd(), 'assets/media/lincyung-tech.svg')), false);

    const baileysSrc = fs.readFileSync(path.join(process.cwd(), 'src/core/baileys.js'), 'utf8');
    assert.equal(baileysSrc.includes('__ASTA_BAILEYS__'), true);
    assert.equal(baileysSrc.includes('__LINCYUNG_BAILEYS__'), false);

    const ceksetupSrc = fs.readFileSync(path.join(process.cwd(), 'src/bot/plugins/setup/setup-ceksetup.js'), 'utf8');
    for (const label of ['Email Owner', 'Author Stiker', 'Header Pesan', 'Channel Nama', 'Channel URL', 'Channel ID']) {
        assert.equal(ceksetupSrc.includes(label), true, `ceksetup.js should include ${label}`);
    }
});

test('identity.js exposes complete defaults and dynamic message builder', () => {
    const cloned = createDefaultIdentity();
    assert.equal(cloned.project.name, 'ASTA');
    assert.equal(cloned.project.version, '2.1.1');
    assert.equal(cloned.bot.name, 'Asta');
    assert.equal(cloned.owner.number, '6287899151000');
    assert.equal(cloned.channel.id, '120363404671217497@newsletter');
    assert.equal(Object.isFrozen(astaIdentity), true);

    assert.equal(resolveMessageHeader('CustomBot', ''), 'CUSTOMBOT');
    assert.equal(resolveMessageHeader('CustomBot', 'MY HEADER'), 'MY HEADER');
    const msgs = buildDefaultMessages('NovaBot', '');
    assert.equal(msgs.owner.startsWith('NOVABOT / '), true);
    assert.equal(msgs.wait.startsWith('NOVABOT / '), true);
});

test('applyIdentityOverrides updates runtime config, cpanelEmail, and global.mess', () => {
    const prevConfig = structuredClone(botCtx.getMainConfig());
    const prevMess = global.mess ? { ...global.mess } : {};
    const prevCpanel = global.cpanelEmail ? { ...global.cpanelEmail } : {};

    try {
        botCtx.applyIdentityOverrides({
            botname: 'Asta Prime',
            author: 'Tester Author',
            email: 'tester@asta.tech',
            messHeader: 'PRIME',
            channel: { name: 'Prime CH', url: 'https://whatsapp.com/channel/0029VbTest', id: '123456789@newsletter' }
        });

        const id = botCtx.getBotIdentity();
        assert.equal(id.botname, 'Asta Prime');
        assert.equal(id.author, 'Tester Author');
        assert.equal(id.email, 'tester@asta.tech');
        assert.equal(id.channel.name, 'Prime CH');
        assert.equal(global.cpanelEmail.defaultEmail, 'tester@asta.tech');
        assert.equal(global.mess.owner.startsWith('PRIME / '), true);
    } finally {
        Object.assign(botCtx.getMainConfig(), prevConfig);
        global.mess = prevMess;
        global.cpanelEmail = prevCpanel;
    }
});

test('new setup plugins (setauthor, setemail, setchannel, setheader) persist to database and settings.js', async () => {
    const settingsPath = path.join(process.cwd(), 'settings.js');
    const origSettings = fs.readFileSync(settingsPath, 'utf8');
    const prevConfig = structuredClone(botCtx.getMainConfig());
    const prevMess = global.mess ? { ...global.mess } : {};
    const prevOverrides = global.db?.settings?.identityOverrides
        ? structuredClone(global.db.settings.identityOverrides)
        : undefined;

    try {
        const sock = createMockSock();
        const replies = [];
        const baseCtx = {
            sock,
            m: { chat: '6287899151000@s.whatsapp.net', key: { id: 'k1' } },
            isCreator: true,
            isMainOwner: true,
            usedPrefix: '.',
            example: (ex) => `Contoh: ${ex}`,
            Reply: async (txt) => { replies.push(txt); return txt; }
        };

        await setauthor.execute({ ...baseCtx, text: 'Clover Author' });
        assert.equal(botCtx.getMainConfig().author, 'Clover Author');

        await setemail.execute({ ...baseCtx, text: 'owner@asta.tech' });
        assert.equal(botCtx.getMainConfig().email, 'owner@asta.tech');

        await setchannel.execute({
            ...baseCtx,
            text: 'Asta Official | https://whatsapp.com/channel/0029VbTest123 | 120363999999999@newsletter'
        });
        assert.equal(botCtx.getMainConfig().channel.name, 'Asta Official');
        assert.equal(botCtx.getMainConfig().channel.id, '120363999999999@newsletter');

        await setheader.execute({ ...baseCtx, text: 'ASTA PRO' });
        assert.equal(botCtx.getMainConfig().messHeader, 'ASTA PRO');
        assert.equal(global.mess.done.startsWith('ASTA PRO / '), true);
        assert.equal(replies.length, 4);

        assert.equal(global.db.settings.identityOverrides.author, 'Clover Author');
        assert.equal(global.db.settings.identityOverrides.email, 'owner@asta.tech');
        assert.equal(global.db.settings.identityOverrides.channel.name, 'Asta Official');
    } finally {
        fs.writeFileSync(settingsPath, origSettings, 'utf8');
        Object.assign(botCtx.getMainConfig(), prevConfig);
        global.mess = prevMess;
        if (global.db?.settings) {
            if (prevOverrides === undefined) delete global.db.settings.identityOverrides;
            else global.db.settings.identityOverrides = prevOverrides;
        }
    }
});
