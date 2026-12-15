import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import chalk from 'chalk';
import { buildPluginRegistry } from '../utils/plugin-registry.js';
import { chunkCommands } from '../utils/command-aliases.js';
import { inspectPluginDefinition, validatePluginSet, shouldCommitPluginSnapshot } from '../utils/plugin-inspector.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGINS_DIR = path.join(__dirname, '..', 'bot', 'plugins');
const PACKAGE_JSON = (() => {
    try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8')); } catch (_) { return {}; }
})();
let reloadCounter = 0;
const fileVersionMap = new Map();
const activeWatchers = [];
const watchedDirs = new Set();
const pendingChangedFiles = new Set();
let hotReloadTimer = null;
let hotReloadRunning = false;

const PLUGIN_PRIORITY = [
    'menu',
    'inspector',
    'richgame',
    'downloader',
    'search',
    'ai',
    'maker',
    'audio',
    'tools',
    'stalk',
    'islami',
    'sticker',
    'primbon',
    'clan',
    'game',
    'group',
    'group-extra',
    'setup',
    'owner',
    'broadcast',
    'am',
    'extras',
    'utility'
];

const ALLOWED_DUPLICATES = new Map();

const RESERVED_COMMANDS = new Set([
    'menu', 'allmenu', 'self', 'public',
    'togglefitur', 'offfitur', 'onfitur', 'disablefitur', 'enablefitur', 'listoff',
    'reloadplugin', 'reloadfitur', 'reloadplugins',
    'addplugin', 'addfitur', 'addcase', 'getplugin', 'getfitur', 'getcase',
    'delplugin', 'delfitur', 'delcase', 'listplugin', 'listfitur', 'listcase'
]);

let loadedPlugins = [];
let commandMap = new Map();
let activeAliasMap = new Map();
let activeResolveMap = new Map();
let validCommands = [];
let validCommandsSet = new Set();
let hasLoadedSnapshot = false;
let lastLoadDiagnostics = { success: true, committed: false, errors: [], warnings: [] };

function getCategoryFromFile(filePath) {
    const rel = path.relative(PLUGINS_DIR, filePath).replace(/\\/g, '/');
    if (rel.includes('/')) return rel.split('/')[0].toLowerCase();
    return path.basename(filePath, '.js').toLowerCase();
}

function walkPluginDir(dir, includeHelpers = false) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return []; }
    for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!includeHelpers && entry.name.startsWith('_')) continue;
            results.push(...walkPluginDir(fullPath, includeHelpers));
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            if (!includeHelpers && entry.name.startsWith('_')) continue;
            results.push(fullPath);
        }
    }
    return results;
}

function getPluginFiles() {
    const files = walkPluginDir(PLUGINS_DIR, false);
    return files.sort((a, b) => {
        const catA = getCategoryFromFile(a);
        const catB = getCategoryFromFile(b);
        const idxA = PLUGIN_PRIORITY.indexOf(catA);
        const idxB = PLUGIN_PRIORITY.indexOf(catB);
        if (idxA !== -1 && idxB !== -1 && idxA !== idxB) return idxA - idxB;
        if (idxA !== -1 && idxB === -1) return -1;
        if (idxA === -1 && idxB !== -1) return 1;
        const relA = path.relative(PLUGINS_DIR, a).replace(/\\/g, '/');
        const relB = path.relative(PLUGINS_DIR, b).replace(/\\/g, '/');
        return relA.localeCompare(relB);
    });
}

function toRelativeName(filePath) {
    return path.relative(PLUGINS_DIR, filePath).replace(/\\/g, '/');
}

function getUnexpectedConflicts(plugins) {
    const registry = buildPluginRegistry(plugins, []);
    return registry.conflicts.filter((conflict) => {
        const allowed = ALLOWED_DUPLICATES.get(conflict.command);
        if (!allowed) return true;
        const owners = new Set(conflict.owners);
        return owners.size !== allowed.size || [...allowed].some((owner) => !owners.has(owner));
    });
}

function conflictSignature(conflict) {
    return `${conflict.command}|${[...conflict.owners].sort().join('|')}`;
}

function contractIssueSignature(issue) {
    if (issue.type === 'duplicate-plugin-id') {
        return `duplicate-plugin-id|${issue.id}|${[...(issue.files || [])].sort().join('|')}`;
    }
    return `${issue.type}|${issue.command || ''}|${[...(issue.files || [])].sort().join('|')}`;
}

