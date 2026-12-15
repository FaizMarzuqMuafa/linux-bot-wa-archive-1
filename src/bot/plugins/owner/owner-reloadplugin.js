import { formatCard } from '../../../utils/formatter.js';

export default {
    name: 'reloadplugin',
    category: 'owner',
    commands: ['reloadplugin', 'kelolareloadplugin', 'rldpgn'],

    async execute(ctx) {
        const { sock, m, isCreator, isMainOwner, Reply, pluginLoader } = ctx;

        if (!isMainOwner) return Reply('🔒 Fitur ini khusus owner bot utama.');
        if (!isCreator) return Reply(global.mess.owner);

        const startedAt = Date.now();
        const res = await pluginLoader.loadAllPlugins(false, { forceReload: true });
        const elapsedMs = Date.now() - startedAt;
        const errList = Array.isArray(res.errors) ? res.errors : [];

        await sock.sendMessage(m.chat, { react: { text: errList.length ? '⚠️' : '✅', key: m.key } }).catch(() => {});

        const rows = [
            { label: 'Total Kategori', value: `${(res.categories || []).length} folder` },
            { label: 'Total Fitur', value: `${res.plugins.length} plugin` },
            { label: 'Total Command', value: `${res.validCommands.length} command aktif` },
            { label: 'Waktu Muat', value: `${elapsedMs} ms` },
            { label: 'Error Muat', value: errList.length ? `${errList.length} file bermasalah` : '0 (Semua Normal)' },
            { label: 'Registry', value: res.committed ? 'Snapshot diterapkan' : 'Reload ditolak; snapshot lama dipertahankan' }
        ];

        const extra = errList.length
            ? '\nDetail error:\n' + errList.slice(0, 5).map((e) => `• ${e.file}: ${e.error}`).join('\n')
            : ((res.warnings || []).length ? '\nCatatan:\n' + res.warnings.slice(0, 5).map((e) => `• ${e.file}: ${e.warning}`).join('\n') : '');

        return Reply(formatCard({
            icon: '🔄',
            title: 'RELOAD PLUGIN SELESAI',
            rows,
            body: extra || undefined
        }));
    }
};
