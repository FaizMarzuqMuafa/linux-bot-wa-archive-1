import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakgame',
    category: 'richgame',
    commands: ["tebakgame","maintebakgame","tbkgm"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakgame');
    }
};
