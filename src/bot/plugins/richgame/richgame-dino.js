import { runRichGame } from './_helper.js';

export default {
    name: 'dino',
    category: 'richgame',
    commands: ['dino', 'maindino', 'dinoma'],

    async execute(ctx) {
        return runRichGame(ctx, 'dino');
    }
};
