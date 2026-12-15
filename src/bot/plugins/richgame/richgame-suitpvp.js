import { runRichGame } from './_helper.js';

export default {
    name: 'suitpvp',
    category: 'richgame',
    commands: ['suitpvp', 'mainsuitpvp', 'stpvp'],

    async execute(ctx) {
        return runRichGame(ctx, 'suit');
    }
};
