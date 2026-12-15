import { runRichGame } from './_helper.js';

export default {
    name: 'stack',
    category: 'richgame',
    commands: ['stack', 'mainstack', 'stck'],

    async execute(ctx) {
        return runRichGame(ctx, 'stack');
    }
};
