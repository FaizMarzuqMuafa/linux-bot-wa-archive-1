import { normalizeCommand } from './plugin-inspector.js';

function normalizePlugin(plugin) {
    const commands = [...new Set((Array.isArray(plugin?.commands) ? plugin.commands : [])
        .map(normalizeCommand)
        .filter(Boolean))].sort();
    const features = Array.isArray(plugin?.features)
        ? plugin.features.map((feature) => ({
            id: String(feature?.id || feature || '').trim().toLowerCase(),
            label: String(feature?.label || feature?.id || feature || '').trim(),
            source: feature?.source === 'declared' ? 'declared' : 'inferred'
        })).filter((feature) => feature.id)
        : [];
    const dependencies = plugin?.dependencies && typeof plugin.dependencies === 'object'
        ? plugin.dependencies
        : {};
    return {
        id: String(plugin?.id || plugin?.fileName || 'unknown').toLowerCase(),
        name: String(plugin?.name || plugin?.fileName || 'unknown'),
        category: String(plugin?.category || plugin?.folder || 'uncategorized').toLowerCase(),
        folder: String(plugin?.folder || plugin?.category || 'uncategorized').toLowerCase(),
        fileName: String(plugin?.fileName || ''),
        commands,
        commandSource: String(plugin?.commandSource || 'unknown'),
        registrationStatus: plugin?.registrationStatus === 'unregistered' || commands.length === 0 ? 'unregistered' : 'registered',
        features,
        dependencies: {
            detected: Array.isArray(dependencies.detected) ? dependencies.detected : [],
            required: Array.isArray(dependencies.required) ? dependencies.required : [],
            optional: Array.isArray(dependencies.optional) ? dependencies.optional : [],
            missingRequired: Array.isArray(dependencies.missingRequired) ? dependencies.missingRequired : [],
            missingOptional: Array.isArray(dependencies.missingOptional) ? dependencies.missingOptional : []
        },
        warnings: Array.isArray(plugin?.warnings) ? plugin.warnings.map(String) : [],
        loadStatus: String(plugin?.loadStatus || 'loaded'),
        manifest: plugin?.manifest && typeof plugin.manifest === 'object' ? plugin.manifest : {}
    };
}

function buildPluginRegistry(plugins, disabledCommands = []) {
    const disabled = new Set((Array.isArray(disabledCommands) ? disabledCommands : [])
        .map(normalizeCommand).filter(Boolean));
    const normalized = (Array.isArray(plugins) ? plugins : []).map(normalizePlugin);
    const commandOwners = new Map();
    const categories = new Map();
    const features = new Map();
    const pluginIds = new Map();

    for (const plugin of normalized) {
        if (!categories.has(plugin.category)) categories.set(plugin.category, []);
        categories.get(plugin.category).push(plugin.fileName);
        if (!pluginIds.has(plugin.id)) pluginIds.set(plugin.id, []);
        pluginIds.get(plugin.id).push(plugin.fileName || plugin.name);
        for (const command of plugin.commands) {
            if (!commandOwners.has(command)) commandOwners.set(command, []);
            commandOwners.get(command).push(plugin.fileName || plugin.name);
        }
        for (const feature of plugin.features) {
            if (!features.has(feature.id)) features.set(feature.id, { id: feature.id, label: feature.label, pluginCount: 0, declaredCount: 0, inferredCount: 0 });
            const row = features.get(feature.id);
            row.pluginCount += 1;
            if (feature.source === 'declared') row.declaredCount += 1;
            else row.inferredCount += 1;
        }
    }

    const entries = normalized.map((plugin) => {
        const activeCommands = plugin.commands.filter((command) => !disabled.has(command));
        const disabledForPlugin = plugin.commands.filter((command) => disabled.has(command));
        const missingRequired = plugin.dependencies.missingRequired;
        let status = 'ready';
        if (plugin.registrationStatus === 'unregistered') status = 'unregistered';
        else if (missingRequired.length > 0) status = 'degraded';
        else if (activeCommands.length === 0 && plugin.commands.length > 0) status = 'disabled';
        else if (disabledForPlugin.length > 0) status = 'partial';
        return {
            ...plugin,
            enabled: plugin.registrationStatus !== 'unregistered' && activeCommands.length > 0,
            ready: status === 'ready' || status === 'partial',
            status,
            activeCommands,
            disabledCommands: disabledForPlugin
        };
    });

    const conflicts = [...commandOwners.entries()]
        .filter(([, owners]) => new Set(owners).size > 1)
        .map(([command, owners]) => ({ command, owners: [...new Set(owners)].sort() }))
        .sort((a, b) => a.command.localeCompare(b.command));
    const duplicateIds = [...pluginIds.entries()]
        .filter(([, owners]) => new Set(owners).size > 1)
        .map(([id, owners]) => ({ id, owners: [...new Set(owners)].sort() }))
        .sort((a, b) => a.id.localeCompare(b.id));

    const statusCounts = entries.reduce((counts, plugin) => {
        counts[plugin.status] = (counts[plugin.status] || 0) + 1;
        return counts;
    }, {});
    const uniqueDependencyIssues = new Set(entries.flatMap((plugin) => [
        ...plugin.dependencies.missingRequired.map((name) => `required:${name}`),
        ...plugin.dependencies.missingOptional.map((name) => `optional:${name}`)
    ]));

    return {
        totalPlugins: entries.length,
        totalCategories: categories.size,
        totalCommands: commandOwners.size,
        disabledCommandCount: disabled.size,
        registeredPlugins: entries.filter((plugin) => plugin.registrationStatus === 'registered').length,
        unregisteredPlugins: entries.filter((plugin) => plugin.registrationStatus === 'unregistered').length,
        statusCounts,
        featureCount: features.size,
        features: [...features.values()].sort((a, b) => a.id.localeCompare(b.id)),
        dependencyIssueCount: uniqueDependencyIssues.size,
        plugins: entries.sort((a, b) => a.category.localeCompare(b.category) || a.fileName.localeCompare(b.fileName)),
        categories: [...categories.entries()].map(([name, files]) => ({ name, pluginCount: files.length })).sort((a, b) => a.name.localeCompare(b.name)),
        conflicts,
        duplicateIds
    };
}

export { normalizePlugin, buildPluginRegistry };

export default {
    normalizePlugin,
    buildPluginRegistry
};
