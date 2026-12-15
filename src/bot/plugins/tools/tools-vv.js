import {
    resolveViewOnceTargetJid,
    runVV
} from '../../../services/viewonce.js';

export default {
    name: 'vv',
    category: 'tools',
    commands: [
        'vv', 'viewonce', 'vo',
        'rvo', 'readviewonce', 'bukavo',
        'openvo', 'liatvo', 'cekvo'
    ],
    permissions: { owner: true },
    desc: 'Buka foto/video/suara sekali-lihat (owner only), hasil dikirim ke nomor tujuan di settings.js',
    usage: '(balas pesan sekali-lihat)',

    async execute(ctx) {
        const { sock, m, command, isCreator, Reply } = ctx;
        if (!isCreator) return Reply(global.mess.owner);

        await runVV({
            sock,
            msg: m,
            cmdName: String(command || 'vv').toLowerCase(),
            targetJid: resolveViewOnceTargetJid()
        });
    }
};
