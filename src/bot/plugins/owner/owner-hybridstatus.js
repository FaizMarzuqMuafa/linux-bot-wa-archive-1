import fs from 'node:fs';
import path from 'node:path';
import { getNativeBridgeInfo } from '../../../core/native-bridge.js';
import { getMediaBridgeStatus } from '../../../services/media-bridge.js';
import { getAiBridgeStatus } from '../../../services/ai-bridge.js';

export default {
    name: 'hybridstatus',
    category: 'owner',
    commands: ['hybridstatus', 'statushybrid', 'hybstts'],
    permissions: { owner: true },

    async execute(ctx) {
        const { sock, m, text, Reply } = ctx;
        const arg = String(text || '').trim().toLowerCase();
        const dataDir = path.resolve('data');
        const setupLogPath = path.join(dataDir, 'hybrid-setup.log');
        const startupLogPath = path.join(dataDir, 'startup.log');

        if (arg === 'log' || arg === 'logs') {
            let sent = false;
            for (const [filePath, fileName] of [
                [setupLogPath, 'hybrid-setup.log'],
                [startupLogPath, 'startup.log']
            ]) {
                if (fs.existsSync(filePath)) {
                    const buf = fs.readFileSync(filePath);
                    await sock.sendMessage(m.chat, {
                        document: buf,
                        mimetype: 'text/plain',
                        fileName
                    }, { quoted: m });
                    sent = true;
                }
            }
            if (!sent) {
                return Reply('📄 Belum ada file log di folder `data/` (`hybrid-setup.log` / `startup.log`).');
            }
            return true;
        }

        const rust = getNativeBridgeInfo();
        const go = getMediaBridgeStatus();
        const py = getAiBridgeStatus();

        const lines = [
            '`⌜ Status Engine Hibrida ⌟`',
            `> ◦ *Rust N-API (Plan E) :* ${rust.active ? `AKTIF (${rust.source})` : `Fallback JS (${rust.source})`}`,
            `> ◦ *Go Media (Plan A) :* ${go.binaryPresent ? `READY (${go.service?.status || 'standby'})` : 'Belum terkompilasi (fallback ffmpeg-static)'}`,
            `> ◦ *Python AI (Plan F) :* ${py.venvPresent ? '.venv READY' : (py.pylibsPresent ? '.pylibs READY' : 'Deps belum terpasang')}`,
            `> ◦ *Model AI Permanen :* ${py.modelsPreloaded ? 'READY (engines/python-ai/models/)' : 'Belum ter-preload'}`,
            `> ◦ *Log Setup Utuh :* ${fs.existsSync(setupLogPath) ? 'data/hybrid-setup.log tersedia' : 'Belum ada'}`,
            `> ◦ *Log Boot Utuh :* ${fs.existsSync(startupLogPath) ? 'data/startup.log tersedia' : 'Belum ada'}`,
            '',
            '_Kirim `.hybridstatus log` untuk mengunduh file log utuh._'
        ];

        await Reply(lines.join('\n'));
        return true;
    }
};
