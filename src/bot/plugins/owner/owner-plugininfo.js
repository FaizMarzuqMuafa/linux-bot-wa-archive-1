import { formatCard } from '../../../utils/formatter.js';

export default {
    name: 'plugininfo',
    category: 'owner',
    commands: ['plugininfo', 'kelolaplugininfo', 'plgnnf'],

    async execute(ctx) {
        const { sock, args, isCreator, isMainOwner, Reply, pluginLoader, botCtx, usedPrefix } = ctx;
        if (!isMainOwner || !isCreator) return Reply(global.mess.owner);

        try {
            const disabled = botCtx.getRootDb()?.settings?.disabledCommands || [];
            const registry = pluginLoader.getPluginRegistry(disabled);
            const target = String(args[0] || '').trim().toLowerCase();

            if (target) {
                const matches = registry.plugins.filter((plugin) =>
                    plugin.name.toLowerCase() === target ||
                    plugin.fileName.toLowerCase() === target ||
                    plugin.fileName.toLowerCase() === `${target}.js` ||
                    plugin.category === target ||
                    plugin.folder === target ||
                    plugin.commands.includes(target)
                );
                if (!matches.length) return Reply(`Plugin/kategori/command \`${target}\` tidak ditemukan.`);
                const lines = matches.slice(0, 12).map((plugin, index) => {
                    const featureLabels = plugin.features.slice(0, 6).map((feature) => `${feature.source === 'declared' ? '✓' : '~'} ${feature.label}`);
                    const dependencyIssues = [
                        ...plugin.dependencies.missingRequired.map((name) => `wajib:${name}`),
                        ...plugin.dependencies.missingOptional.map((name) => `opsional:${name}`)
                    ];
                    return [
                        `${index + 1}. *${plugin.name}*`,
                        `   ID: ${plugin.id}`,
                        `   Kategori/File: ${plugin.category} · ${plugin.fileName}`,
                        `   Status: ${plugin.status.toUpperCase()}${plugin.enabled ? ' / command aktif' : ' / tidak aktif'}`,
                        `   Command: ${plugin.commands.join(', ') || '-'}`,
                        `   Fitur: ${featureLabels.join(', ') || 'belum terdeteksi'}`,
                        `   Dependency bermasalah: ${dependencyIssues.join(', ') || 'tidak ada deklarasi bermasalah'}`
                    ].join('\n');
                });
                return Reply(formatCard({ icon: '🧩', title: 'PLUGIN REGISTRY', body: lines.join('\n\n'), footer: matches.length > 12 ? `Menampilkan 12 dari ${matches.length} hasil.` : 'Registry bersifat informatif; urutan dispatch tidak diubah.' }));
            }

            const categoryLines = registry.categories.map((item) => `• ${item.name}: ${item.pluginCount} plugin`);
            const conflictLines = registry.conflicts.length
                ? registry.conflicts.slice(0, 15).map((item) => `• ${item.command}: ${item.owners.join(' ↔ ')}`)
                : ['Tidak ada alias duplikat.'];
            return Reply(formatCard({
                icon: '🧩',
                title: 'ASTA PLUGIN REGISTRY',
                rows: [
                    { label: 'Plugin', value: String(registry.totalPlugins) },
                    { label: 'Kategori', value: String(registry.totalCategories) },
                    { label: 'Command unik', value: String(registry.totalCommands) },
                    { label: 'Command nonaktif', value: String(registry.disabledCommandCount) },
                    { label: 'Plugin tanpa command', value: String(registry.unregisteredPlugins) },
                    { label: 'Kemampuan terindikasi', value: String(registry.featureCount) },
                    { label: 'Masalah dependency deklaratif', value: String(registry.dependencyIssueCount) },
                    { label: 'ID plugin duplikat', value: String(registry.duplicateIds.length) }
                ],
                body: `*Kategori*\n${categoryLines.join('\n')}\n\n*Alias yang dipakai lebih dari satu plugin*\n${conflictLines.join('\n')}`,
                footer: `Detail: ${usedPrefix}plugininfo <kategori|command|nama-plugin> • Audit fitur: ${usedPrefix}pluginhealth`
            }));
        } catch (error) {
            console.error('[plugininfo]', error);
            return Reply(`Gagal membaca plugin registry: ${error.message}`);
        }
    }
};