async function loadAllPlugins(silent = false, { forceReload = false, changedFiles = null } = {}) {

    const files = getPluginFiles();
    const nextPlugins = [];
    const nextMap = new Map();
    const nextAliasMap = new Map();
    const nextResolveMap = new Map();
    const nextCmdSet = new Set();
    const categorySet = new Set();
    const loadErrors = [];
    const warnings = [];

    for (const filePath of files) {
        const relName = toRelativeName(filePath);
        const folderCat = getCategoryFromFile(filePath);
        let source = '';
        try {
            source = fs.readFileSync(filePath, 'utf8');
            if (forceReload || (changedFiles instanceof Set && changedFiles.has(filePath))) {
                fileVersionMap.set(filePath, ++reloadCounter);
            }
            const ver = fileVersionMap.get(filePath);
            const moduleUrl = pathToFileURL(filePath).href + (ver ? `?v=${ver}` : '');
            const mod = await import(moduleUrl);
            const plugin = mod?.default ?? mod;
            const analysis = inspectPluginDefinition(plugin, {
                source,
                filePath,
                fileName: relName,
                folder: folderCat,
                packageJson: PACKAGE_JSON
            });
            if (!analysis.ok) {
                loadErrors.push({ file: relName, error: analysis.errors.join(' ') || 'Kontrak plugin tidak valid.' });
                continue;
            }

            const entry = {
                id: analysis.id,
                name: analysis.name,
                category: analysis.category,
                folder: folderCat,
                fileName: relName,
                filePath,
                commands: analysis.commands || [],
                aliasActions: chunkCommands(analysis.commands),
                commandSource: analysis.commandSource,
                registrationStatus: analysis.registrationStatus,
                features: analysis.features,
                dependencies: analysis.dependencies,
                warnings: analysis.warnings,
                manifest: analysis.manifest,
                permissions: plugin.permissions || analysis.manifest?.permissions || null,
                cooldownMs: Number(plugin.cooldownMs || plugin.cooldown || analysis.manifest?.cooldownMs || 0),
                limitCost: Number(plugin.limitCost || analysis.manifest?.limitCost || 1),
                description: plugin.description || analysis.manifest?.description || '',
                usage: plugin.usage || analysis.manifest?.usage || '',
                execute: plugin.execute
            };

            // Feature files already carry their standardized triples (canonical + Indonesian alias +
            // abbreviation, three names per logical action). The loader therefore registers exactly
            // what each file declares: every name is dispatchable, and each alias resolves back to
            // its action's canonical command. Nothing is re-derived here — the file is the source of
            // truth (`chunkCommands` only regroups the declared names into actions).
            nextPlugins.push(entry);
            categorySet.add(folderCat);
            for (const command of entry.commands) {
                nextCmdSet.add(command);
                if (!nextMap.has(command)) nextMap.set(command, []);
                nextMap.get(command).push(entry);
            }
            for (const action of entry.aliasActions) {
                for (const alias of action.aliases) {
                    nextAliasMap.set(`${relName}:${alias}`, action.canonical);
                    nextResolveMap.set(alias, action.canonical);
                }
            }
            for (const warning of analysis.warnings) warnings.push({ file: relName, warning });
        } catch (error) {
            loadErrors.push({ file: relName, error: error?.message || String(error) });
        }
    }

    const contractIssues = validatePluginSet(nextPlugins, { allowedDuplicates: ALLOWED_DUPLICATES });
    const previousUnexpected = new Set(getUnexpectedConflicts(loadedPlugins).map(conflictSignature));
    const nextUnexpected = getUnexpectedConflicts(nextPlugins);
    const introducedConflicts = nextUnexpected.filter((conflict) => !previousUnexpected.has(conflictSignature(conflict)));
    const previousContractIssues = new Set(validatePluginSet(loadedPlugins, { allowedDuplicates: ALLOWED_DUPLICATES }).map(contractIssueSignature));
    for (const issue of contractIssues) {
        const description = issue.type === 'duplicate-plugin-id'
            ? `ID plugin duplikat: ${issue.id}`
            : `Command ${issue.command} dimiliki lebih dari satu plugin: ${issue.files.join(', ')}`;
        warnings.push({ file: issue.files?.join(', ') || '<registry>', warning: description });
        if (!previousContractIssues.has(contractIssueSignature(issue))) {
            loadErrors.push({ file: '<registry>', error: description });
        }
    }
    for (const conflict of introducedConflicts) {
        loadErrors.push({
            file: '<registry>',
            error: `Konflik command baru ditolak: ${conflict.command} (${conflict.owners.join(', ')}).`
        });
    }

    const isInitialLoad = !hasLoadedSnapshot;
    const canCommit = shouldCommitPluginSnapshot(hasLoadedSnapshot, loadErrors);
    if (canCommit) {
        loadedPlugins = nextPlugins;
        commandMap = nextMap;
        activeAliasMap = nextAliasMap;
        activeResolveMap = nextResolveMap;
        validCommandsSet = nextCmdSet;
        validCommands = [...nextCmdSet].sort();
        hasLoadedSnapshot = true;
    } else {
        warnings.push({ file: '<registry>', warning: 'Reload dibatalkan; registry terakhir yang berhasil tetap digunakan.' });
    }

    lastLoadDiagnostics = {
        success: loadErrors.length === 0,
        committed: canCommit,
        initialLoad: isInitialLoad,
        candidatePluginCount: nextPlugins.length,
        activePluginCount: loadedPlugins.length,
        candidateCommandCount: nextCmdSet.size,
        activeCommandCount: validCommands.length,
        errors: loadErrors,
        warnings
    };

    if (!silent) {
        if (loadErrors.length && !canCommit) {
            console.error(chalk.red(`[Plugins] Reload dibatalkan (${loadErrors.length} masalah); ${loadedPlugins.length} plugin dari registry terakhir tetap aktif.`));
        } else {
            const suffix = loadErrors.length ? `; ${loadErrors.length} masalah saat startup` : '';
            console.log(chalk.cyan(`[Plugins] ${loadedPlugins.length} plugin dari ${categorySet.size} kategori (${validCommands.length} command)${suffix}`));
        }
    }

    if (canCommit) {
        await notifyMenuRefresh();
        if (isInitialLoad && process.env.DISABLE_HOT_RELOAD !== 'true') {
            startPluginHotReload();
        }
    }
    return {
        plugins: loadedPlugins,
        validCommands,
        categories: [...new Set(loadedPlugins.map((plugin) => plugin.folder))].sort(),
        errors: loadErrors,
        warnings,
        success: loadErrors.length === 0,
        committed: canCommit,
        diagnostics: lastLoadDiagnostics
    };
}

