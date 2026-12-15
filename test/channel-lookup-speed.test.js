import test from 'node:test';
import assert from 'node:assert/strict';
import * as ch from '../src/services/channel-manager.js';

const ref = ch.parseChannelRef('https://whatsapp.com/channel/0029VaSpeedTest');
const reply = (md) => ({ tag: 'iq', attrs: {}, content: [{ tag: 'result', attrs: {}, content: Buffer.from(JSON.stringify({ data: { xwa2_newsletter: md } })) }] });

test('parser membaca data.xwa2_newsletter lengkap', async () => {
    const sock = {
        newsletterMetadata: async () => { throw new SyntaxError('Unexpected token is not valid JSON'); },
        query: async () => reply({ id: '120363000000000001@newsletter', thread_metadata: { name: { text: 'Kanal' }, subscribers_count: '7' } })
    };
    const md = await ch.getChannelMetadata(sock, ref);
    assert.equal(md.name, 'Kanal');
    assert.equal(md.subs, 7);
});

test('server diam: menyerah di bawah 3 detik', async () => {
    const hang = () => new Promise(() => {});
    const start = Date.now();
    await assert.rejects(ch.getChannelMetadata({ newsletterMetadata: hang, query: hang }, ref), /timed out/);
    assert.ok(Date.now() - start < 3000);
});

test('respons non-JSON berisi ID: nama dan pengikut diambil dari halaman publik', async (t) => {
    const real = globalThis.fetch;
    t.after(() => { globalThis.fetch = real; });
    globalThis.fetch = async () => ({
        ok: true,
        text: async () => '<meta property="og:title" content="FallZx &amp; Co" /><meta property="og:description" content="Channel &#x2022; 10K followers &#x2022; halo" />'
    });
    const sock = {
        newsletterMetadata: async (type) => { throw new SyntaxError(type + ' is not valid JSON'); },
        query: async () => ({ tag: 'iq', content: Buffer.from('\x00\x01120363186130999681@newsletter') })
    };
    const md = await ch.getChannelMetadata(sock, ch.parseChannelRef('https://whatsapp.com/channel/0029VaWebTest'));
    assert.equal(md.id, '120363186130999681@newsletter');
    assert.equal(md.name, 'FallZx & Co');
    assert.equal(md.subsText, '10K');
    assert.equal(md.partial, true);
});
