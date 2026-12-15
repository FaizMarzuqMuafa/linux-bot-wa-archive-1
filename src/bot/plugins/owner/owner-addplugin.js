import vm from 'vm';
import Module from 'module';
import { formatCard } from '../../../utils/formatter.js';

const PROTECTED_PLUGINS = new Set([
    'owner/owner-addplugin.js', 'owner/owner-delplugin.js', 'owner/owner-getplugin.js',
    'owner/owner-listplugin.js', 'owner/owner-reloadplugin.js', 'owner/owner-togglefitur.js',
    'owner/owner-plugininfo.js', 'owner/owner-pluginhealth.js'
]);

function writeAtomic(fs, targetPath, content) {
    const tempPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
    try {
        fs.writeFileSync(tempPath, content, { encoding: 'utf8', flag: 'wx' });
        fs.renameSync(tempPath, targetPath);
    } finally {
        try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch (_) {}
    }
}

const TEMPLATE_SNIPPET = `module.exports = {
    name: 'contoh',
    category: 'tools',
    manifest: {
        schemaVersion: 1,
        id: 'tools/contoh',
        version: '1.0.0',
        description: 'Contoh plugin baru',
        features: ['message.send'],
        requiredDependencies: [],
        optionalDependencies: []
    },
    commands: ['contoh', 'alatcontoh', 'cnth'],

    async execute(ctx) {
        const { Reply, text } = ctx;
        await Reply(\`Halo! Input kamu: \${text || '-'}\`);
        return true;
    }
};`;

function extractQuotedText(m) {
    if (!m || !m.quoted) return '';
    const q = m.quoted;
    return String(
        q.text ||
        q.body ||
        q.msg?.conversation ||
        q.msg?.extendedTextMessage?.text ||
        q.msg?.caption ||
        q.caption ||
        ''
    ).trim();
}

