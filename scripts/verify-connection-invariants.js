#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const contract = readJson('docs/connection-invariants.json');
const pkg = readJson('package.json');
const failures = [];
const warnings = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };

expect(pkg.type === contract.runtime.moduleType, 'package.json harus menggunakan ESM pada root.');
expect(pkg.engines?.node === contract.runtime.node, 'engines.node tidak sesuai persyaratan Baileys.');
expect(pkg.dependencies?.[contract.baileys['package']] === contract.baileys.version, 'spesifikasi Baileys resmi (baileys@^7.1.1) tidak sesuai.');
expect(!pkg.dependencies?.['@whiskeysockets/baileys'], 'fork @whiskeysockets/baileys tidak boleh menjadi dependency ketika memakai baileys resmi.');
expect(!pkg.dependencies?.['@zervonexx/baileys'], 'paket @zervonexx/baileys tidak boleh menjadi dependency.');
expect(!pkg.dependencies?.['libsignal'], 'libsignal-node fork tidak boleh menjadi dependency terpisah.');
expect(pkg.scripts?.prestart === 'node scripts/prestart.mjs', 'prestart harus memakai bootstrap ESM.');
expect(pkg.scripts?.['check:baileys'] === 'node scripts/check-baileys.mjs', 'npm check:baileys harus tersedia.');
expect(fs.existsSync(path.join(root, 'scripts/check-baileys.mjs')), 'Baileys import smoke check harus tersedia.');
expect(fs.existsSync(path.join(root, 'src/core/baileys.js')), 'Adapter src/core/baileys.js harus tersedia.');

const esmEntry = read('index.js');
const settings = read('settings.js');
const baileysAdapter = read('src/core/baileys.js');
const baileysHelper = read('src/core/baileys-helper.js');
const transport = read('src/core/transport.js');
const bot = read('src/core/bot.js');
const message = read('src/core/message.js');
const serializer = read('src/core/serializer.js');
const memoryStore = read('src/core/memory-store.js');

expect(esmEntry.includes("'baileys'") && esmEntry.includes("./src/core/baileys.js") && esmEntry.includes("await import('./settings.js')") && esmEntry.includes("await import('./src/core/bot.js')"), 'index.js harus menjadi entry point ESM native dengan adapter baileys resmi.');
expect(!esmEntry.includes('index.cjs') && !fs.existsSync(path.join(root, 'index.cjs')), 'index.cjs tidak boleh dipertahankan sebagai runtime.');
expect(!fs.existsSync(path.join(root, 'settings.cjs')), 'settings.cjs tidak boleh dipertahankan sebagai konfigurasi utama.');
expect(!esmEntry.includes('patchBaileysCompat'), 'patch legacy Baileys v6 harus dihapus dari index.js.');
expect(baileysAdapter.includes("from 'baileys'") && !baileysAdapter.includes('createRequire') && baileysAdapter.includes('__isCustomBaileysFork: false'), 'src/core/baileys.js harus mengimpor baileys resmi secara ESM murni tanpa createRequire.');
expect(baileysHelper.includes('sendAlbumMessage') && baileysHelper.includes('sendInteractiveMessage'), 'src/core/baileys-helper.js harus menyediakan helper albumMessage dan interactiveButtons.');
expect(transport.includes('sendAlbumMessage') && transport.includes('sendInteractiveMessage'), 'src/core/transport.js harus merutekan albumMessage dan interactiveButtons ke baileys-helper.js.');
expect(settings.includes("process.env.MONGO_URI || ''"), 'URI database harus dibaca dari MONGO_URI environment variable.');
expect(!settings.toLowerCase().includes('mongodb+srv://'), 'kredensial MongoDB tidak boleh ditanam di source code.');
expect(bot.includes('__ASTA_BAILEYS__') && bot.includes("Browsers.ubuntu('Chrome')"), 'core socket harus memakai namespace ESM Baileys dan browser preset.');
expect(!bot.includes('makeInMemoryStore') && bot.includes('createInMemoryStore()'), 'core socket harus memakai in-memory store adapter.');
expect(bot.includes('lid-mapping.update'), 'core socket harus menyimpan event pemetaan LID/PN.');
expect(serializer.includes('__ASTA_BAILEYS__') && (serializer.includes('WebMessageInfo.create(') || message.includes('WebMessageInfo.create(')), 'message serializer harus memakai namespace ESM dan protobuf create().');
expect(!message.includes('.fromObject(') && !message.includes('WebMessageInfo.toObject'), 'API protobuf lama fromObject/toObject harus dihapus.');
expect(memoryStore.includes('messages.delete') && memoryStore.includes('messaging-history.set'), 'memory store harus menangani delete dan sinkronisasi riwayat.');

expect(readJson('src/package.json').type === 'module', 'src/ harus menggunakan native ESM.');
for (const scope of ['scripts/package.json', 'test/package.json']) {
    expect(!fs.existsSync(path.join(root, scope)), scope + ' tidak boleh dipertahankan sebagai batas CommonJS.');
}

const lockPath = path.join(root, 'package-lock.json');
if (fs.existsSync(lockPath)) {
    try {
        const lock = readJson('package-lock.json');
        const lockedSpec = lock.packages?.['']?.dependencies?.[contract.baileys['package']];
        expect(lockedSpec === contract.baileys.version, 'package-lock.json harus mengunci spesifikasi baileys resmi yang sama dengan package.json.');
    } catch (error) {
        warnings.push('package-lock.json belum dapat dibaca: ' + error.message);
    }
} else {
    warnings.push('package-lock.json tidak disertakan: jalankan npm install pada Node 20+ untuk membuat lockfile baru.');
}

if (failures.length) {
    process.stderr.write('CONNECTION / ESM INVARIANT CHECK: FAILED\n');
    failures.forEach((item) => process.stderr.write('- ' + item + '\n'));
    process.exit(1);
}

process.stdout.write('CONNECTION / ESM INVARIANT CHECK: PASS\n');
process.stdout.write('- Native ESM bootstrap, WhiskeySockets/Baileys ESM adapter, zero-CJS scopes, store adapter, protobuf, LID, dan secret boundary tervalidasi.\n');
warnings.forEach((item) => process.stdout.write('[WARN] ' + item + '\n'));
