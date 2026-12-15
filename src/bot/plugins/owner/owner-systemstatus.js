'use strict';

const formatBytes = (bytes) => {
    if (!Number.isFinite(bytes) || bytes < 0) return '-';
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = bytes;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
    return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

export default {
    name: 'systemstatus',
    category: 'owner',
    commands: ['systemstatus', 'kelolasystemstatus', 'systts'],
    permissions: { mainOwner: true },

    async execute(ctx) {
        const { isCreator, Reply, pluginLoader } = ctx;
        if (!isCreator) return Reply(global.mess.owner);
        const memory = process.memoryUsage();
        const uptime = Math.floor(process.uptime());
        const hours = Math.floor(uptime / 3600);
        const minutes = Math.floor((uptime % 3600) / 60);
        const seconds = uptime % 60;
        const plugins = pluginLoader.getLoadedPlugins();
        const commands = pluginLoader.getValidCommands();
        return Reply([
            'ASTA / SYSTEM STATUS',
            `Runtime Node.js: ${process.version}`,
            `Platform: ${process.platform} / ${process.arch}`,
            `Process uptime: ${hours}j ${minutes}m ${seconds}d`,
            `Memory RSS: ${formatBytes(memory.rss)}`,
            `Heap used: ${formatBytes(memory.heapUsed)} / ${formatBytes(memory.heapTotal)}`,
            `Plugin aktif: ${plugins.length}`,
            `Command terdaftar: ${commands.length}`,
            `PID: ${process.pid}`
        ].join('\n'));
    }
};
