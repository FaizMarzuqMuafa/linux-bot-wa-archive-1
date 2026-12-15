import { runRichGame } from './_helper.js';

export default {
    name: 'snake',
    category: 'richgame',
    commands: ['snake', 'mainsnake', 'snk'],

    async execute(ctx) {
        return runRichGame(ctx, 'snake');
    }
};
