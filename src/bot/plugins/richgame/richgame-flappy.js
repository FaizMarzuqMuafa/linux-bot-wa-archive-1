import { runRichGame } from './_helper.js';

export default {
    name: 'flappy',
    category: 'richgame',
    commands: ['flappy', 'mainflappy', 'flppy'],

    async execute(ctx) {
        return runRichGame(ctx, 'flappy');
    }
};