function unwrapCodeBlock(raw) {
    let s = String(raw || '').trim();
    const fence = s.match(/^```(?:js|javascript)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
    if (fence) s = fence[1].trim();
    return s;
}

export default {
    name: 'addplugin',
    category: 'owner',
    commands: ['addplugin', 'addfitur', 'addcase'],

    async execute(ctx) {
        const { sock, m, text, isCreator, isMainOwner, Reply, fs, path, pluginLoader, usedPrefix } = ctx;

        if (!isMainOwner) return Reply('🔒 Fitur ini khusus owner bot utama.');
        if (!isCreator) return Reply(global.mess.owner);

        const rawText = String(text || '').trim();
        if (!rawText || rawText.toLowerCase() === 'template' || rawText.toLowerCase() === 'help') {
            return Reply(
                formatCard({
                    icon: '🧩',
                    title: 'ADD PLUGIN (PER-FITUR)',
                    body:
                        `Cara pakai:\n` +
                        `1. *Reply pesan berisi kode JS*, lalu ketik:\n` +
                        `   \`${usedPrefix}addplugin tools/namafitur\`\n\n` +
                        `2. *Atau kirim langsung dalam 1 pesan:*\n` +
                        `   \`${usedPrefix}addplugin tools/namafitur\`\n` +
                        `   *(baris baru isi kode plugin)*\n\n` +
                        `Contoh template plugin:\n` +
                        `\`\`\`javascript\n${TEMPLATE_SNIPPET}\n\`\`\``
                })
            );
        }

        const firstBreak = rawText.search(/\r?\n/);
        let targetSpec = '';
        let inlineCode = '';
        if (firstBreak !== -1) {
            targetSpec = rawText.slice(0, firstBreak).trim();
            inlineCode = rawText.slice(firstBreak + 1).trim();
        } else {
            const firstSpace = rawText.indexOf(' ');
            if (firstSpace !== -1 && !extractQuotedText(m)) {
                targetSpec = rawText.slice(0, firstSpace).trim();
                inlineCode = rawText.slice(firstSpace + 1).trim();
            } else {
                targetSpec = rawText.trim();
            }
        }

        const quotedCode = extractQuotedText(m);
        const code = unwrapCodeBlock(inlineCode || quotedCode);

        if (!code) {
            return Reply(`❌ Kode plugin kosong.\n> ◦ Reply pesan berisi kode JS lalu ketik \`${usedPrefix}addplugin ${targetSpec}\`, atau tulis kodenya di baris baru.`);
        }

        const cleanSpec = targetSpec.replace(/\\/g, '/').replace(/^src\/(?:bot\/)?plugins\//i, '').replace(/^\//, '').replace(/\.js$/i, '');
        const parts = cleanSpec.split('/').filter(Boolean);
        if (parts.length !== 2) {
            return Reply(`❌ Format path harus \`<kategori>/<namafile>\`.\n> ◦ Contoh: \`${usedPrefix}addplugin tools/sapa\``);
        }

        const [category, fileBase] = parts.map((p) => p.toLowerCase());
        const validSeg = /^[a-z0-9][a-z0-9_-]{0,40}$/;
        if (!validSeg.test(category) || !validSeg.test(fileBase)) {
            return Reply('❌ Nama kategori dan file hanya boleh huruf, angka, `-`, atau `_` (tidak boleh diawali `_` atau simbol lain).');
        }

        const destDir = path.join(pluginLoader.PLUGINS_DIR, category);
        const destFile = path.join(destDir, `${fileBase}.js`);
        const resolvedRoot = path.resolve(pluginLoader.PLUGINS_DIR);
        const resolvedDest = path.resolve(destFile);
        if (!resolvedDest.startsWith(resolvedRoot + path.sep)) {
            return Reply('❌ Path tidak valid.');
        }

        try {
            new vm.Script(Module.wrap(code), { filename: resolvedDest });
        } catch (syntaxErr) {
            return Reply(`❌ *Syntax Error! Plugin ditolak sebelum disimpan:*\n\`\`\`\n${syntaxErr.message}\n\`\`\``);
        }

        const relTarget = `${category}/${fileBase}.js`;
        if (PROTECTED_PLUGINS.has(relTarget.toLowerCase())) {
            return Reply(`🛡️ Plugin inti \`src/bot/plugins/${relTarget}\` tidak boleh diganti melalui addplugin.`);
        }

        let previousStat = null;
        try { previousStat = fs.lstatSync(resolvedDest); } catch (error) {
            if (error.code !== 'ENOENT') return Reply(`❌ Target plugin tidak dapat diperiksa: ${error.message}`);
        }
        if (previousStat?.isSymbolicLink()) {
            return Reply('❌ Target plugin berupa symbolic link (termasuk dangling symlink); operasi ditolak.');
        }
        if (previousStat && !previousStat.isFile()) {
            return Reply('❌ Target harus berupa berkas plugin biasa.');
        }
        const existedBefore = Boolean(previousStat);
        const prevContent = existedBefore ? fs.readFileSync(resolvedDest, 'utf8') : null;

        try {
            if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
            const realRoot = fs.realpathSync(resolvedRoot);
            const realDir = fs.realpathSync(destDir);
            if (!realDir.startsWith(realRoot + path.sep)) throw new Error('Folder tujuan keluar dari direktori plugin.');
            // Commit the file atomically, then let the registry evaluate it exactly once.
            // Requiring it here and again during reload would execute plugin top-level code twice.
            writeAtomic(fs, resolvedDest, code + (code.endsWith('\n') ? '' : '\n'));

            const reloadRes = await pluginLoader.loadAllPlugins(true, { forceReload: true });
            if (!reloadRes.success || !reloadRes.committed) {
                const detail = (reloadRes.errors || []).slice(0, 5).map((item) => `${item.file}: ${item.error}`).join('\n');
                throw new Error(`Registry menolak pendaftaran plugin.\n${detail || 'Validasi registry gagal.'}`);
            }
            const loadedTarget = reloadRes.plugins.find((item) => String(item.fileName).toLowerCase() === relTarget.toLowerCase());
            if (!loadedTarget || loadedTarget.commands.length === 0) {
                throw new Error('Plugin tidak muncul sebagai fitur terdaftar setelah reload.');
            }
            const cmds = loadedTarget.commands.join(', ');

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            return Reply(
                formatCard({
                    icon: '🧩',
                    title: existedBefore ? 'PLUGIN DIPERBARUI & AKTIF' : 'PLUGIN DITAMBAHKAN & AKTIF',
                    rows: [
                        { label: 'File', value: `src/bot/plugins/${category}/${fileBase}.js` },
                        { label: 'Kategori', value: category },
                        { label: 'ID', value: loadedTarget.id },
                        { label: 'Command', value: cmds },
                        { label: 'Sinyal fitur', value: String(loadedTarget.features.length) },
                        { label: 'Total Aktif', value: `${reloadRes.plugins.length} fitur (${reloadRes.validCommands.length} command)` }
                    ]
                })
            );
        } catch (err) {
            try {
                if (existedBefore && prevContent !== null) {
                    writeAtomic(fs, resolvedDest, prevContent);
                } else if (fs.existsSync(resolvedDest)) {
                    fs.unlinkSync(resolvedDest);
                }
                await pluginLoader.loadAllPlugins(true, { forceReload: true });
            } catch (_) {}
            return Reply(`❌ *Gagal memuat plugin (perubahan dibatalkan otomatis):*\n\`\`\`\n${err.message}\n\`\`\``);
        }
    }
};
