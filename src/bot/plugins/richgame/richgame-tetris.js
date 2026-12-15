import { runRichGame } from './_helper.js';

export default {
    name: 'tetris',
    category: 'richgame',
    commands: ['tetris', 'maintetris', 'ttrs'],

    async execute(ctx) {
        return runRichGame(ctx, 'tetris');
    }
};