function validatePluginCandidate(plugin, options = {}) {
    const analysis = inspectPluginDefinition(plugin, {
        ...options,
        packageJson: options.packageJson || PACKAGE_JSON,
        requireCommands: true
    });
    const errors = [...analysis.errors];
    const targetFile = String(options.fileName || '').replace(/\\/g, '/').toLowerCase();
    const duplicateId = loadedPlugins.find((entry) => entry.id === analysis.id && String(entry.fileName).toLowerCase() !== targetFile);
    if (duplicateId) errors.push(`ID plugin ${analysis.id} sudah dipakai oleh ${duplicateId.fileName}.`);
    for (const command of analysis.commands) {
        if (RESERVED_COMMANDS.has(command)) errors.push(`Command inti .${command} tidak boleh ditimpa plugin baru.`);
        const owners = loadedPlugins.filter((entry) => {
            if (String(entry.fileName || '').toLowerCase() === targetFile) return false;
            const owned = Array.isArray(entry.commands) ? entry.commands : [];
            return owned.includes(command);
        });
        if (owners.length) errors.push(`Command .${command} sudah dimiliki ${owners.map((entry) => entry.fileName).join(', ')}.`);
    }
    return { ...analysis, ok: errors.length === 0, errors };
}

// Rebuild the dynamic menu after the registry commits. Lazy dynamic import avoids a cycle:
// the menu module reads back from this loader, so it must not be imported at load time.
async function notifyMenuRefresh() {
    try {
        const registry = await import('../services/menu-registry.js');
        const refresh = registry?.refresh || registry?.default?.refresh;
        if (typeof refresh === 'function') refresh();
    } catch (error) {
        console.error(chalk.yellow('[Plugins] Menu refresh gagal:'), error?.message || error);
    }
}


function collectPluginWatchDirs(dir) {
    if (!fs.existsSync(dir)) return [];
    const dirs = [dir];
    try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (entry.isDirectory() && !entry.name.startsWith('.')) {
                dirs.push(...collectPluginWatchDirs(path.join(dir, entry.name)));
            }
        }
    } catch (_) {}
    return dirs;
}

async function runHotReloadBatch() {
    if (hotReloadRunning) return;
    if (!pendingChangedFiles.size) return;
    hotReloadRunning = true;
    const batch = new Set(pendingChangedFiles);
    pendingChangedFiles.clear();
    const labels = [...batch].slice(0, 4).map((fp) => toRelativeName(fp));
    if (batch.size > 4) labels.push(`+${batch.size - 4} lainnya`);
    const startedAt = Date.now();
    try {
        console.log(chalk.cyan(`[HotReload] Perubahan terdeteksi (${labels.join(', ')}) -> memuat ulang...`));
        const res = await loadAllPlugins(true, { changedFiles: batch });
        startPluginHotReload(true);
        const elapsed = Date.now() - startedAt;
        if (res.success) {
            console.log(chalk.green(`[HotReload] Sukses (${res.plugins.length} plugin, ${res.validCommands.length} command aktif) dalam ${elapsed}ms.`));
        } else {
            console.error(chalk.red(`[HotReload] Gagal (${res.errors.length} error); registry sebelumnya tetap dipertahankan:`));
            for (const issue of res.errors.slice(0, 5)) {
                console.error(chalk.red(`  • ${issue.file}: ${issue.error}`));
            }
        }
    } catch (err) {
        console.error(chalk.red('[HotReload] Error tak terduga:'), err?.message || err);
    } finally {
        hotReloadRunning = false;
        if (pendingChangedFiles.size > 0) {
            scheduleHotReloadBatch();
        }
    }
}

