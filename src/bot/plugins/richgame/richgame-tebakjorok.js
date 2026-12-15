import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakjorok',
    category: 'richgame',
    commands: ["tebakjorok","maintebakjorok","tbkjrk"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakjorok');
    }
};
