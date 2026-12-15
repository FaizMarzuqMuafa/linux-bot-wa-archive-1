import test from 'node:test';
import assert from 'node:assert/strict';
import {
    decodeHtmlEntities,
    stripHtml,
    parseMorsoFactsHtml,
    parseTebakRecehHtml,
    parseWikipediaUnusualHtml,
    parseFutureMeHtml,
    parseJudgeBookHtml,
    parseApodHtml
} from '../src/services/scrapers/quirky.mjs';

import alasanPlugin from '../src/bot/plugins/extras/extras-alasan.js';
import faktaunikPlugin from '../src/bot/plugins/extras/extras-faktaunik.js';
import tebakrecehPlugin from '../src/bot/plugins/extras/extras-tebakreceh.js';
import komikgeekPlugin from '../src/bot/plugins/extras/extras-komikgeek.js';
import artikelanehPlugin from '../src/bot/plugins/extras/extras-artikelaneh.js';
import suratmasadepanPlugin from '../src/bot/plugins/extras/extras-suratmasadepan.js';
import bukuanehPlugin from '../src/bot/plugins/extras/extras-bukuaneh.js';
import angkasaPlugin from '../src/bot/plugins/extras/extras-angkasa.js';

test('decodeHtmlEntities and stripHtml clean tags and entities safely', () => {
    const clean = stripHtml('<p>Hello &amp; <b>world</b> &#39;test&#39;!<br/>Line 2</p>');
    assert.equal(clean, "Hello & world 'test'!\nLine 2");
    assert.equal(decodeHtmlEntities('&ldquo;Asta&rdquo; &ndash; v2.1.1'), '“Asta” – v2.1.1');
});

test('parseMorsoFactsHtml extracts categorized facts and skips UI prompts', () => {
    const html = `
        <div>Science Facts</div>
        <p>Unwound end to end, the DNA inside all of your cells combined would stretch for astronomical distances.</p>
        <p>What is a random fact generator?</p>
        <div>History Facts</div>
        <p>The printing press predates the first true newspaper by roughly 150 years.</p>
    `;
    const facts = parseMorsoFactsHtml(html);
    assert.equal(facts.length, 2);
    assert.equal(facts[0].category, 'Science');
    assert.equal(facts[1].category, 'History');
});

test('parseTebakRecehHtml parses Indonesian question-answer pairs', () => {
    const html = `
        <ul>
            <li>Sayur apa yang susah move on? Jawaban: Bayam, bayam-bayam dirimu.</li>
            <li>Telor apa yang paling sangar? Jawab: Telor asin karena punya tato.</li>
        </ul>
    `;
    const items = parseTebakRecehHtml(html);
    assert.equal(items.length, 2);
    assert.equal(items[0].question, 'Sayur apa yang susah move on?');
    assert.equal(items[0].answer, 'Bayam, bayam-bayam dirimu.');
});

test('parseWikipediaUnusualHtml extracts article links and skips meta namespaces', () => {
    const html = `
        <table>
            <tr><td><a href="/wiki/Wikipedia:Help">Help</a></td><td>Ignore this namespace</td></tr>
            <tr><td><a href="/wiki/Null_Island">Null Island</a></td><td>An imaginary island at 0°N 0°W used to trap geocoding errors.</td></tr>
        </table>
    `;
    const list = parseWikipediaUnusualHtml(html);
    assert.equal(list.length, 1);
    assert.equal(list[0].title, 'Null Island');
    assert.equal(list[0].url, 'https://en.wikipedia.org/wiki/Null_Island');
});

test('parseFutureMeHtml extracts letter title, timeframe, and body', () => {
    const html = `
        <article class="public-letter">
            <h3>Letter to 2030</h3>
            <span>Delivered in 5 years</span>
            <p>I hope you kept learning new things and never stopped building weird creative projects.</p>
        </article>
    `;
    const letters = parseFutureMeHtml(html);
    assert.equal(letters.length, 1);
    assert.equal(letters[0].title, 'Letter to 2030');
    assert.equal(letters[0].timeframe, '5 years');
});

test('parseJudgeBookHtml extracts weird book title, cover URL, and description', () => {
    const html = `
        <div class="book-item">
            <h3>How to Survive a Garden Gnome Attack</h3>
            <img src="/images/gnome.jpg" />
            <p>Defend yourself against backyard ceramic threats.</p>
        </div>
    `;
    const books = parseJudgeBookHtml(html);
    assert.equal(books.length, 1);
    assert.equal(books[0].title, 'How to Survive a Garden Gnome Attack');
    assert.equal(books[0].coverUrl, 'https://www.alwaysjudgeabookbyitscover.com/images/gnome.jpg');
});

test('parseApodHtml extracts NASA APOD title, image URL, and explanation', () => {
    const html = `
        <center><b> Pillars of Creation </b></center>
        <a href="image/2612/pillars_hd.jpg"><img src="image/2612/pillars.jpg"></a>
        <b> Explanation: </b> Star-forming gas towers captured in infrared light. <p> <center>
    `;
    const apod = parseApodHtml(html);
    assert.ok(apod);
    assert.equal(apod.title, 'Pillars of Creation');
    assert.equal(apod.url, 'https://apod.nasa.gov/apod/image/2612/pillars_hd.jpg');
    assert.match(apod.explanation, /Star-forming gas towers/);
});

test('all 8 quirky extras plugins declare valid metadata and 3-command contract', () => {
    const plugins = [
        alasanPlugin,
        faktaunikPlugin,
        tebakrecehPlugin,
        komikgeekPlugin,
        artikelanehPlugin,
        suratmasadepanPlugin,
        bukuanehPlugin,
        angkasaPlugin
    ];
    for (const p of plugins) {
        assert.equal(p.category, 'extras');
        assert.equal(Array.isArray(p.commands), true);
        assert.equal(p.commands.length, 3);
        assert.equal(typeof p.execute, 'function');
    }
});
