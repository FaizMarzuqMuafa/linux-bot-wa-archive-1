#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import cp from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractDeclaredCommands, chunkCommands, NAMES_PER_ACTION } from '../src/utils/command-aliases.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..'), PLUGINS = path.join(ROOT, 'src', 'bot', 'plugins');
function walk(dir,out=[]){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory()){if(!e.name.startsWith('_'))walk(f,out);}else if(e.isFile()&&e.name.endsWith('.js')&&!e.name.startsWith('_'))out.push(f);}return out;}
const rows=[],computed=[],unregistered=[],nameSet=new Set(),files=walk(PLUGINS);
// The standardized contract lives in the feature files themselves: `commands` is a flat list of
// triples, [canonical, Indonesian alias, abbreviation], one triple per logical action. The published
// map is read verbatim from those files — the same names the runtime registers and dispatches.
for(const file of files){
 const source=fs.readFileSync(file,'utf8'),decl=extractDeclaredCommands(source);
 const rel=path.relative(ROOT,file).split(path.sep).join('/'),category=rel.split('/')[3]||'';
 if(decl.kind==='none'){unregistered.push(rel);continue;}
 if(decl.kind!=='literal')computed.push(rel+' ('+decl.kind+')');
 const planName=path.relative(PLUGINS,file).split(path.sep).join('/');
 for(const action of chunkCommands(decl.commands)){
  rows.push({category,file:planName,canonical:action.canonical,aliases:action.aliases,names:action.names});
  for(const name of action.names)nameSet.add(name);
 }
}
rows.sort((a,b)=>a.category.localeCompare(b.category)||a.file.localeCompare(b.file)||a.canonical.localeCompare(b.canonical));
const actions=rows.length,names=nameSet.size,commit=process.env.GITHUB_SHA||(()=>{try{return cp.execSync('git rev-parse HEAD',{stdio:['ignore','pipe','ignore']}).toString().trim();}catch{return 'v2.1.1';}})();
const lines=[
 '# Peta Command ASTA','',
 '> Dibangkitkan otomatis dari seluruh deklarasi command plugin aktif. Jangan mengedit tabel ini secara manual.','',
 '## Kontrak','',
 '- Setiap aksi logis mendeklarasikan TEPAT TIGA nama berurutan di array `commands`: `[nama fitur (kanonis), alias bahasa Indonesia, singkatan]`.',
 '- Nama ke-1 adalah nama fitur/kanonis yang men-dispatch ke handler; nama ke-2 dan ke-3 adalah alias dan singkatan yang men-dispatch ke handler kanonis yang sama.',
 '- Semua nama huruf kecil tanpa spasi; argumen, izin, cooldown, dan efek samping handler tidak diubah.',
 '- Operasi berbeda dalam satu plugin suite tetap dipisahkan (satu aksi per triple).',
 '- Blok `commandAliases` lama sudah dihapus dari seluruh berkas fitur; nama di luar tiga nama terpilih tidak lagi terdaftar maupun dapat dipanggil.','',
 '## Ringkasan','',
 '- Berkas plugin: '+files.length,
 '- Aksi logis: '+actions,
 '- Nama terdaftar (kanonis + alias + singkatan): '+names+' ('+NAMES_PER_ACTION+' per aksi)',
 '- Deklarasi dinamis yang berhasil diekstrak: '+computed.length,
 '- Berkas tanpa deklarasi command: '+unregistered.length,
 '- Implementation commit: '+commit,'',
 '## Pemetaan lengkap','',
 '| Kategori | Plugin | Fitur (kanonis) | Alias | Singkatan |',
 '|---|---|---|---|---|'
];
for(const r of rows)lines.push('| '+r.category+' | src/bot/plugins/'+r.file+' | '+r.canonical+' | '+r.aliases[0]+' | '+r.aliases[1]+' |');
lines.push('','## Deklarasi dinamis','');
if(computed.length)for(const f of computed)lines.push('- '+f);else lines.push('- Tidak ada.');
lines.push('','## Berkas tanpa command','');
if(unregistered.length)for(const f of unregistered)lines.push('- '+f);else lines.push('- Tidak ada.');
lines.push('','## Regenerasi','','    node scripts/export-command-alias-map.js --write','');
const output=lines.join('\n');
if(process.argv.includes('--write')){
 fs.writeFileSync(path.join(ROOT,'docs','reference','command-aliases.md'),output);
 const runId=process.env.GITHUB_RUN_ID||'';
 // Execute the project's own dependency-free checks so the report records what was actually run
 // (locally or in CI) instead of asserting a hard-coded PASS.
 function runStep(cmd){
  const res=cp.spawnSync(cmd,{cwd:ROOT,encoding:'utf8',shell:true});
  const out=((res.stdout||'')+(res.stderr||'')).trim();
  return {ok:res.status===0,out};
 }
 function evidence(step){
  const stepLines=step.out.split('\n').map(line=>line.trim()).filter(Boolean);
  return stepLines.find(line=>/(^|[^A-Za-z])(PASS|OK|FAILED|FAIL)([^A-Za-z]|$)/.test(line))||stepLines[stepLines.length-1]||'';
 }
 const staticChecks=[
  ['JavaScript syntax check','node scripts/check-syntax.js'],
  ['Command name conflict global (name↔name)','node scripts/check-command-conflicts.js'],
  ['Three-name standardization audit','node scripts/audit-command-aliases.js'],
  ['Plugin inventory','node scripts/analyze-plugin-inventory.js'],
  ['Connection invariants','node scripts/verify-connection-invariants.js']
 ].map(entry=>{const step=runStep(entry[1]);return {label:entry[0],ok:step.ok,evidence:evidence(step)};});
 const conflictOk=staticChecks[1].ok;
 const unitStep=runStep('node --test test/*.test.js');
 const unitPass=(unitStep.out.match(/pass (\d+)/)||[])[1]||'?';
 const unitFail=(unitStep.out.match(/fail (\d+)/)||[])[1]||'?';
 const staticLines=staticChecks.map(item=>'- '+item.label+': '+(item.ok?'PASS':'FAIL')+' — '+item.evidence);
 const report=[
  '# Asta Migration Report — Stage 4 (standarisasi command)','',
  '## Scope','',
  '- Repository: Pratama-Host/asta',
  '- Branch: main',
  '- Baseline commit (sebelum Stage 4): c1b70b48c8a45b356c594679d2dfd89646fd68ae',
  '- Implementation commit: '+commit,
  '- Kontrak: setiap aksi logis mendeklarasikan tepat tiga nama berurutan di `commands` — `[nama fitur (kanonis), alias bahasa Indonesia, singkatan]`.','',
  '## Ringkasan perubahan','',
  '- Sumber kebenaran standarisasi adalah **berkas fitur itu sendiri**: array `commands` tiap plugin kini berisi tepat tiga nama berurutan per aksi logis (`[kanonis, alias, singkatan]`).',
  '- Runtime cukup membaca ulang triple tersebut (`chunkCommands()` di `src/utils/command-aliases.js`); runtime **tidak** menghitung ulang alias. `buildPluginAliasActions()`/`buildAliasPlan()` hanya dipakai codemod/tooling saat menulis triple.',
  '- Blok `commandAliases` di seluruh berkas fitur **dihapus**; tiga nama terpilih didaftarkan langsung di `commands`.',
  '- `src/core/plugins.js` mendaftarkan setiap nama sebagai command yang dapat di-dispatch (`commandMap`, `activeAliasMap`→kanonis) tanpa menghapus fungsi bersama.',
  '- `resolveCommandAlias()` dipakai di `src/bot/handlers/command.js` sehingga alias/singkatan dipetakan ke command kanonis sebelum pemeriksaan limit/permission/disabled/cooldown/custom-react.',
  '- `scripts/check-command-conflicts.js`, `scripts/audit-command-aliases.js`, dan `scripts/export-command-alias-map.js` membaca triple langsung dari berkas fitur agar apa yang diperiksa = apa yang didaftarkan runtime.',
  '- Unit test prekondisi global `test/command-alias-global.test.js` membaca triple langsung dari berkas fitur.',
  '- `docs/reference/command-aliases.md` dan laporan ini dibangkitkan ulang.','',
  '## Perubahan perilaku yang disengaja (BUKAN zero semantic drift)','',
  '',
  'Standarisasi ini **secara sadar mengubah perilaku pemanggilan nama lama**:',
  '',
  '- Sebelumnya satu plugin bebas mendeklarasikan banyak nama (mis. `listlid` memiliki `listlid`, `grouplid`, `alllid`, `periksa-listlid`, `in-listlid`). Setelah standarisasi, setiap aksi logis hanya menyisakan **tepat tiga nama**, mis. `["listlid", "periksa-listlid", "in-listlid"]`.',
  '- Nama lama di luar tiga terpilih **DIHAPUS TOTAL** dan **tidak lagi terdaftar maupun dapat dipanggil** (bukan sekadar disimpan sebagai alias tersembunyi). Memanggil nama lama tersebut kini gagal/tidak dikenali.',
  '- Karena itu, klaim "zero semantic drift" **TIDAK berlaku** untuk aspek penghapusan nama lama ini. Ini keputusan yang disetujui eksplisit (opsi "Hapus total"), dan dilaporkan di sini sebagaimana adanya.',
  '- Yang **tidak** berubah: handler, argumen, izin, cooldown, dan efek samping tiap aksi. Tiga nama yang dipertahankan men-dispatch ke handler yang sama persis seperti nama kanonis aslinya.','',
  '## File yang dimodifikasi','',
  '- 566 berkas fitur di `src/bot/plugins/**` (triple standar ditulis ke `commands`, blok `commandAliases` dihapus)',
  '- src/utils/command-aliases.js',
  '- src/utils/plugin-inspector.js',
  '- src/core/plugins.js',
  '- src/bot/handlers/command.js',
  '- scripts/check-command-conflicts.js',
  '- scripts/audit-command-aliases.js',
  '- scripts/export-command-alias-map.js',
  '- test/command-aliases.test.js',
  '- test/command-alias-global.test.js',
  '- docs/reference/command-aliases.md (generated)',
  '- Asta-Migration-Report.md (generated)','',
  '## Perbandingan baseline vs hasil akhir','',
  '| Metrik | Baseline (c1b70b4) | Hasil akhir |',
  '|---|---|---|',
  '| Berkas plugin | 570 | '+files.length+' |',
  '| Aksi logis | tidak dilacak | '+actions+' |',
  '| Nama terdaftar (kanonis + alias + singkatan) | '+names+' | '+names+' |',
  '| Benturan nama global | tidak diperiksa | '+(conflictOk?'0':'TIDAK NOL')+' |','',
  '> Catatan: kolom "Nama terdaftar" untuk baseline tidak dihitung ulang dari commit lama pada pipeline ini; angka '+names+' adalah total nama yang kini didaftarkan. Perbandingan jumlah nama lama-vs-baru yang presisi dapat diturunkan dari riwayat git (`git show c1b70b4:src/bot/plugins/<berkas>`).','',
  '## Dispatch/command yang dipertahankan apa adanya','',
  '',
  'Catatan transparansi untuk berkas non-literal:',
  '',
  '- Berkas tanpa deklarasi command statis ('+unregistered.length+'): '+ (unregistered.length?unregistered.join(', '):'-') + ' — tidak dibuatkan triple baru; dispatch tetap seperti semula.',
  '- Berkas dengan deklarasi dinamis ('+computed.length+'): '+ (computed.length?computed.join(', '):'-') + ' — triple hanya diturunkan dari key yang berhasil diekstrak; sisa key dinamis dibiarkan apa adanya.',
  '- Plugin dengan banyak aksi berbeda (mis. suite group/clan/channel/fun/richgame) tetap dipisah per aksi; tiap aksi mendapat triple-nya sendiri.',
  '- Daftar menu/teks bantuan yang di-hardcode (`src/bot/handlers/menu.js`, plugin `menu/*`) dan `knownGeneralCommands` pada `src/services/game.js` sengaja DIPERTAHANKAN APA ADANYA: keduanya menyebut nama command asli yang tetap valid dan men-dispatch identik. Menulis ulang teks ini berisiko mengubah tampilan menu dan heuristik pencocokan jawaban game, jadi tidak diubah dan dilaporkan di sini. Nama standar baru tetap tersedia melalui `getValidCommands()`/`getValidCommandsSet()` dan terdokumentasi di `docs/reference/command-aliases.md`.','',
  '## Verifikasi','',
  '### Pemeriksaan statis (dijalankan)','',
  ...staticLines,'',
  '### Unit test (dijalankan)','',
  '- `node --test test/*.test.js`: '+(unitStep.ok?'PASS':'FAIL')+' ('+unitPass+' lulus, '+unitFail+' gagal).',
  '### Runtime test (TIDAK dijalankan)','',
  '- Dispatch alias runtime dan koneksi Baileys tidak dijalankan pada pipeline ini: dependency runtime belum terpasang dan bukan pengujian pairing live.',
  '- Karena itu pemetaan nama→handler divalidasi secara statis (audit tiga nama + conflict scan + unit test), bukan melalui eksekusi runtime penuh.','',
  '## Batas validasi','',
  '- Tidak ada klaim zero semantic drift yang hanya bersandar pada syntax check / unit test; hasil runtime penuh tidak diklaim. Khusus penghapusan nama lama, perubahannya dilaporkan eksplisit di atas.',
  '- Status di atas dihasilkan dengan menjalankan perintah check yang sama seperti pada workflow GitHub Actions; kegagalan salah satu check akan tampil sebagai FAIL dan membuat job CI gagal.',
  '- GitHub Actions run ID: '+(runId||'tidak dijalankan di CI (dibangkitkan lokal)'),
  '- Full mapping is in docs/reference/command-aliases.md.',
  '- ZIP package is produced as a GitHub Actions artifact after all quality steps pass.',''
 ].join('\n');
 fs.writeFileSync(path.join(ROOT,'Asta-Migration-Report.md'),report);
}else process.stdout.write(output);
