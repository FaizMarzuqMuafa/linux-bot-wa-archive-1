import { runRichGame } from './_helper.js';

export default {
    name: 'minesweeper',
    category: 'richgame',
    commands: ['minesweeper', 'mainminesweeper', 'mnswpr'],

    async execute(ctx) {
        return runRichGame(ctx, 'minesweeper');
    }
};
