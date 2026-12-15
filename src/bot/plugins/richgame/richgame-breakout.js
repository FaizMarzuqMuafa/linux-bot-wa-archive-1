import { runRichGame } from './_helper.js';

export default {
    name: 'breakout',
    category: 'richgame',
    commands: ['breakout', 'mainbreakout', 'brkt'],

    async execute(ctx) {
        return runRichGame(ctx, 'breakout');
    }
};
