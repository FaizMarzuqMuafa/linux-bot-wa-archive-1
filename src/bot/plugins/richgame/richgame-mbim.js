import { runRichGame } from './_helper.js';

export default {
    name: 'mbim',
    category: 'richgame',
    commands: ['mbim', 'mainmbim', 'mbimma'],

    async execute(ctx) {
        return runRichGame(ctx, 'mbim');
    }
};
