import { runRichGame } from './_helper.js';

const CMD_MAP = {
    bomb: 'bomb', mainbomb: 'bomb', bombma: 'bomb',
    hangman: 'hangman', mainhangman: 'hangman', hngmn: 'hangman',
    tebakangka: 'tebakangka', maintebakangka: 'tebakangka', tbkngk: 'tebakangka',
    tebakemoji: 'tebakemoji', maintebakemoji: 'tebakemoji', tbkmj: 'tebakemoji'
};

export default {
    name: 'asta-rich-minigames',
    category: 'richgame',
    commands: [
        'bomb', 'mainbomb', 'bombma',
        'hangman', 'mainhangman', 'hngmn',
        'tebakangka', 'maintebakangka', 'tbkngk',
        'tebakemoji', 'maintebakemoji', 'tbkmj'
    ],

    async execute(ctx) {
        const key = CMD_MAP[String(ctx.command || '').toLowerCase()];
        if (!key) return false;
        return runRichGame(ctx, key);
    }
};
