import { chunkCommands, NAMES_PER_ACTION } from './command-aliases.js';

import fs from 'node:fs';
import path from 'node:path';
import { isBuiltin } from 'node:module';

const COMMAND_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const FEATURE_RULES = [
    { id: 'message.send', label: 'Pengiriman pesan', patterns: [/\.sendMessage\s*\(/, /\bReply\s*\(/] },
    { id: 'message.interactive', label: 'Pesan interaktif', patterns: [/interactiveMessage/, /nativeFlowMessage/, /buttonsMessage/, /listMessage/] },
    { id: 'media.image', label: 'Pemrosesan gambar', patterns: [/imageMessage/, /\bsharp\b/, /createCanvas\s*\(/, /removeBackground/, /upscaleImage/] },
    { id: 'media.audio', label: 'Pemrosesan audio', patterns: [/audioMessage/, /toAudio\s*\(/, /toPTT\s*\(/, /fluent-ffmpeg/, /ffmpeg/] },
    { id: 'media.video', label: 'Pemrosesan video', patterns: [/videoMessage/, /toVideo\s*\(/, /compressvid/, /downloadVideo/] },
    { id: 'media.sticker', label: 'Pembuatan stiker', patterns: [/stickerMessage/, /toSticker\s*\(/, /node-webpmux/, /webp/] },
    { id: 'network.http', label: 'Akses jaringan / HTTP', patterns: [/\baxios\b/, /\bfetch\s*\(/, /https?\.request\s*\(/, /https?:\/\//] },
    { id: 'storage.database', label: 'Akses database', patterns: [/global\.db\b/, /botCtx\.(?:getSection|setSection|getRootDb)/, /\bdatabase\.(?:read|write|save)/] },
    { id: 'storage.filesystem', label: 'Akses berkas lokal', patterns: [/\bfs\.(?:readFile|writeFile|existsSync|mkdir|unlink|createReadStream)/, /\bcreateWriteStream\s*\(/] },
    { id: 'system.process', label: 'Eksekusi proses sistem', patterns: [/child_process/, /\bexecSync?\s*\(/, /\bspawnSync?\s*\(/] },
    { id: 'group.context', label: 'Konteks grup', patterns: [/\bm\.isGroup\b/, /\bm\.metadata\b/, /groupMetadata\s*\(/] },
    { id: 'group.moderation', label: 'Moderasi grup', patterns: [/\bm\.isAdmin\b/, /groupParticipantsUpdate\s*\(/, /groupSettingUpdate\s*\(/, /\bkick\b/] },
    { id: 'permission.owner', label: 'Pemeriksaan hak owner', patterns: [/\bisCreator\b/, /\bisMainOwner\b/, /\bisOwner\b/] },
    { id: 'permission.premium', label: 'Pemeriksaan hak premium', patterns: [/\bisPrem\b/, /isPremiumUser\s*\(/, /isPremium\s*\(/] },
    { id: 'whatsapp.channel', label: 'Fitur WhatsApp Channel', patterns: [/@newsletter/, /newsletterMetadata/, /newsletterFollow/, /newsletter.*send/i] },
    { id: 'whatsapp.group', label: 'Operasi WhatsApp Group', patterns: [/groupParticipantsUpdate\s*\(/, /groupSettingUpdate\s*\(/] },
    { id: 'schedule.timer', label: 'Penjadwalan / timer', patterns: [/setInterval\s*\(/, /setTimeout\s*\(/, /persistent-scheduler/, /schedule(?:d|At)?\s*\(/i] }
];

function unique(values) {
    return [...new Set(values)];
}

function normalizeCommand(value) {
    if (typeof value !== 'string') return null;
    const command = value.trim().toLowerCase();
    return COMMAND_PATTERN.test(command) ? command : null;
}

function extractLiteralCases(sourceCode) {
    const matches = [...String(sourceCode || '').matchAll(/case\s+['"`]([^'"`]+)['"`]\s*:/g)];
    return unique(matches.map((match) => String(match[1]).trim().toLowerCase()).filter((value) => COMMAND_PATTERN.test(value)));
}

function getPluginManifest(plugin) {
    const manifest = plugin && typeof plugin.manifest === 'object' && plugin.manifest
        ? plugin.manifest
        : (plugin && typeof plugin.metadata === 'object' && plugin.metadata ? plugin.metadata : {});
    return manifest;
}

function readArray(source, keys) {
    for (const key of keys) {
        const value = source && source[key];
        if (Array.isArray(value)) return value;
    }
    return [];
}

function normalizeDeclaredFeatures(plugin) {
    const manifest = getPluginManifest(plugin);
    const raw = readArray(plugin, ['features', 'capabilities']).length
        ? readArray(plugin, ['features', 'capabilities'])
        : readArray(manifest, ['features', 'capabilities']);
    const normalized = [];
    for (const item of raw) {
        if (typeof item === 'string') {
            const id = item.trim().toLowerCase();
            if (id) normalized.push({ id, label: id, source: 'declared' });
        } else if (item && typeof item === 'object') {
            const id = String(item.id || item.name || '').trim().toLowerCase();
            if (id) normalized.push({
                id,
                label: String(item.label || item.name || id).trim(),
                source: 'declared'
            });
        }
    }
    return normalized;
}

function detectFeatures(sourceCode, plugin = {}) {
    const source = String(sourceCode || '');
    const declared = normalizeDeclaredFeatures(plugin);
    const detected = FEATURE_RULES
        .filter((rule) => rule.patterns.some((pattern) => pattern.test(source)))
        .map((rule) => ({ id: rule.id, label: rule.label, source: 'inferred' }));
    const byId = new Map();
    for (const feature of [...detected, ...declared]) {
        const previous = byId.get(feature.id);
        if (!previous || feature.source === 'declared') byId.set(feature.id, feature);
    }
    return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function extractStaticDependencies(sourceCode) {
    const source = String(sourceCode || '');
    const values = [];
    const patterns = [
        /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
        /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
        /\bimport\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/g
    ];
    for (const pattern of patterns) {
        for (const match of source.matchAll(pattern)) values.push(match[1]);
    }
    return unique(values.filter(Boolean)).sort();
}

function getPackageName(specifier) {
    if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) return '';
    const parts = specifier.split('/');
    return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

function resolveLocalTarget(specifier, baseDir) {
    const candidate = path.resolve(baseDir, specifier);
    const probes = [
        candidate,
        `${candidate}.js`,
        `${candidate}.mjs`,
        `${candidate}.cjs`,
        path.join(candidate, 'index.js'),
        path.join(candidate, 'index.mjs')
    ];
    return probes.find((target) => fs.existsSync(target) && fs.statSync(target).isFile()) || '';
}

function resolvePackageTarget(specifier, baseDir) {
    const pkgName = getPackageName(specifier);
    if (!pkgName) return '';
    let dir = path.resolve(baseDir || process.cwd());
    while (true) {
        const pkgDir = path.join(dir, 'node_modules', pkgName);
        if (fs.existsSync(path.join(pkgDir, 'package.json'))) {
            return path.join(pkgDir, 'package.json');
        }
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    return '';
}

function resolveSpecifier(specifier, filePath) {
    if (isBuiltin(specifier)) return { status: 'builtin', resolved: specifier };
    const baseDir = filePath ? path.dirname(path.resolve(filePath)) : process.cwd();
    if (specifier.startsWith('.') || specifier.startsWith('/')) {
        const resolved = resolveLocalTarget(specifier, baseDir);
        if (resolved) return { status: 'available', resolved };
        return { status: 'missing', resolved: '', error: 'ERR_MODULE_NOT_FOUND' };
    }
    const resolved = resolvePackageTarget(specifier, baseDir);
    if (resolved) return { status: 'available', resolved };
    return { status: 'missing', resolved: '', error: 'ERR_MODULE_NOT_FOUND' };
}

function dependencyDeclarations(plugin) {
    const manifest = getPluginManifest(plugin);
    const dependencies = plugin && plugin.dependencies && typeof plugin.dependencies === 'object' ? plugin.dependencies : {};
    const manifestDependencies = manifest.dependencies && typeof manifest.dependencies === 'object' ? manifest.dependencies : {};
    const required = unique([
        ...readArray(plugin, ['requiredDependencies', 'requires']),
        ...readArray(dependencies, ['required']),
        ...readArray(manifest, ['requiredDependencies', 'requires']),
        ...readArray(manifestDependencies, ['required'])
    ].map((item) => String(item || '').trim()).filter(Boolean));
    const optional = unique([
        ...readArray(plugin, ['optionalDependencies']),
        ...readArray(dependencies, ['optional']),
        ...readArray(manifest, ['optionalDependencies']),
        ...readArray(manifestDependencies, ['optional'])
    ].map((item) => String(item || '').trim()).filter(Boolean));
    return { required, optional };
}

function inspectDependencies(plugin, sourceCode, filePath, packageJson = {}) {
    const detected = extractStaticDependencies(sourceCode).map((specifier) => {
        const resolution = resolveSpecifier(specifier, filePath);
        const packageName = getPackageName(specifier);
        const declaredIn = packageName && packageJson.dependencies?.[packageName]
            ? 'dependencies'
            : (packageName && packageJson.optionalDependencies?.[packageName] ? 'optionalDependencies' : 'not-declared');
        return {
            specifier,
            packageName: packageName || null,
            status: resolution.status,
            declaredIn,
            resolved: resolution.resolved || undefined,
            error: resolution.error || undefined
        };
    });
    const declared = dependencyDeclarations(plugin);
    const resolveDeclared = (name, kind) => {
        const result = resolveSpecifier(name, filePath);
        return { name, kind, available: result.status === 'available' || result.status === 'builtin', status: result.status };
    };
    const required = declared.required.map((name) => resolveDeclared(name, 'required'));
    const optional = declared.optional.map((name) => resolveDeclared(name, 'optional'));
    return {
        detected,
        required,
        optional,
        missingRequired: required.filter((item) => !item.available).map((item) => item.name),
        missingOptional: optional.filter((item) => !item.available).map((item) => item.name)
    };
}

function inspectPluginDefinition(plugin, options = {}) {
    const source = String(options.source || '');
    const fileName = String(options.fileName || '');
    const folder = String(options.folder || options.category || '');
    const manifest = getPluginManifest(plugin);
    const errors = [];
    const warnings = [];

    if (!plugin || typeof plugin !== 'object') errors.push('Plugin harus mengekspor object CommonJS.');
    if (plugin && plugin.category && folder && String(plugin.category).trim().toLowerCase() !== String(folder).trim().toLowerCase()) {
        warnings.push(`Kategori metadata (${plugin.category}) berbeda dari folder (${folder}); keduanya dicatat terpisah.`);
    }
    if (plugin && typeof plugin.execute !== 'function') errors.push('Plugin wajib mengekspor execute(ctx).');

    if (plugin && plugin.commands !== undefined && !Array.isArray(plugin.commands)) {
        errors.push('commands harus berupa array string.');
    }
    if (manifest.commands !== undefined && !Array.isArray(manifest.commands)) {
        errors.push('manifest.commands harus berupa array string.');
    }
    const hasRuntimeCommands = Array.isArray(plugin?.commands) && plugin.commands.length > 0;
    const hasManifestCommands = Array.isArray(manifest.commands) && manifest.commands.length > 0;
    const rawCommands = hasRuntimeCommands
        ? plugin.commands
        : (hasManifestCommands ? manifest.commands : (Array.isArray(plugin?.commands) ? plugin.commands : null));
    let commandSource = 'none';
    let commandValues = [];
    if (rawCommands && rawCommands.length > 0) {
        commandSource = hasRuntimeCommands ? 'runtime-metadata' : 'manifest';
        commandValues = rawCommands;
    } else {
        const fallback = extractLiteralCases(source);
        if (fallback.length > 0) {
            commandSource = 'source-case-fallback';
            commandValues = fallback;
        }
    }

    const commands = [];
    const invalidCommands = [];
    for (const value of commandValues) {
        const normalized = normalizeCommand(value);
        if (!normalized) invalidCommands.push(value);
        else commands.push(normalized);
    }
    const duplicateCommands = commands.filter((command, index) => commands.indexOf(command) !== index);
    const normalizedCommands = unique(commands);
    // Feature files declare their standardized triples directly: each logical action is exactly
    // three consecutive names in `commands` — [canonical, Indonesian alias, abbreviation]. The
    // inspector reads those triples back verbatim (never re-derives them from the source), so what
    // a file declares is exactly what the bot registers and dispatches.
    const registeredCommands = normalizedCommands;
    const aliasActions = chunkCommands(registeredCommands);

    if (invalidCommands.length) errors.push(`Command tidak valid: ${invalidCommands.map((item) => String(item)).slice(0, 8).join(', ')}.`);
    if (duplicateCommands.length) errors.push(`Command duplikat dalam plugin: ${unique(duplicateCommands).join(', ')}.`);
    if (!normalizedCommands.length) {
        warnings.push('Tidak ada command yang dapat didaftarkan dari metadata atau fallback source.');
        if (options.requireCommands) errors.push('Plugin baru wajib mendeklarasikan minimal satu command valid.');
    }

    const rawName = plugin?.name;
    if (rawName !== undefined && (typeof rawName !== 'string' || !rawName.trim() || rawName.trim().length > 100)) {
        errors.push('Nama plugin harus berupa string 1–100 karakter.');
    }
    const rawCategory = plugin?.category;
    if (rawCategory !== undefined && (typeof rawCategory !== 'string' || !rawCategory.trim() || rawCategory.trim().length > 64)) {
        errors.push('Kategori plugin harus berupa string 1–64 karakter.');
    }
    const manifestId = manifest.id || plugin?.id;
    if (manifestId !== undefined && (typeof manifestId !== 'string' || !/^[a-z0-9][a-z0-9._:/-]{0,127}$/i.test(manifestId.trim()))) {
        errors.push('manifest.id harus berupa ID stabil dengan karakter huruf, angka, titik, garis miring, titik dua, _ atau -.');
    }
    if (manifest.schemaVersion !== undefined && (!Number.isInteger(manifest.schemaVersion) || manifest.schemaVersion < 1)) {
        errors.push('manifest.schemaVersion harus berupa integer minimal 1.');
    }
    if (manifest.description !== undefined && (typeof manifest.description !== 'string' || manifest.description.length > 500)) {
        errors.push('manifest.description harus berupa string maksimal 500 karakter.');
    }

    const features = detectFeatures(source, plugin || {});
    const dependencies = inspectDependencies(plugin || {}, source, options.filePath, options.packageJson || {});
    if (dependencies.missingRequired.length) {
        warnings.push(`Dependensi wajib yang dinyatakan tidak tersedia: ${dependencies.missingRequired.join(', ')}.`);
    }
    if (dependencies.missingOptional.length) {
        warnings.push(`Dependensi opsional tidak tersedia: ${dependencies.missingOptional.join(', ')}.`);
    }

    const id = String(manifestId || `${folder || 'uncategorized'}/${path.basename(fileName, '.js') || 'unknown'}`)
        .trim().toLowerCase();
    const registered = registeredCommands.length >= NAMES_PER_ACTION;
    return {
        ok: errors.length === 0,
        errors,
        warnings,
        id,
        name: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : path.basename(fileName, '.js'),
        category: typeof rawCategory === 'string' && rawCategory.trim() ? rawCategory.trim().toLowerCase() : (folder || 'uncategorized'),
        commands: registeredCommands,
        aliasActions,
        commandSource,
        registered,
        registrationStatus: registered ? 'registered' : 'unregistered',
        manifest: {
            schemaVersion: Number.isInteger(manifest.schemaVersion) ? manifest.schemaVersion : 1,
            version: typeof manifest.version === 'string' ? manifest.version : '',
            description: typeof manifest.description === 'string' ? manifest.description : ''
        },
        features,
        dependencies
    };
}

function validatePluginSet(plugins, options = {}) {
    const seenIds = new Map();
    const commandOwners = new Map();
    const errors = [];
    for (const plugin of Array.isArray(plugins) ? plugins : []) {
        const id = String(plugin?.id || '').toLowerCase();
        if (id) {
            if (seenIds.has(id)) errors.push({ type: 'duplicate-plugin-id', id, files: [seenIds.get(id), plugin.fileName] });
            else seenIds.set(id, plugin.fileName);
        }
        for (const command of Array.isArray(plugin?.commands) ? plugin.commands : []) {
            if (!commandOwners.has(command)) commandOwners.set(command, []);
            commandOwners.get(command).push(plugin.fileName || plugin.name || id);
        }
    }
    for (const [command, owners] of commandOwners) {
        if (owners.length < 2) continue;
        const allowed = options.allowedDuplicates instanceof Map ? options.allowedDuplicates.get(command) : null;
        const ownerSet = new Set(owners);
        const allowedSet = allowed instanceof Set ? allowed : null;
        const matchesAllowed = allowedSet && ownerSet.size === allowedSet.size && [...allowedSet].every((owner) => ownerSet.has(owner));
        if (!matchesAllowed) errors.push({ type: 'duplicate-command', command, files: unique(owners).sort() });
    }
    return errors;
}


function shouldCommitPluginSnapshot(hasPreviousSnapshot, errors) {
    return !hasPreviousSnapshot || !Array.isArray(errors) || errors.length === 0;
}

export {
    COMMAND_PATTERN,
    FEATURE_RULES,
    normalizeCommand,
    extractLiteralCases,
    normalizeDeclaredFeatures,
    detectFeatures,
    extractStaticDependencies,
    dependencyDeclarations,
    inspectDependencies,
    inspectPluginDefinition,
    validatePluginSet,
    shouldCommitPluginSnapshot
};

export default {
    COMMAND_PATTERN,
    FEATURE_RULES,
    normalizeCommand,
    extractLiteralCases,
    normalizeDeclaredFeatures,
    detectFeatures,
    extractStaticDependencies,
    dependencyDeclarations,
    inspectDependencies,
    inspectPluginDefinition,
    validatePluginSet,
    shouldCommitPluginSnapshot
};
