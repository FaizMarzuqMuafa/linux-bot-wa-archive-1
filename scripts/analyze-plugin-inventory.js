#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { detectFeatures, extractStaticDependencies } from '../src/utils/plugin-inspector.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PLUGINS_DIR = path.join(ROOT, 'src', 'bot', 'plugins');
const OUT_FILE = path.join(ROOT, 'tmp', 'reports', 'plugin-inventory.md');

function walk(dir, output = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!entry.name.startsWith('_')) walk(full, output);
        } else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.startsWith('_')) {
            output.push(full);
        }
    }
    return output;
}

function rel(file) {
    return path.relative(ROOT, file).split(path.sep).join('/');
}

const files = walk(PLUGINS_DIR).sort();
const categories = new Map();
const featureCounts = new Map();
const dependencyCounts = new Map();
const commandOwners = new Map();
const syntaxErrors = [];
const directCommands = [];
const computedCommands = [];
const noCommandDeclaration = [];

for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const fileName = rel(file);
    const category = path.relative(PLUGINS_DIR, file).split(path.sep)[0];
    categories.set(category, (categories.get(category) || 0) + 1);

    const check = spawnSync(process.execPath, ['--check', file], { cwd: ROOT, encoding: 'utf8' });
    if (check.error || check.status !== 0) {
        syntaxErrors.push({ file: fileName, error: (check.stderr || check.error?.message || 'Syntax check failed').trim() });
    }

    const hasCommands = /\bcommands\s*:/.test(source);
    const literalMatches = [...source.matchAll(/\bcommands\s*:\s*\[([\s\S]*?)\]/g)];
    if (literalMatches.length) {
        directCommands.push(fileName);
        for (const match of literalMatches) {
            for (const token of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
                const command = token[1].trim().toLowerCase();
                if (!command) continue;
                if (!commandOwners.has(command)) commandOwners.set(command, new Set());
                commandOwners.get(command).add(fileName);
            }
        }
    } else if (hasCommands) {
        computedCommands.push(fileName);
    } else {
        noCommandDeclaration.push(fileName);
    }

    for (const feature of detectFeatures(source, [])) {
        if (!featureCounts.has(feature.id)) featureCounts.set(feature.id, { label: feature.label, count: 0 });
        featureCounts.get(feature.id).count += 1;
    }
    for (const dependency of extractStaticDependencies(source)) {
        dependencyCounts.set(dependency, (dependencyCounts.get(dependency) || 0) + 1);
    }
}

const conflicts = [...commandOwners.entries()]
    .filter(([, owners]) => owners.size > 1)
    .map(([command, owners]) => ({ command, owners: [...owners].sort() }))
    .sort((a, b) => a.command.localeCompare(b.command));
const featureRows = [...featureCounts.entries()]
    .map(([id, value]) => ({ id, ...value }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
const dependencyRows = [...dependencyCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
const categoryRows = [...categories.entries()].sort(([a], [b]) => a.localeCompare(b));

const lines = [
    '# Analisis Inventaris Plugin',
    '',
    `Tanggal audit: ${new Date().toISOString().slice(0, 10)}`,
    '',
    '## Cakupan pemindaian statis',
    '',
    `- Kandidat plugin yang dipindai (aturan sama dengan loader): **${files.length}**`,
    `- Kategori: **${categories.size}**`,
    `- Berkas dengan array command literal: **${directCommands.length}**`,
    `- Berkas dengan deklarasi command yang dihitung saat runtime: **${computedCommands.length}**`,
    `- Berkas tanpa deklarasi command statis yang ditemukan: **${noCommandDeclaration.length}**`,
    `- Error sintaks saat audit: **${syntaxErrors.length}**`,
    '',
    'Pemindaian ini membaca source tanpa menjalankan plugin. Deklarasi yang dihitung dari konstanta atau obfuscation hanya dapat dipastikan ketika modul dievaluasi di runtime oleh loader.',
    '',
    '## Sebaran kategori',
    '',
    '| Kategori | Berkas |',
    '|---|---:|',
    ...categoryRows.map(([name, count]) => `| ${name} | ${count} |`),
    '',
    '## Sinyal kemampuan yang terdeteksi',
    '',
    'Pendeteksian berikut berbasis pola source. Ini merupakan indikasi penggunaan API, bukan bukti bahwa layanan eksternal atau dependensi berhasil beroperasi.',
    '',
    '| Kemampuan | Berkas yang memuat sinyal |',
    '|---|---:|',
    ...featureRows.map((item) => `| ${item.label} (${item.id}) | ${item.count} |`),
    '',
    '## Import/dependensi yang tertulis secara statis',
    '',
    '| Modul | Referensi berkas |',
    '|---|---:|',
    ...dependencyRows.slice(0, 30).map((item) => `| \`${item.name}\` | ${item.count} |`),
    '',
    '## Deklarasi command yang memerlukan pemeriksaan runtime',
    '',
    ...(computedCommands.length ? computedCommands.map((file) => `- \`${file}\``) : ['- Tidak ditemukan.']),
    '',
    '## Berkas tanpa deklarasi command statis',
    '',
    ...(noCommandDeclaration.length ? noCommandDeclaration.map((file) => `- \`${file}\``) : ['- Tidak ditemukan.']),
    '',
    'Berkas-berkas tersebut tidak otomatis dianggap rusak. Loader lama dapat menerima command yang dihitung saat modul dijalankan, atau modul dapat menjadi plugin tanpa command. Status registrasinya harus dilihat dari hasil runtime registry.',
    '',
    '## Duplikasi command literal',
    '',
    ...(conflicts.length ? conflicts.map((item) => `- \`.${item.command}\`: ${item.owners.map((owner) => `\`${owner}\``).join(' ↔ ')}`) : ['- Tidak ditemukan.']),
    '',
    '## Kesimpulan teknis',
    '',
    '1. Pemindaian file dan registrasi command merupakan dua hal berbeda; source statis tidak dapat menjelaskan semua command yang dibentuk ketika runtime.',
    '2. Metadata command perlu dinormalisasi dan divalidasi sebelum dipasang ke command map.',
    '3. Registry perlu menyediakan ID plugin, status registrasi, indikasi kemampuan, dan diagnostik dependensi.',
    '4. Reload harus mempertahankan snapshot terakhir ketika kandidat baru mengalami kegagalan.',
    '5. Source plugin dieksekusi dalam proses Node.js saat `import()`. Pemeriksaan sintaks bukan sandbox dan plugin tetap harus berasal dari sumber tepercaya.',
    '',
    '## Batas audit',
    '',
    'Audit ini tidak memanggil API, tidak menguji token/env, tidak mengeksekusi plugin, dan tidak memverifikasi keberhasilan layanan WhatsApp atau jaringan. Sinyal fitur dan import dapat tidak lengkap karena penggunaan dinamis, alias, obfuscation, atau dependensi yang hanya dimuat ketika command dipanggil.',
    ''
];

const report = lines.join('\n');
if (process.argv.includes('--write')) {
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, report, 'utf8');
    process.stdout.write(`REPORT: ${path.relative(ROOT, OUT_FILE)}\n`);
}
process.stdout.write(`PLUGIN INVENTORY: ${files.length} files, ${categories.size} categories, ${directCommands.length} literal-command files, ${computedCommands.length} computed-command files, ${noCommandDeclaration.length} without static command declaration, ${syntaxErrors.length} syntax errors.\n`);
if (syntaxErrors.length) {
    for (const item of syntaxErrors) process.stderr.write(`[SYNTAX] ${item.file}: ${item.error}\n`);
    process.exitCode = 1;
}
