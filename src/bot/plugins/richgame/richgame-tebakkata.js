import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakkata',
    category: 'richgame',
    commands: ["tebakkata","maintebakkata","tbkkt"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakkata');
    }
};
