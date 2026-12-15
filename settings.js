/*
 * Konfigurasi Utama Bot ASTA
 * Pengaturan identitas default berada di src/config/identity.js (bisa diedit manual),
 * dan dapat diubah otomatis melalui command setup (tersimpan di database + settings.js).
 */

process.env.FORCE_COLOR = '3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import chalk from 'chalk';
chalk.level = 3;

const packageJsonPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'package.json');
const { version } = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
import * as botCtx from './src/core/context.js';
import astaIdentity, { buildDefaultMessages } from './src/config/identity.js';
import { validateEnv } from './src/utils/env-schema.js';
validateEnv(process.env);
botCtx.installGlobalContextProps();

// Identitas publik tunggal; tidak mengubah mekanisme koneksi/session Baileys.
global.astaIdentity = astaIdentity;
global.projectSource = astaIdentity.project.source;

// ===================================================
// 1. IDENTITAS BOT & OWNER
// ===================================================
global.owner = process.env.OWNER_NUMBER || astaIdentity.owner.number; // Nomor owner dalam format internasional tanpa '+'.
global.vvTargetNumber = process.env.VV_TARGET_NUMBER || ''; // Nomor tujuan hasil .vv (misal '6281234567890'). Kosongkan ('') untuk memakai global.owner.
global.versi = version;             // Versi script bot
global.namaOwner = astaIdentity.owner.name;
global.email = astaIdentity.owner.email;
global.packname = astaIdentity.bot.packname;
global.author = astaIdentity.bot.author;
global.botname = astaIdentity.bot.name;
global.asciiName = astaIdentity.bot.asciiName;
global.asciiFont = astaIdentity.bot.asciiFont || 'ANSI Shadow';   // Font banner ASCII
global.messHeader = astaIdentity.messaging.header;
global.channel = {
	name: astaIdentity.channel.name,
	url: astaIdentity.channel.url,
	id: astaIdentity.channel.id
};

// ===================================================
// 2. KONEKSI & DATABASE (LOKAL + MONGODB CLOUD)
// ===================================================
global.pairing_code = true;         // true = pairing code, false = scan QR
global.custompairing = process.env.CUSTOM_PAIRING || '12345678';  // Kode custom pairing (8 karakter)
global.tempatDB = 'database.json';  // Nama file database tunggal di folder data/

// MongoDB Cloud (REKOMENDASI agar progres database user/grup tidak hilang saat restart/pindah panel)
// - Kosongkan ('') jika cuma mau pakai file lokal data/database.json
// - Session login WA TIDAK disimpan ke MongoDB (tetap 100% lokal di folder ./session masing-masing)
global.mongoUri = process.env.MONGO_URI || '';
if (!global.mongoUri) {
    console.warn('[Database] MONGO_URI belum diatur; MongoDB Cloud nonaktif dan database lokal JSON akan digunakan.');
}
global.mongoDbName = process.env.MONGO_DB_NAME || 'asta_ai';
global.mongoSession = false;         // Session WA selalu lokal masing-masing (tidak disimpan ke MongoDB)

// ===================================================
// 3. INTEGRASI API
// ===================================================
global.apiBaseUrl = process.env.API_BASE_URL || 'https://docs.lamora.my.id';
global.apiKey = process.env.API_KEY || 'alipaiapikeybaru';

// API Alight Motion Workers
global.amApiBase = process.env.AM_API_BASE || 'https://am.gadingkencana04.workers.dev';

// ===================================================
// 4. MEDIA & PEMBAYARAN
// ===================================================
global.audiomenu = astaIdentity.media.audiomenu;            // Aktifkan VN/audio otomatis saat buka menu

global.image = {
	menu: astaIdentity.media.menu, // Thumbnail default dibaca dari assets/media/menu.jpg (ASTA).
	qris: astaIdentity.media.qris
};

global.payment = {
	qris: astaIdentity.payment.qris,
	dana: astaIdentity.payment.dana,
	gopay: astaIdentity.payment.gopay,
	an: astaIdentity.payment.an
};

// Email default profil/blog owner; nama properti lama dipertahankan untuk kompatibilitas.
global.cpanelEmail = {
	defaultEmail: astaIdentity.owner.email
};

// ===================================================
// 6. PESAN RESPON BAWAAN
// ===================================================
global.mess = buildDefaultMessages(global.botname, global.messHeader);

// Terapkan override identitas yang sudah tersimpan di database lokal (jika ada)
botCtx.applyIdentityOverrides(global.db?.settings?.identityOverrides);

// Hot-reload plugin aktif secara otomatis melalui src/core/plugins.js.
