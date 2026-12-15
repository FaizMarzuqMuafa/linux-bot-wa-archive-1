import { runRichGame } from './_helper.js';

export default {
    name: 'plane',
    category: 'richgame',
    commands: ['plane', 'mainplane', 'pln'],

    async execute(ctx) {
        return runRichGame(ctx, 'plane');
    }
};
