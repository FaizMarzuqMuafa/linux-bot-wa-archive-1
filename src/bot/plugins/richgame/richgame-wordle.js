import { runRichGame } from './_helper.js';

export default {
    name: 'wordle',
    category: 'richgame',
    commands: ['wordle', 'mainwordle', 'wrdl'],

    async execute(ctx) {
        return runRichGame(ctx, 'wordle');
    }
};
