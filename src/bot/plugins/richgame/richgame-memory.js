import { runRichGame } from './_helper.js';

export default {
    name: 'memory',
    category: 'richgame',
    commands: ['memory', 'mainmemory', 'mmry'],

    async execute(ctx) {
        return runRichGame(ctx, 'memory');
    }
};
