import { runRichGame } from './_helper.js';

export default {
    name: '2048',
    category: 'richgame',
    commands: ['2048', 'main2048', '2048ma'],

    async execute(ctx) {
        return runRichGame(ctx, '2048');
    }
};
