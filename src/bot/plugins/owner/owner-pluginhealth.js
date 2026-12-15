'use strict';

import { formatCard } from '../../../utils/formatter.js';

const STATUS_LABELS = {
    ready: 'SIAP',
    partial: 'SEBAGIAN NONAKTIF',
    disabled: 'NONAKTIF',
    degraded: 'DEPENDENSI BERMASALAH',
    unregistered: 'BELUM TERDAFTAR'
};

function renderPlugin(plugin) {
    const features = plugin.features.length
        ? plugin.features.slice(0, 10).map((feature) => `${feature.source === 'declared' ? '✓' : '~'} ${feature.label}`).join('\n')
        : 'Belum ada sinyal kemampuan yang terdeteksi.';
    const missing = [
        ...plugin.dependencies.missingRequired.map((name) => `Wajib: ${name}`),
        ...plugin.dependencies.missingOptional.map((name) => `Opsional: ${name}`)
    ];
    const unresolvedImports = plugin.dependencies.detected
        .filter((item) => item.status === 'missing')
        .map((item) => `Import statis belum ter-resolve: ${item.specifier}`);
    const warnings = [...plugin.warnings, ...missing, ...unresolvedImports];
    return [
        `*${plugin.name}*`,
        `ID: ${plugin.id}`,
        `File: ${plugin.fileName}`,
        `Status: ${STATUS_LABELS[plugin.status] || plugin.status}`,
        `Command (${plugin.commands.length}): ${plugin.commands.join(', ') || '-'}`,
        `Command aktif: ${plugin.activeCommands.join(', ') || '-'}`,
        `Sinyal kemampuan:\n${features}`,
        warnings.length ? `Catatan:\n${warnings.slice(0, 5).map((item) => `• ${item}`).join('\n')}` : 'Catatan: tidak ada peringatan metadata.'
    ].join('\n');
}

export default {
    name: 'pluginhealth',
    category: 'owner',
    commands: ['pluginhealth', 'kelolapluginhealth', 'plgnth'],

    async execute(ctx) {
        const { sock, args, isCreator, isMainOwner, Reply, pluginLoader, botCtx, usedPrefix } = ctx;
        if (!isMainOwner || !isCreator) return Reply(global.mess.owner);

        try {
            const disabled = botCtx.getRootDb()?.settings?.disabledCommands || [];
            const registry = pluginLoader.getPluginRegistry(disabled);
            const target = String(args[0] || '').trim().toLowerCase();

            if (target) {
                const matches = registry.plugins.filter((plugin) =>
                    plugin.id === target ||
                    plugin.name.toLowerCase() === target ||
                    plugin.fileName.toLowerCase() === target ||
                    plugin.fileName.toLowerCase() === `${target}.js` ||
                    plugin.category === target ||
                    plugin.folder === target ||
                    plugin.commands.includes(target) ||
                    plugin.features.some((feature) => feature.id === target)
                );
                if (!matches.length) return Reply(`Tidak ditemukan plugin/fitur dengan kata kunci \`${target}\`.`);
                return Reply(matches.slice(0, 8).map(renderPlugin).join('\n\n────────────────\n\n') +
                    (matches.length > 8 ? `\n\nMenampilkan 8 dari ${matches.length} hasil.` : ''));
            }

            const statusLines = Object.entries(registry.statusCounts)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([status, count]) => `• ${STATUS_LABELS[status] || status}: ${count}`);
            const topFeatures = registry.features
                .slice()
                .sort((a, b) => b.pluginCount - a.pluginCount || a.id.localeCompare(b.id))
                .slice(0, 12)
                .map((feature) => `• ${feature.label}: ${feature.pluginCount} plugin (${feature.declaredCount} deklarasi, ${feature.inferredCount} indikasi)`);
            const unregistered = registry.plugins.filter((plugin) => plugin.registrationStatus === 'unregistered').slice(0, 12);
            const diagnostics = typeof pluginLoader.getPluginDiagnostics === 'function'
                ? pluginLoader.getPluginDiagnostics()
                : null;
            const runtimeIssues = diagnostics?.errors?.length
                ? `\n\n*Masalah pemuatan terakhir (${diagnostics.errors.length})*\n${diagnostics.errors.slice(0, 5).map((item) => `• ${item.file}: ${item.error}`).join('\n')}`
                : '';

            return Reply(formatCard({
                icon: '🧪',
                title: 'PLUGIN & FEATURE HEALTH AUDIT',
                rows: [
                    { label: 'Plugin terdaftar', value: `${registry.registeredPlugins}/${registry.totalPlugins}` },
                    { label: 'Plugin tanpa command', value: String(registry.unregisteredPlugins) },
                    { label: 'Command unik', value: String(registry.totalCommands) },
                    { label: 'Kemampuan terindikasi', value: String(registry.featureCount) },
                    { label: 'Masalah dependency deklaratif', value: String(registry.dependencyIssueCount) },
                    { label: 'Konflik command', value: String(registry.conflicts.length) },
                    { label: 'ID plugin duplikat', value: String(registry.duplicateIds.length) }
                ],
                body:
                    `*Status plugin*\n${statusLines.join('\n') || '• Tidak ada data'}\n\n` +
                    `*Kemampuan yang sering ditemukan*\n${topFeatures.join('\n') || '• Belum terdeteksi'}\n` +
                    (unregistered.length ? `\n*Perlu pemeriksaan command*\n${unregistered.map((plugin) => `• ${plugin.fileName}`).join('\n')}` : '') +
                    runtimeIssues,
                footer: `Detail: ${usedPrefix}pluginhealth <kategori|plugin|command|feature-id>`
            }));
        } catch (error) {
            console.error('[pluginhealth]', error);
            return Reply(`Gagal menjalankan audit plugin: ${error.message}`);
        }
    }
};
