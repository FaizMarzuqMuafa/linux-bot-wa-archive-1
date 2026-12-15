import { getMetricsSnapshot } from '../../../core/metrics.js';
import { getRecentErrors, clearRecentErrors } from '../../../core/logger.js';
import { getCacheStats } from '../../../core/cache.js';

export default {
    name: 'sysdiag',
    category: 'owner',
    commands: ['sysdiag', 'kelolasysdiag', 'sysdg'],
    permissions: { mainOwner: true },
    description: 'Menampilkan metrik runtime, cache, mode auth, dan ring buffer error terbaru.',
    usage: 'sysdiag [clear]',

    async execute(ctx) {
        const { args, Reply, pluginLoader } = ctx;
        const sub = String(args?.[0] || '').toLowerCase();

        if (sub === 'clear' || sub === 'reset') {
            clearRecentErrors();
            return Reply('🧹 Ring buffer log error berhasil dibersihkan.');
        }

        const metrics = getMetricsSnapshot();
        const cache = getCacheStats();
        const diag = typeof pluginLoader?.getPluginDiagnostics === 'function'
            ? pluginLoader.getPluginDiagnostics()
            : { activePluginCount: 0, activeCommandCount: 0 };
        const errors = getRecentErrors(5);

        const upH = Math.floor(metrics.uptimeSec / 3600);
        const upM = Math.floor((metrics.uptimeSec % 3600) / 60);
        const upS = metrics.uptimeSec % 60;

        let text = `\`⌜ System Diagnostics ⌟\`\n`;
        text += `> ◦ *Node.js :* ${metrics.nodeVersion}\n`;
        text += `> ◦ *Uptime :* ${upH}j ${upM}m ${upS}d\n`;
        text += `> ◦ *RAM (Heap / RSS) :* ${metrics.heapUsedMb} MB / ${metrics.rssMb} MB\n`;
        text += `> ◦ *Auth Mode :* ${metrics.authMode}\n`;
        text += `> ◦ *Plugin / Cmd :* ${diag.activePluginCount || 0} / ${diag.activeCommandCount || 0}\n`;
        text += `> ◦ *Pesan (In / Out) :* ${metrics.messagesIn} / ${metrics.messagesOut}\n`;
        text += `> ◦ *Command (OK / Err) :* ${metrics.commandsExecuted} / ${metrics.commandErrors}\n`;
        text += `> ◦ *Reconnect :* ${metrics.reconnectCount}${metrics.lastDisconnectReason ? ` (${metrics.lastDisconnectReason})` : ''}\n`;
        text += `> ◦ *Cache (LID / Group / CD / RL) :* ${cache.lidMappings} / ${cache.groupMeta} / ${cache.cooldowns} / ${cache.rateLimits}\n`;

        if (errors.length > 0) {
            text += `\n\`⌜ Error Terbaru (${errors.length}) ⌟\`\n`;
            for (const err of errors) {
                const time = new Date(err.ts).toLocaleTimeString('id-ID', { hour12: false });
                text += `• [${time}] ${err.tag}: ${err.message}\n`;
            }
        } else {
            text += `\n✅ Tidak ada error di ring buffer.`;
        }

        return Reply(text.trim());
    }
};
