import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebaklirik',
    category: 'richgame',
    commands: ["tebaklirik","maintebaklirik","tbklrk"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebaklirik');
    }
};
