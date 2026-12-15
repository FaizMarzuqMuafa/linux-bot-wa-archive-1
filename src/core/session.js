import fs from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';

function cleaningSession(sessionDir = './session', label = 'Main') {
    if (!fs.existsSync(sessionDir)) return 0;

    let count = 0;
    try {
        const files = fs.readdirSync(sessionDir);
        const now = Date.now();
        const appStateMaxAgeMs = 24 * 60 * 60 * 1000;
        const abandonedSessionMaxAgeMs = 30 * 24 * 60 * 60 * 1000;

        for (const file of files) {
            if (
                file === 'creds.json' ||
                file.startsWith('auth.db') ||
                file.toLowerCase().includes('creds') ||
                file.startsWith('pre-key-') ||
                file.startsWith('app-state-sync-key-') ||
                file.startsWith('sender-key-')
            ) continue;
            const filePath = path.join(sessionDir, file);
            try {
                const stats = fs.statSync(filePath);
                if (!stats.isFile()) continue;
                const age = now - stats.mtimeMs;
                const isOldAppState = file.startsWith('app-state-sync-version-') && age > appStateMaxAgeMs;
                // Jangan hapus session aktif berdasarkan ukuran (chat aktif/WA Business mudah >32KB).
                // Hanya bersihkan file session yang benar-benar tidak tersentuh > 30 hari.
                const isAbandonedSession = file.startsWith('session-') && age > abandonedSessionMaxAgeMs;
                const isTempJunk = (file.endsWith('.tmp') || file.endsWith('.bak')) && age > 30 * 60 * 1000;
                if (isOldAppState || isAbandonedSession || isTempJunk) {
                    fs.unlinkSync(filePath);
                    count++;
                }
            } catch (_) {}
        }

        if (count > 0) {
            console.log(chalk.cyan.bold(`[Auto Cleaner:${label}] Berhasil membersihkan ${count} file sampah sesi (creds.json tetap aman).`));
        }
    } catch (_) {}
    return count;
}

function cleanTempFiles() {
    const tempDirs = [path.join(process.cwd(), 'tmp')];
    const now = Date.now();
    const maxAgeMs = 30 * 60 * 1000;

    tempDirs.forEach((dir) => {
        if (!fs.existsSync(dir)) return;
        fs.readdir(dir, (err, files) => {
            if (err || !files) return;
            files.forEach((file) => {
                const filePath = path.join(dir, file);
                try {
                    const stats = fs.statSync(filePath);
                    if (now - stats.mtimeMs > maxAgeMs) {
                        fs.unlinkSync(filePath);
                    }
                } catch (_) {}
            });
        });
    });
}

export { cleaningSession, cleanTempFiles };