function scheduleHotReloadBatch() {
    if (hotReloadTimer) clearTimeout(hotReloadTimer);
    hotReloadTimer = setTimeout(() => {
        hotReloadTimer = null;
        runHotReloadBatch();
    }, 350);
    if (typeof hotReloadTimer.unref === 'function') hotReloadTimer.unref();
}

function startPluginHotReload(silentIfAlreadyWatching = false) {
    const dirs = collectPluginWatchDirs(PLUGINS_DIR);
    let added = 0;
    for (const dir of dirs) {
        if (watchedDirs.has(dir)) continue;
        try {
            const watcher = fs.watch(dir, (eventType, filename) => {
                if (!filename) return;
                const name = String(filename);
                const fullPath = path.join(dir, name);
                if (name.endsWith('.js')) {
                    pendingChangedFiles.add(fullPath);
                    scheduleHotReloadBatch();
                } else {
                    try {
                        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
                            startPluginHotReload(true);
                        }
                    } catch (_) {}
                }
            });
            if (typeof watcher.unref === 'function') watcher.unref();
            watcher.on('error', () => {});
            activeWatchers.push(watcher);
            watchedDirs.add(dir);
            added++;
        } catch (_) {}
    }
    if (added > 0 && !silentIfAlreadyWatching) {
        console.log(chalk.green(`[HotReload] Aktif memantau ${watchedDirs.size} direktori plugin (auto-reload setiap perubahan .js).`));
    }
    return watchedDirs.size;
}

function stopPluginHotReload() {
    if (hotReloadTimer) {
        clearTimeout(hotReloadTimer);
        hotReloadTimer = null;
    }
    while (activeWatchers.length) {
        const w = activeWatchers.pop();
        try { w.close(); } catch (_) {}
    }
    watchedDirs.clear();
    pendingChangedFiles.clear();
}

async function dispatch(command, ctx) {
    const candidates = commandMap.get(String(command || '').toLowerCase());
    if (!candidates || candidates.length === 0) return false;
    for (const plugin of candidates) {
        const inputCommand = String(command || '').toLowerCase();
        const canonicalCommand = activeAliasMap.get(`${plugin.fileName}:${inputCommand}`) || inputCommand;
        const dispatchContext = canonicalCommand === String(ctx?.command || '').toLowerCase()
            ? ctx
            : { ...ctx, command: canonicalCommand, originalCommand: inputCommand };
        const handled = await plugin.execute(dispatchContext);
        if (handled !== false) return true;
    }
    return false;
}

function getValidCommands() {
    return validCommands;
}

function resolveCommandAlias(command) {
    const name = String(command || '').toLowerCase();
    return activeResolveMap.get(name) || name;
}

function getValidCommandsSet() {
    return validCommandsSet;
}

function getPluginByCommand(command) {
    const candidates = commandMap.get(String(command || '').toLowerCase());
    return (candidates && candidates.length > 0) ? candidates[0] : null;
}

function getLoadedPlugins() {
    return loadedPlugins;
}

function getPluginRegistry(disabledCommands = []) {
    return buildPluginRegistry(getLoadedPlugins(), disabledCommands);
}

function getPluginDiagnostics() {
    return lastLoadDiagnostics;
}

export {
    PLUGINS_DIR,
    PLUGIN_PRIORITY,
    RESERVED_COMMANDS,
    getPluginFiles,
    loadAllPlugins,
    dispatch,
    getValidCommands,
    resolveCommandAlias,
    getValidCommandsSet,
    getPluginByCommand,
    getLoadedPlugins,
    getPluginRegistry,
    getPluginDiagnostics,
    validatePluginCandidate,
    startPluginHotReload,
    stopPluginHotReload
};
export default {
    PLUGINS_DIR,
    PLUGIN_PRIORITY,
    RESERVED_COMMANDS,
    getPluginFiles,
    loadAllPlugins,
    dispatch,
    getValidCommands,
    resolveCommandAlias,
    getValidCommandsSet,
    getPluginByCommand,
    getLoadedPlugins,
    getPluginRegistry,
    getPluginDiagnostics,
    validatePluginCandidate,
    startPluginHotReload,
    stopPluginHotReload
};
